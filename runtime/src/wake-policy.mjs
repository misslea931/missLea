export const defaultWakeMs=7_200_000;
export const coalesceMs=1500;
const policyTimeoutMs=2500;
export const wakeCauses=["scheduled","telegram_reactive","external_reactive","agent_schedule","retry","operator","backlog","recovery","continuation"];
export const wakeRouteReasons=["rule","configured_default","trusted_direct","default_defer","policy_unavailable","policy_invalid",
 "hook_unavailable","hook_invalid","custom_hook","inactive"];
const routingKeys=["accepted","reactive","deferred","coalesced","errors","suppressed"];
const errorReasons=["policy_unavailable","policy_invalid","hook_unavailable","hook_invalid"];
const retention=72*3600000;
const retryInterval=5000,maxRetryInterval=15*60*1000,maxChecks=4;
const policyFields=["source","role","kind","sender","chat","contains","id","thread","language","chatType"];
const nested=key=>/^(?:data|update)(?:\.[\w-]+)+$/.test(key);
function eventValue(event,key){
 let value=event;
 for(const part of key.split(".")){
   if(!value||typeof value!=="object"||!Object.hasOwn(value,part))return undefined;
   value=value[part];
 }
 return ["number","string","boolean"].includes(typeof value)?String(value):undefined;
}

export function isDirectTelegramMessage(e){
 const message=e.update?.message;
 return (e.source??"telegram")==="telegram"&&["owner","telegram"].includes(e.role)&&message?.chat?.type==="private"&&
   message.from?.is_bot===false&&Number.isSafeInteger(message.from.id)&&message.from.id===message.chat.id;
}

export function evaluateWakePolicy(e,policy){
 if(policy!=null&&(typeof policy!=="object"||Array.isArray(policy)||
    "rules" in policy&&!Array.isArray(policy.rules)||
    "default" in policy&&typeof policy.default!=="boolean"))return {wake:false,reason:"policy_invalid"};
 const rules=policy?.rules??[];
 if(rules.some(rule=>!rule||typeof rule.wake!=="boolean"||Object.entries(rule).some(([key,value])=>
   key!=="wake"&&(!policyFields.includes(key)&&!nested(key)||typeof value!=="string"&&(key==="contains"||!Number.isSafeInteger(value))))))
   return {wake:false,reason:"policy_invalid"};
 const u=e.update??{};
 const key=Object.keys(u).find(k=>k!=="update_id");
 const body=u[key]??{};
 const fields={id:e.id,thread:e.data?.thread??body.message_thread_id,language:body.from?.language_code,chatType:body.chat?.type,source:e.source??"telegram",role:e.role,kind:e.kind??key,
   sender:body.from?.id??body.sender_chat?.id??e.data?.sender,chat:body.chat?.id??body.message?.chat?.id??e.data?.chat};
 // Prefer the most specific match. Equally specific rules are explicit overrides in declaration order.
 let chosen;
 for(const [index,rule] of rules.entries()){
   if(Object.entries(rule).every(([k,v])=>k==="wake"||(k==="contains"?
     typeof v==="string"&&String(e.text??JSON.stringify(e.data)).includes(v):
     nested(k)?eventValue(e,k)===String(v):Object.hasOwn(fields,k)&&fields[k]!=null&&String(fields[k])===String(v)))){
     const specificity=Object.keys(rule).length;
     if(!chosen||specificity>=chosen.specificity)chosen={specificity,index,wake:rule.wake};
   }
 }
 if(chosen)return {wake:chosen.wake,reason:"rule",rule:chosen.index};
 if(typeof policy?.default==="boolean")return {wake:policy.default,reason:"configured_default"};
 if(isDirectTelegramMessage(e))return {wake:true,reason:"trusted_direct"};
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
   const reason=wakeRouteReasons.includes(result.reason)?result.reason:"custom_hook";
   if(result.wake&&(errorReasons.includes(reason)||reason==="inactive"))return {wake:false,reason:"hook_invalid"};
   return {wake:result.wake,reason,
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
   if(state.pending.running===false&&(state.nextAt===null||dueAt<state.nextAt))scheduleWake(state,dueAt,"continuation");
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

function routingCounters(state){
 return state.wakeRouting??=Object.fromEntries(routingKeys.map(k=>[k,0]));
}
const routesWhile=state=>state.mode==="active"||state.mode==="listening";
const transient=route=>route.reason==="policy_unavailable"||route.reason==="hook_unavailable";

function routeDecision(state,route,source,now,counters){
 if(!routesWhile(state)||route.reason==="inactive")return {disposition:"inactive",dueAt:state.nextAt};
 if(!route.wake)return {disposition:"deferred",dueAt:state.nextAt};
 const result=react(state,source,now);
 if(result.disposition==="coalesced")counters.coalesced++;
 if(result.disposition!=="earlier_alarm")counters.reactive++;
 return result;
}

export function routeAcceptedWake(state,route,source,now){
 const counters=routingCounters(state);
 counters.accepted++;
 if(errorReasons.includes(route.reason))counters.errors++;
 const result=routeDecision(state,route,source,now,counters);
 if(result.disposition==="inactive")counters.suppressed++;
 if(result.disposition==="deferred")counters.deferred++;
 return result;
}

const deliberateWait=state=>state.mode==="listening"||state.mode==="agent_paused";

// Upgrade only an unarmed, agent-selected wait. Preserve operator controls,
// existing timers, pending continuations and the last committed decision.
export function rearmLegacyWait(state,now,idle){
 if(!state||!deliberateWait(state)||state.pending||state.nextAt!=null)return false;
 const at=state.lastExecution?.at;
 const start=Number.isSafeInteger(at)&&at>=0&&at<=now?at:now;
 const due=start+(state.fallbackMs??idle);
 scheduleWake(state,Number.isFinite(new Date(due).getTime())?Math.max(now+coalesceMs,due):now+idle,"scheduled");
 return true;
}

export function claimWakeClock(state,now){
 if(!Number.isSafeInteger(state.nextAt)||state.nextAt>now)return false;
 if(deliberateWait(state))state.mode="active";
 return state.mode==="active";
}

export function finishWakeSchedule(state,now,decision,idle,freshRemaining=0,retryDelay=null){
 if(state.mode==="paused"||state.mode==="stopped")return;
 const explicit=Number.isFinite(decision?.afterMs)&&decision.afterMs>=0;
 const due=now+(explicit?decision.afterMs:state.fallbackMs??idle);
 scheduleWake(state,Number.isFinite(new Date(due).getTime())?Math.trunc(due):now+idle,explicit?"agent_schedule":"scheduled");
 const waiting=decision?.listen===true||decision?.pause===true;
 state.mode=decision?.pause?"agent_paused":decision?.listen?"listening":"active";
 if(!waiting&&freshRemaining>0&&!explicit&&state.nextAt>now+coalesceMs)scheduleWake(state,now+coalesceMs,"backlog");
 if(!waiting&&!explicit&&Number.isFinite(retryDelay)&&retryDelay>=0&&state.nextAt>now+retryDelay)scheduleWake(state,now+retryDelay,"recovery");
 const reaction=state.interruptWake??(state.interrupt?{dueAt:now,cause:"telegram_reactive",coalesced:0}:null);
 if(!decision?.pause&&reaction&&reaction.dueAt<state.nextAt){
   state.mode="active";
   scheduleWake(state,Math.max(now,reaction.dueAt),reaction.cause,reaction.coalesced);
 }
 state.interrupt=false;
 state.interruptWake=null;
}

export function setupWakeIngress(sql){
 sql.exec("CREATE TABLE IF NOT EXISTS wake_ingress (event_key TEXT PRIMARY KEY, expires INTEGER NOT NULL, route TEXT NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS wake_ingress_expiry ON wake_ingress(expires)");
 sql.exec("CREATE TABLE IF NOT EXISTS wake_route_retry (update_id INTEGER PRIMARY KEY,due_at INTEGER NOT NULL,attempt INTEGER NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS wake_route_retry_due ON wake_route_retry(due_at,update_id)");
}

export function queueWakeRouteRetry(sql,state,event,route,now){
 if(!routesWhile(state)||!transient(route)||!isDirectTelegramMessage(event))return null;
 const dueAt=now+retryInterval;
 sql.exec("INSERT OR IGNORE INTO wake_route_retry VALUES (?,?,0)",event.id,dueAt);
 return dueAt;
}

export function wakeRouteRetryAt(sql,state){
 if(!routesWhile(state))return null;
 return sql.exec("SELECT due_at FROM wake_route_retry ORDER BY due_at,update_id LIMIT 1").toArray()[0]?.due_at??null;
}

export function expectedWakeAlarm(sql,state,retryAt=wakeRouteRetryAt(sql,state)){
 if(state.nextAt==null)return retryAt;
 return retryAt===null?state.nextAt:Math.min(state.nextAt,retryAt);
}

export function discardDequeuedWakeRoutes(sql){
 sql.exec(`DELETE FROM wake_route_retry WHERE NOT EXISTS
   (SELECT 1 FROM dialog WHERE dialog.update_id=wake_route_retry.update_id AND waiting=1)`);
}

export function claimWakeRouteRetries(sql,state,now){
 if(!routesWhile(state))return [];
 discardDequeuedWakeRoutes(sql);
 const due=sql.exec(`SELECT update_id id,attempt FROM wake_route_retry WHERE due_at<=?
   ORDER BY due_at,update_id LIMIT ?`,now,maxChecks).toArray();
 return due.map(({id,attempt})=>{
   const next=attempt+1;
   const dueAt=now+Math.min(maxRetryInterval,retryInterval*2**Math.min(next,8));
   sql.exec("UPDATE wake_route_retry SET attempt=?,due_at=? WHERE update_id=?",next,dueAt,id);
   return {id,attempt:next,dueAt};
 });
}

export function finishWakeRouteRetry(sql,state,check,route,now){
 const current=sql.exec(`SELECT 1 FROM wake_route_retry JOIN dialog USING(update_id)
   WHERE update_id=? AND attempt=? AND waiting=1`,check.id,check.attempt).toArray()[0];
 if(!current||!routesWhile(state))return false;
 if(!route||!transient(route))sql.exec("DELETE FROM wake_route_retry WHERE update_id=?",check.id);
 if(!route)return false;
 const counters=routingCounters(state);
 counters.rechecks=(counters.rechecks??0)+1;
 if(errorReasons.includes(route.reason))counters.recheckErrors=(counters.recheckErrors??0)+1;
 const result=routeDecision(state,route,"telegram",now,counters);
 const receipt={attempt:check.attempt,at:now,policy:route,...result,...(transient(route)?{retryAt:check.dueAt}:{})};
 sql.exec("UPDATE wake_ingress SET route=json_set(route,'$.routingRetry',json(?)) WHERE event_key=?",JSON.stringify(receipt),"telegram:"+check.id);
 return true;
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
 const thirdParty=evaluateWakePolicy({...e,role:"telegram",update:{message:{...e.update.message,chat:{id:42,type:"group"}}}},null);
 const state={mode:"active",nextAt:10000};
 routeAcceptedWake(state,direct,"telegram",100);
 routeAcceptedWake(state,direct,"telegram",150);
 return direct.wake&&!suppressed.wake&&!thirdParty.wake&&state.nextAt===1600&&state.alarmCoalesced===1;
}
