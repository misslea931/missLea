import {DurableObject,RpcTarget} from "cloudflare:workers";

const instance="first-goal-free-v1",key="demo-v1-state";
const idle=7200000;
const json=(v,status=200)=>Response.json(v,{status,headers:{"cache-control":"no-store"}});
function matches(a,b){
 if(!a||!b||a.length!==b.length)return false;
 let x=0;
 for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);
 return !x;
}
export function event(update,owner){
 const m=update?.message;
 const text=m?.text??m?.caption;
 if(!Number.isSafeInteger(update?.update_id)||!owner||m?.chat?.type!=="private"||m.from?.is_bot!==false||
   String(m.from.id)!==owner||String(m.chat.id)!==owner||typeof text!=="string")return null;
 return {id:update.update_id,text:text.startsWith("/demo ")?text.slice(6):text};
}
export function* chunks(text){
 let part="";
 for(const c of text){
   if(part.length+c.length>4096){yield part;part="";}
   part+=c;
 }
 if(part)yield part;
}
async function telegram(env,method,body={}){
 const r=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/"+method,{
   method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),redirect:"manual"});
 if(!r.ok)return {ok:false,status:r.status};
 return r.json();
}
async function sendPart(env,text){
 return telegram(env,"sendMessage",{chat_id:env.TELEGRAM_OWNER_ID,text,link_preview_options:{is_disabled:true}});
}
async function infer(env,route,system,context){
 try{
   if(route==="cloudflare"){
     const v=await env.AI.run("@cf/google/gemma-4-26b-a4b-it",{
       messages:[{role:"system",content:system},{role:"user",content:context}],
       response_format:{type:"json_object"},chat_template_kwargs:{enable_thinking:false}});
     return {raw:v?.response??v?.choices?.[0]?.message?.content};
   }
   if(route==="gemini"){
     const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+env.GEMINI_FREE_MODEL+":generateContent",{
       method:"POST",headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_FREE_KEY},redirect:"manual",
       body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:"user",parts:[{text:context}]}],
         generationConfig:{responseMimeType:"application/json",thinkingConfig:{thinkingLevel:"MINIMAL"}}})});
     if(!r.ok)return {status:r.status};
     const v=await r.json();
     return {raw:v?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join("")};
   }
 }catch(e){return {status:e?.status===429?429:503};}
 return {status:400};
}
// RPC grants methods, never an environment or a credential.
class Channel extends RpcTarget{
 #host;#sequence;
 constructor(host,sequence){super();this.#host=host;this.#sequence=sequence;}
 ping(){return true;}
 async model(route,system,context){
   if(!["cloudflare","gemini"].includes(route)||typeof system!=="string"||typeof context!=="string")return {};
   if(!await this.#host.reserve(this.#sequence,route))return {};
   return infer(this.#host.env,route,system,context);
 }
 async send(text){
   if(typeof text!=="string"||!text)return {ok:false};
   let sent=0;
   for(const part of chunks(text)){
     if(!await this.#host.reserve(this.#sequence,"reply"))return {ok:false,sent};
     const env=this.#host.env;
     try{
       const r=await sendPart(env,part);
       if(!r.ok)return {ok:false,sent,status:r.status};
       await this.#host.record(part);
       sent++;
     }catch{return {ok:false,sent,uncertain:true};}
   }
   return {ok:true,sent};
 }
 history(before,limit){return this.#host.history(before,limit);}
}
export class FirstDemo extends DurableObject {
 constructor(ctx,env){
   super(ctx,env);
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS dialog(seq INTEGER PRIMARY KEY, update_id INTEGER UNIQUE, role TEXT, text TEXT, at INTEGER, waiting INTEGER)");
 }
 get sql(){return this.ctx.storage.sql;}
 history(before,limit){
   return this.sql.exec("SELECT seq,role,text,at FROM dialog WHERE seq<? ORDER BY seq DESC LIMIT ?",
     Number.isSafeInteger(before)?before:Number.MAX_SAFE_INTEGER,Number.isSafeInteger(limit)?limit:-1).toArray().reverse();
 }
 async mutate(fn){
   return this.ctx.storage.transaction(async t=>{
     const s=await t.get(key);
     if(!s)throw Error("existing_state_required");
     const now=Date.now(),date=new Date(now).toISOString().slice(0,10);
     if(s.daily.date!==date)s.daily={date,wakes:0,cloudflare:0,gemini:0,ingress:0};
     const result=fn(s,now);
     await t.put(key,s);
     if(s.nextAt==null)await t.deleteAlarm();else await t.setAlarm(s.nextAt);
     return result;
   });
 }
 async status(){
   const s=await this.ctx.storage.get(key),physicalAlarm=await this.ctx.storage.getAlarm();
   const {mode,nextAt,wakes,replies,replyAttempts,memoryWrites,sequence,recentWakes,lastOutcome,daily}=s;
   return {demo:instance,sourceSha:this.env.DEMO_SOURCE_SHA,status:mode==="active"&&physicalAlarm===null?"blocked":mode,
     mode,nextAt,physicalAlarm,wakes,replies,replyAttempts,memoryWrites,sequence,recentWakes,lastOutcome,daily,
     hasInFlight:!!s.pending,queuedEvents:s.queue.length+this.sql.exec("SELECT count(*) n FROM dialog WHERE waiting=1").one().n};
 }
 async control(op){
   return this.mutate((s,now)=>{
     if(s.mode==="stopped")return {error:"stopped"};
     if(op==="resume"&&s.mode==="active"&&s.nextAt>now)return {error:"active"};
     s.mode=op==="pause"?"paused":op==="stop"?"stopped":"active";
     s.pending=null;
     s.nextAt=s.mode==="active"?now:null;
     return {mode:s.mode};
   });
 }
 async enqueue(e){
   return this.mutate((s,now)=>{
     if(s.mode==="stopped"||s.seen.some(x=>x.id===e.id))return {accepted:false};
     const r=this.sql.exec("INSERT OR IGNORE INTO dialog(update_id,role,text,at,waiting) VALUES(?,'owner',?,?,1)",e.id,e.text,now);
     if(!r.rowsWritten)return {accepted:false};
     s.daily.ingress++;
     if(s.mode==="active"&&!s.pending)s.nextAt=now;
     return {accepted:true};
   });
 }
 async reserve(seq,kind){
   return this.mutate(s=>{
     if(s.mode!=="active"||s.pending?.sequence!==seq)return false;
     if(kind==="reply")s.replyAttempts++;else s.daily[kind]++;
     return true;
   });
 }
 async record(text){
   await this.mutate((s,now)=>{
     s.replies++;
     this.sql.exec("INSERT INTO dialog(role,text,at,waiting) VALUES('lea',?,?,0)",text,now);
   });
 }
 async alarm(){
   const job=await this.mutate((s,now)=>{
     if(s.mode!=="active"||s.nextAt>now)return null;
     if(s.pending){s.pending=null;s.outcomes.interrupted_no_replay=(s.outcomes.interrupted_no_replay??0)+1;}
     const sequence=++s.sequence;
     const incoming=this.sql.exec("SELECT update_id id,text FROM dialog WHERE waiting=1 ORDER BY seq").toArray();
     this.sql.exec("UPDATE dialog SET waiting=0 WHERE waiting=1");
     const messages=[...s.queue.splice(0),...incoming];
     s.wakes++;s.daily.wakes++;s.lastWake=now;
     if(s.wakeDays.at(-1)!==s.daily.date)s.wakeDays.push(s.daily.date);
     // A pre-armed alarm recovers from platform interruption. No retry of uncertain sends.
     s.nextAt=now+idle;s.pending={sequence,expires:s.nextAt};
     return {sequence,now,messages,wake:messages.length?"telegram":"scheduled"};
   });
   if(!job)return;
   let r;
   try{r=await this.env.AGENT.wake(job,new Channel(this,job.sequence));}catch{}
   await this.mutate((s,now)=>{
     if(s.pending?.sequence!==job.sequence||s.mode!=="active")return;
     const code=["no_action","acted","self_scheduled","agent_pause","routes_unavailable"].includes(r?.code)?r.code:"wake_failed";
     s.pending=null;s.lastOutcome=code;s.outcomes[code]=(s.outcomes[code]??0)+1;
     s.lastRoute=["cloudflare","gemini"].includes(r?.route)?r.route:null;
     if(Number.isSafeInteger(r?.writes)&&r.writes>0)s.memoryWrites+=r.writes;
     const entry={wake:s.wakes,at:s.lastWake,code,route:s.lastRoute};
     this.sql.exec("CREATE TABLE IF NOT EXISTS wake_log(sequence INTEGER PRIMARY KEY,receipt TEXT)");
     this.sql.exec("INSERT INTO wake_log VALUES(?,?)",job.sequence,JSON.stringify(entry));
     s.recentWakes=[...(s.recentWakes??[]),entry].slice(-8);
     const due=now+(Number.isFinite(r?.afterMs)&&r.afterMs>=0?r.afterMs:idle);
     s.nextAt=Number.isFinite(new Date(due).getTime())?Math.trunc(due):now+idle;
     if(this.sql.exec("SELECT 1 FROM dialog WHERE waiting=1 LIMIT 1").toArray().length)s.nextAt=now;
     if(r?.pause===true){s.mode="agent_paused";s.nextAt=null;}
   });
 }
 // One owner-requested technical receipt outside the agent conversation and wake history.
 async transport(){
   const marker="free-transport-receipt";
   const claimed=await this.ctx.storage.transaction(async t=>{
     const s=await t.get(key);
     if(s.mode!=="active"||s.pending||!s.daily.ingress||await t.get(marker))return false;
     await t.put(marker,"claimed");
     return true;
   });
   if(!claimed)return {delivered:(await this.ctx.storage.get(marker))==="sent"};
   const r=await sendPart(this.env,"[Technical check] Telegram transport verified. This is a delivery test, not a message from Miss Lea.");
   const delivered=r.ok===true&&String(r.result?.chat?.id)===this.env.TELEGRAM_OWNER_ID&&Number.isSafeInteger(r.result?.message_id);
   if(delivered)await this.ctx.storage.put(marker,"sent");
   return {delivered};
 }
 async expedite(){
   return this.mutate((s,now)=>{
     if(s.mode!=="active"||s.pending||s.lastOutcome!=="no_action"||s.nextAt<=now)return {ok:false};
     s.nextAt=now;
     return {ok:true};
   });
 }
 async probe(){
   return this.env.AGENT.check(new Channel(this,null));
 }
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(path==="/health")return json({demo:instance,sourceSha:env.DEMO_SOURCE_SHA});
 const stub=env.FirstDemo.getByName(instance);
 if(path==="/telegram"&&req.method==="POST"){
   if(!matches(req.headers.get("x-telegram-bot-api-secret-token"),env.TELEGRAM_WEBHOOK_SECRET))return json({},401);
   const item=event(await req.json(),env.TELEGRAM_OWNER_ID);
   return json(item?await stub.enqueue(item):{accepted:false});
 }
 if(!matches(req.headers.get("authorization"),"Bearer "+env.DEMO_ADMIN_TOKEN)||!env.DEMO_ADMIN_TOKEN)return json({},401);
 if(path==="/status")return json(await stub.status());
 if(req.method!=="POST")return json({},405);
 if(["/pause","/resume","/stop"].includes(path))return json(await stub.control(path.slice(1)));
 if(path==="/acceptance")return json(await acceptance(env));
 if(path==="/transport")return json(await stub.transport());
 if(path==="/expedite")return json(await stub.expedite());
 if(path==="/probe"){
   const probe=await stub.probe();
   const info=await telegram(env,"getWebhookInfo"),bot=await telegram(env,"getMe");
   const chat=await telegram(env,"getChat",{chat_id:env.TELEGRAM_OWNER_ID});
   return json({bot:bot.result?.username?.toLowerCase()==="missleademobot",webhook:info.result?.url==="https://misslea-first-demo.misslea931.workers.dev/telegram",
     chat:chat.result?.type==="private"&&String(chat.result.id)===env.TELEGRAM_OWNER_ID,status:info.status??200,db:probe.db===true,rpc:probe.rpc===true,vault:probe.vault===true});
 }
 return json({},404);
}};
async function acceptance(env){
 const call=async command=>{
   const r=await env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify(command)});
   return r.json();
 };
 const random=crypto.randomUUID();
 const name="misslea-free-check-"+random;
 const secret=op=>call({action:"secret",op,id:random,origin:"https://github.com"});
 const checks={};
 checks.generated=(await secret("generate")).value?.status==="stored";
 checks.rotated=(await secret("rotate")).value?.status==="stored";
 await secret("forget");
 const inventory=(await call({action:"inventory"})).value;
 checks.forgotten=inventory?.handles?.includes(random)===false;
 checks.protected=(await call({action:"worker",op:"deploy",name:"misslea-secret-broker",source:""})).error==="scope";
 const gh=await call({action:"github",path:"/branches/main"});
 checks.github=gh.value?.status===200;
 for(const service of ["drive","b2"]){
   const r=await call({action:"storage",service,op:"inspect"});
   checks[service]=r.value==="available"?"available":r.error??"unknown";
 }
 const source="export default {fetch(){return new Response('"+random+"')}}";
 const worker=op=>call({action:"worker",op,name,source});
 const result=await worker("deploy");
 checks.published=result.value?.status==="published"||result.error;
 try{
   checks.source=(await worker("source")).value===source;
 }finally{checks.removed=(await worker("remove")).value?.status==="removed";}
 const current=await call({action:"worker",op:"source"});
 checks.self=typeof current.value==="string"&&current.value.length>0;
 return checks;
}
