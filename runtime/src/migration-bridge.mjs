import {commitment} from "./state-migration.mjs";
const queueName="migration-ingress-v1",prefix="relay:";
const json=(value,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store"}});
function equal(left,right){
  if(typeof left!=="string"||typeof right!=="string"||left.length!==right.length)return false;
  let mismatch=0;
  for(let i=0;i<left.length;i++)mismatch|=left.charCodeAt(i)^right.charCodeAt(i);
  return mismatch===0;
}
function validId(id){return typeof id==="string"&&/^relay:\d{16}$/.test(id);}
export const ingressQueue=env=>env.FirstDemo.getByName(queueName);
export async function bufferIngress(storage,kind,payload){
  if(!["telegram","event"].includes(kind)||!payload||typeof payload!=="object")throw Error("relay_input");
  return storage.transaction(async t=>{
    const identity=kind==="telegram"&&Number.isSafeInteger(payload.update_id)?"relay-tg:"+payload.update_id:null;
    if(identity&&await t.get(identity))return {accepted:true,duplicate:true};
    const sequence=(await t.get("relay-sequence")??0)+1;
    if(!Number.isSafeInteger(sequence))throw Error("relay_capacity");
    const id=prefix+String(sequence).padStart(16,"0");
    await t.put(id,{id,kind,payload,identity});
    if(identity)await t.put(identity,id);
    await t.put("relay-sequence",sequence);
    return {accepted:true};
  });
}
export async function claimIngress(storage){
  const entries=await storage.list({prefix,limit:10});
  return [...entries.values()].map(({identity,...item})=>item);
}
export async function ackIngress(storage,ids){
  if(!Array.isArray(ids)||ids.length>10||!ids.every(validId))throw Error("relay_ack");
  return storage.transaction(async t=>{
    let removed=0;
    for(const id of new Set(ids)){
      const item=await t.get(id);
      if(!item)continue;
      if(item.identity)await t.delete(item.identity);
      await t.delete(id);removed++;
    }
    return {removed};
  });
}
export async function drainRelay(env,storage){
  const host=env.FirstDemo.getByName("first-goal-free-v1");
  if(await host.migrationStatus())return {pending:(await claimIngress(storage)).length};
  const batch=await claimIngress(storage),done=[];
  for(const item of batch){
    // Uncommitted migration leaves Telegram on transport retry. Only external
    // messages can have been accepted by this queue before rollback.
    if(item.kind!=="event")throw Error("relay_rollback_telegram");
    const receipt=await host.enqueue(item.payload);
    if(receipt.accepted||receipt.duplicate)done.push(item.id);
  }
  await ackIngress(storage,done);
  const pending=(await claimIngress(storage)).length;
  if(pending)await storage.setAlarm(Date.now()+1000);
  return {pending};
}
function retiredHostWrite(command){
  if(command.action!=="worker")return false;
  const host="misslea-first-demo",name=String(command.name??"").toLowerCase();
  if(name===host)return !["active","versions","compatible"].includes(command.op);
  if(command.op==="account"){
    const method=String(command.method??"GET").toUpperCase();
    if(method==="GET")return false;
    const target=String(command.path??"").toLowerCase()+JSON.stringify(command.body??{}).toLowerCase();
    // Account-level writes can otherwise select a retired Worker indirectly.
    return target.includes(host)||/\/workers(?:\/|$)/.test(target);
  }
  return false;
}

export async function bridgeRequest(req,env,foreground){
  const token=env.LOCAL_RUNTIME_BRIDGE_TOKEN;
  if(req.method!=="POST"||env.MIGRATION_LOCAL_IMPORT==="yes"||typeof token!=="string"||token.length<32||
    !equal(req.headers.get("authorization"),"Bearer "+token))return json({ok:false},401);
  const authority=await foreground.migrationStatus();
  if(!authority?.committed)return json({ok:false,error:{code:"cloud_authority_active"}},409);
  let request;
  try{request=await req.json();}catch{return json({ok:false,error:{code:"body"}},400);}
  const {operation,args}=request??{};
  if(!Array.isArray(args))return json({ok:false,error:{code:"arguments"}},400);
  if(operation!=="authority"&&!equal(req.headers.get("x-misslea-generation"),authority.generation))
    return json({ok:false,error:{code:"stale_generation"}},409);
  const [first,second,third,fourth]=args;
  try{
    let value;
    if(operation==="authority"&&args.length===0)value={id:authority.id,generation:authority.generation,committed:true,
      proof:await commitment(env,authority.id,authority.generation)};
    else if((operation==="broker"||operation==="tools")&&args.length===1&&first&&typeof first==="object"&&!Array.isArray(first)){
      if(retiredHostWrite(first))return json({ok:true,value:{error:"retired_cloud_host"}});
      const binding=operation==="tools"?env.TOOLS:env.BROKER;
      if(!binding)throw Error("binding_unavailable");
      const response=await binding.fetch("https://internal/",{method:"POST",body:JSON.stringify(first)});
      if(!response.ok)return json({ok:false,error:{status:response.status,code:"broker_transport"}},502);
      value=await response.json();
    }else if(operation==="ai"&&args.length===2&&typeof first==="string"&&first.startsWith("@cf/")&&second&&typeof second==="object"&&env.FREE_CLOUDFLARE_VERIFIED==="yes")
      value=await env.AI.run(first,second);
    else if(operation==="groq"&&args.length===2&&env.GROQ_PRIVATE_VERIFIED==="yes"&&env.GROQ_MODELS?.includes(first)&&second&&typeof second==="object")
      value=await env.GROQ.complete(first,second);
    else if(operation==="ownerAssist"&&args.length===4)value=await env.OWNER_RETURN.assist(first,second,third,fourth);
    else if(operation==="ownerRelease"&&args.length===1)value=await env.OWNER_RETURN.release(first);
    else if(operation==="ingressClaim"&&args.length===0)value=await ingressQueue(env).migrationClaim();
    else if(operation==="ingressAck"&&args.length===1)value=await ingressQueue(env).migrationAck(first);
    else return json({ok:false,error:{code:"operation"}},400);
    return json({ok:true,value});
  }catch(error){
    const name=typeof error?.name==="string"&&/^[a-zA-Z]+$/.test(error.name)?error.name:"Error";
    const code=typeof error?.code==="number"?error.code:typeof error?.code==="string"&&/^[a-zA-Z0-9_]{1,32}$/.test(error.code)?error.code:"remote_error";
    return json({ok:false,error:{name,code,status:[400,401,403,415,422,429].includes(error?.status)?error.status:503}},502);
  }
}
