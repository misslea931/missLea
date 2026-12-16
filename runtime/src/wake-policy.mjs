export const coalesceMs=1500;
const policyTimeoutMs=2500;
export const wakeCauses=["scheduled","telegram_reactive","external_reactive","agent_schedule","retry","operator","backlog","recovery"];
const reasons=["rule","configured_default","trusted_direct","default_defer","policy_unavailable","hook_unavailable","hook_invalid","custom_hook","inactive"];
const routingKeys=["accepted","reactive","deferred","coalesced","errors","suppressed"];
const errorReasons=["policy_unavailable","hook_unavailable","hook_invalid"];
const retention=72*3600000;

function isDirectOwner(e){
 const message=e.update?.message;
 return (e.source??"telegram")==="telegram"&&e.role==="owner"&&message?.chat?.type==="private"&&
   message.from?.is_bot===false&&Number.isSafeInteger(message.from.id)&&message.from.id===message.chat.id;
}

export function evaluateWakePolicy(e,policy){
 if(policy!=null&&(typeof policy!=="object"||Array.isArray(policy)||
    "rules" in policy&&!Array.isArray(policy.rules)||
    "default" in policy&&typeof policy.default!=="boolean"))return {wake:false,reason:"policy_unavailable"};
 const u=e.update??{};
 const key=Object.keys(u).find(k=>k!=="update_id");
 const body=u[key]??{};
 const fields={source:e.source??"telegram",role:e.role,kind:e.kind??key,
   sender:body.from?.id??body.sender_chat?.id??e.data?.sender,chat:body.chat?.id??body.message?.chat?.id??e.data?.chat};
 const rules=policy?.rules??[];
 for(const [index,rule] of rules.entries()){
   if(!rule||typeof rule.wake!=="boolean")continue;
   if(Object.entries(rule).every(([k,v])=>k==="wake"||(k==="contains"?
     typeof v==="string"&&String(e.text??JSON.stringify(e.data)).includes(v):
     Object.hasOwn(fields,k)&&fields[k]!=null&&String(fields[k])===String(v))))return {wake:rule.wake,reason:"rule",rule:index};
 }
 if(typeof policy?.default==="boolean")return {wake:policy.default,reason:"configured_default"};
 if(isDirectOwner(e))return {wake:true,reason:"trusted_direct"};
 return {wake:false,reason:"default_defer"};
}

export const routeEvent=(event,policy)=>evaluateWakePolicy(event,policy).wake;

// Keep the receipt path bounded even when policy storage or a custom hook stalls.
export async function resolveWakeRoute(call){
 let timer;
 try{
   const result=await Promise.race([call(),new Promise(resolve=>{
     timer=setTimeout(()=>resolve({wake:false,reason:"hook_unavailable"}),policyTimeoutMs);
   })]);
   if(typeof result==="boolean")return {wake:result,reason:"custom_hook"};
   if(typeof result?.wake!=="boolean")return {wake:false,reason:"hook_invalid"};
   return {wake:result.wake,reason:reasons.includes(result.reason)?result.reason:"custom_hook",
     ...(Number.isSafeInteger(result.rule)&&result.rule>=0?{rule:result.rule}:{})};
 }catch{return {wake:false,reason:"hook_unavailable"};}
 finally{clearTimeout(timer);}
}

export function scheduleWake(state,dueAt,cause,coalesced=0){
 state.nextAt=dueAt;
 state.alarmCause=dueAt===null?null:cause;
 state.alarmCoalesced=dueAt===null?0:coalesced;
}

const isReaction=cause=>cause==="telegram_reactive"||cause==="external_reactive";

export function takeWakeTrigger(state){
 return {cause:wakeCauses.includes(state.alarmCause)?state.alarmCause:state.pending?"retry":"scheduled",
   dueAt:state.nextAt,coalesced:state.alarmCoalesced??0};
}

function react(state,source,now){
 const cause=source==="external"?"external_reactive":"telegram_reactive";
 const dueAt=now+coalesceMs;
 if(state.pending){
   if(state.interruptWake){
     state.interruptWake.coalesced++;
     return {disposition:"coalesced",dueAt:state.interruptWake.dueAt};
   }
   state.interruptWake={cause,dueAt,coalesced:0};
   return {disposition:"after_active",dueAt};
 }
 if(state.nextAt!=null&&state.nextAt<=dueAt){
   if(isReaction(state.alarmCause)){
     state.alarmCoalesced=(state.alarmCoalesced??0)+1;
     return {disposition:"coalesced",dueAt:state.nextAt};
   }
   return {disposition:"earlier_alarm",dueAt:state.nextAt};
 }
 state.mode="active";
 scheduleWake(state,dueAt,cause);
 return {disposition:"armed",dueAt};
}

export function routeAcceptedWake(state,route,source,now){
 const counters=state.wakeRouting??=Object.fromEntries(routingKeys.map(k=>[k,0]));
 counters.accepted++;
 if(errorReasons.includes(route.reason))counters.errors++;
 if(state.mode!=="active"&&state.mode!=="listening"||route.reason==="inactive"){
   counters.suppressed++;
   return {disposition:"inactive",dueAt:state.nextAt};
 }
 if(!route.wake){
   counters.deferred++;
   return {disposition:"deferred",dueAt:state.nextAt};
 }
 const result=react(state,source,now);
 if(result.disposition==="coalesced")counters.coalesced++;
 if(result.disposition!=="earlier_alarm")counters.reactive++;
 return result;
}

export function finishWakeSchedule(state,now,decision,idle,freshRemaining=0,retryDelay=null){
 const explicit=Number.isFinite(decision?.afterMs)&&decision.afterMs>=0;
 const due=now+(explicit?decision.afterMs:state.fallbackMs??idle);
 scheduleWake(state,Number.isFinite(new Date(due).getTime())?Math.trunc(due):now+idle,explicit?"agent_schedule":"scheduled");
 if(freshRemaining>0&&!explicit&&state.nextAt>now+coalesceMs)scheduleWake(state,now+coalesceMs,"backlog");
 if(!explicit&&Number.isFinite(retryDelay)&&retryDelay>=0&&state.nextAt>now+retryDelay)scheduleWake(state,now+retryDelay,"recovery");
 if(decision?.listen===true){
   state.mode="listening";
   scheduleWake(state,null,null);
 }
 const reaction=state.interruptWake??(state.interrupt?{dueAt:now,cause:"telegram_reactive",coalesced:0}:null);
 if(reaction&&(state.nextAt===null||reaction.dueAt<state.nextAt)){
   state.mode="active";
   scheduleWake(state,Math.max(now,reaction.dueAt),reaction.cause,reaction.coalesced);
 }
 state.interrupt=false;
 state.interruptWake=null;
 if(decision?.pause===true){
   state.mode="agent_paused";
   scheduleWake(state,null,null);
 }
}

export function setupWakeIngress(sql){
 sql.exec("CREATE TABLE IF NOT EXISTS wake_ingress (event_key TEXT PRIMARY KEY, expires INTEGER NOT NULL, route TEXT NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS wake_ingress_expiry ON wake_ingress(expires)");
}

const eventKey=e=>(e.source==="external"?"external:":"telegram:")+e.id;
export function pruneWakeIngress(sql,now){
 sql.exec("DELETE FROM wake_ingress WHERE event_key IN (SELECT event_key FROM wake_ingress WHERE expires<=? ORDER BY expires LIMIT 50)",now);
}
export function saveWakeIngress(sql,event,receipt,now){
 pruneWakeIngress(sql,now);
 sql.exec("INSERT OR REPLACE INTO wake_ingress VALUES (?,?,?)",eventKey(event),now+retention,JSON.stringify(receipt));
}

export function wakeIngress(sql,messages,now){
 if(!messages.length)return [];
 const keys=messages.map(eventKey);
 const byKey=new Map(sql.exec("SELECT event_key,route FROM wake_ingress JOIN json_each(?) j ON event_key=j.value WHERE expires>?",
   JSON.stringify(keys),now).toArray().map(row=>[row.event_key,JSON.parse(row.route)]));
 return messages.flatMap((event,index)=>byKey.has(keys[index])?
   [{source:event.source??"telegram",id:event.id,...byKey.get(keys[index])}]:[]);
}

export function probeWakePolicy(){
 const e={source:"telegram",role:"owner",update:{message:{chat:{id:42,type:"private"},from:{id:42,is_bot:false}}}};
 const direct=evaluateWakePolicy(e,null);
 const suppressed=evaluateWakePolicy(e,{rules:[{sender:42,wake:false}],default:true});
 const thirdParty=evaluateWakePolicy({...e,role:"telegram"},null);
 const state={mode:"active",nextAt:10000};
 routeAcceptedWake(state,direct,"telegram",100);
 routeAcceptedWake(state,direct,"telegram",150);
 return direct.wake&&!suppressed.wake&&!thirdParty.wake&&state.nextAt===1600&&state.alarmCoalesced===1;
}
