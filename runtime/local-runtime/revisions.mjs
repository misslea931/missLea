import {createHash,randomUUID} from "node:crypto";
import {mkdir,readFile,open,rename,unlink} from "node:fs/promises";
import {join} from "node:path";

export const agentName="misslea-free-agent";
export const digest=source=>createHash("sha256").update(source).digest("hex");
const validId=id=>typeof id==="string"&&/^[0-9a-f]{64}$/.test(id);

export async function writeAtomic(path,body,prepare){
 const next=path+"."+randomUUID()+".tmp";
 try{
   const file=await open(next,"wx",0o600);
   try{await file.writeFile(body);await file.sync();}finally{await file.close();}
   await prepare?.(next);
   await rename(next,path);
 }
 finally{await unlink(next).catch(()=>{});}
}

export async function openRevisions(directory,initial){
 const path=join(directory,"revisions.json");
 await mkdir(directory,{recursive:true});
 const read=async id=>{
   if(!validId(id))throw Error("agent_revision_id");
   const source=await readFile(join(directory,id+".mjs"),"utf8");
   if(digest(source)!==id)throw Error("agent_revision_digest");
   return source;
 };
 const put=async source=>{
   const id=digest(source);
   try{await read(id);}catch(e){if(e.code!=="ENOENT")throw e;await writeAtomic(join(directory,id+".mjs"),source);}
   return id;
 };
 let index,tail=Promise.resolve();
 try{index=JSON.parse(await readFile(path,"utf8"));}
 catch(e){
   if(e.code!=="ENOENT"||typeof initial!=="string")throw e;
   const id=await put(initial);
   index={version:1,active:id,previous:null,history:[{id,at:Date.now()}]};
   await writeAtomic(path,JSON.stringify(index));
 }
 if(index.version!==1||!validId(index.active)||index.previous!==null&&!validId(index.previous)||
    !Array.isArray(index.history)||!index.history.every(item=>validId(item.id)&&Number.isSafeInteger(item.at))||
    !index.history.some(item=>item.id===index.active))throw Error("agent_revision_index");
 await read(index.active);
 if(index.previous)await read(index.previous);
 function serialized(fn){const result=tail.then(fn);tail=result.catch(()=>{});return result;}
 async function select(id){
   await read(id);
   if(id===index.active)return id;
   const next={...index,active:id,previous:index.active,
     history:index.history.some(item=>item.id===id)?index.history:[...index.history,{id,at:Date.now()}]};
   await writeAtomic(path,JSON.stringify(next));index=next;return id;
 }
 return {
   get active(){return index.active;},get previous(){return index.previous;},
   source:read,history:()=>index.history.map(item=>({...item})),
   async publish(source,validate){return serialized(async()=>{
     await validate(source);return select(await put(source));
   });},
   restore:id=>serialized(async()=>{if(!index.history.some(item=>item.id===id))throw Error("agent_revision_missing");return select(id);}),
   async close(){await tail;}
 };
}

// These operations refer to the continuing local Agent. Other owned Cloudflare
// scripts remain in the existing remote tool service.
export async function ownWorker(command,revisions,validate,loaded){
 if(command.action!=="worker"||command.name&&command.name!==agentName)return null;
 const id=command.version??revisions.active;
 try{
   switch(command.op){
   case "source":return {value:await revisions.source(id)};
   case "active":return {value:[{id:revisions.active,percentage:100,loaded:loaded(),placement:"owner-local"}]};
   case "versions":return {value:revisions.history().reverse()};
   case "compatible":return {value:{compatible:revisions.history().some(v=>v.id===id)}};
   case "deploy":{
     // Local-agent convenience accepts one bundled ES module. Its existing
     // bindings remain the same and all protected Host bindings stay outside it.
     if(typeof command.source!=="string"||Buffer.byteLength(command.source)>8_000_000||
        ["modules","migrations","bindings","date","flags"].some(field=>command[field]!==undefined))
       return {error:"local_agent_bundle_required"};
     const revision=await revisions.publish(command.source,validate);
     return {value:{status:"published",id:revision,version:revision,activation:"next_idle"}};
   }
   case "restore":{
     if(!validId(command.version))return {error:"agent_revision_id"};
     await validate(await revisions.source(command.version));
     const revision=await revisions.restore(command.version);
     return {value:{status:"restored",id:revision,version:revision,activation:"next_idle"}};
   }
   case "api":return (!command.method||command.method==="GET")&&command.path==="/settings"?
     {value:{status:200,data:{name:agentName,placement:"owner-local",version:revisions.active,bindings:[{name:"BROKER",type:"service"},{name:"TOOLS",type:"service"}]}}}:
     {error:"local_agent_operation"};
   case "visibility":return command.public===false?{value:{public:false}}:{error:"local_agent_private"};
   // Delegate only the existing visibility/account/discovery tools to the
   // remote broker when they have broad Cloudflare scope. Own deletion and
   // raw subresource changes cannot be redirected to the retired cloud agent.
   case "list":case "account":return null;
   default:return {error:"local_agent_operation"};
   }
 }catch{return {error:"local_agent_revision_failed"};}
}
