import {safeRejectionDetail} from "./rejection-detail.mjs";
import {wakeCauses,wakeRouteReasons} from "./wake-policy.mjs";

const day=86400000;
const priority={recall:2,perception:2,cognition:2,input_accepted:3,telegram_delivery:3,wake_finished:2,memory_revision:2,
 action_attempt:1,action_result:2,decision_accepted:1,decision_rejected:1,wake_started:1,external_action:2,
 segment_finished:1};
const cognitionErrors=new Set(["subscription_model_effort_unavailable","unexpected_completed_model_or_status",
 "unexpected_completed_reasoning_effort","subscription_evidence_required","subscription_source_not_admitted",
 "subscription_invalid_reply","subscription_invalid_group","subscription_unavailable","astra_interrupted","astra_deadline"]);
const statuses=new Set(["confirmed","failed","uncertain","rejected","partial","acted","no_action","execution_error",
 "partial_failure","listening","self_scheduled","agent_pause","unrecognized","decision_error","routes_unavailable","wake_failed","superseded",
 "yielded","interrupted"]);
const codes=new Set(["json","duplicate_key","shape","control","mixed_or_invalid_actions","unrecognized","invalid_action",
 "conflict","provider","route","quota","transport","array","single","shorthand","empty","reply","send",
 "native","structured","json","native_response","native_call","decision_schema","provider_schema","context_capacity","github_rest_path",
 "read_unavailable","model_budget","action_budget","external_budget","time_budget","wall_time","provider_budget","provider_unavailable","no_progress","reactive_input","watchdog","interrupted","agent_exception"]);
const words=new Set("none pause listen sleep history observe world inventory reply send remember revise memory experience sql telegram fetch patch runtime help github worker config session backup browser gmail storage secret crypto infisical cloudflare ackuna api model journal event work".split(" "));
const number=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const opaque=x=>typeof x==="string"&&/^[a-z0-9:-]{1,90}$/i.test(x)?x:null;
const dialogRef=x=>typeof x==="string"&&/^dialog:[1-9]\d{0,14}$/.test(x);
export const initialRetention=30*day;

export function cognition(purpose,request,result){
 const confirmed=typeof result?.raw==="string"&&result.model===request.model;
 return {purpose,route:"subscription",requestedModel:request.model,requestedEffort:request.effort,
   modelConfirmed:confirmed,effortConfirmed:confirmed&&result.effortConfirmed===true,
   status:confirmed?"confirmed":result?.status===403||result?.status===422?"rejected":"failed",
   resource:result?.resource,providerStatus:result?.status??(confirmed?200:502),ms:result?.ms,tokens:result?.usage,retryAt:result?.retryAt};
}

export function setupExperience(sql){
 sql.exec("CREATE TABLE IF NOT EXISTS experience_outbox (serial INTEGER PRIMARY KEY AUTOINCREMENT, priority INTEGER NOT NULL, envelope TEXT NOT NULL)");
 sql.exec("CREATE TABLE IF NOT EXISTS experience_local (id INTEGER PRIMARY KEY CHECK(id=1), dropped INTEGER NOT NULL DEFAULT 0, rejected INTEGER NOT NULL DEFAULT 0)");
 sql.exec("INSERT OR IGNORE INTO experience_local(id) VALUES(1)");
 sql.exec("CREATE TABLE IF NOT EXISTS experience_dialog (seq INTEGER PRIMARY KEY, event_id TEXT UNIQUE, retire_at INTEGER NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS experience_dialog_retire ON experience_dialog(retire_at,seq)");
}

export function journalEvent(sql,kind,data,now,pressure,local){
 try{return experienceEvent(sql,kind,data,now,pressure,local);}catch{
   try{sql.exec("UPDATE experience_local SET rejected=rejected+1 WHERE id=1");}catch{}
   return null;
 }
}

export function experienceEvent(sql,kind,data={},now=Date.now(),pressure=false,local=false){
 const rank=priority[kind];
 if(!rank)return null;
 const id=crypto.randomUUID();
 const origin=["owner","telegram","external","agent_action","host","dream"].includes(data.origin)?data.origin:"host";
 const compact={};
 if(statuses.has(data.status))compact.status=data.status;
 if(words.has(data.action))compact.action=data.action;
 if(kind==="perception"){
   const {id,source,revision,lane,previousWake,actions,memoryId}=data.card;
   Object.assign(compact,{id,source,revision,lane,previousWake,actions,memoryId});
 }
 if(data.mode==="reply"||data.mode==="send")compact.mode=data.mode;
 if(["telegram","event","scheduled"].includes(data.cause))compact.cause=data.cause;
 if(wakeCauses.includes(data.wakeTrigger))compact.wakeTrigger=data.wakeTrigger;
 if(["cloudflare","gemini","groq","custom","subscription"].includes(data.route))compact.route=data.route;
 if(data.provenance==="workspace"||data.provenance==="independent")compact.provenance=data.provenance;
 if(kind==="cognition"){
   if(["primary","consultation","parallel","selection","reset","gate","dreaming"].includes(data.purpose))compact.purpose=data.purpose;
   if(typeof data.requestedModel==="string"&&/^[a-z0-9._-]{1,128}$/i.test(data.requestedModel))compact.requestedModel=data.requestedModel;
   if(typeof data.requestedEffort==="string"&&/^[a-z0-9_-]{1,32}$/i.test(data.requestedEffort))compact.requestedEffort=data.requestedEffort;
   for(const key of ["modelConfirmed","effortConfirmed","stored","dreaming"])
     if(typeof data[key]==="boolean")compact[key]=data[key];
 }
 if(kind==="recall"){
   if(typeof data.memoryId!=="string"||!data.memoryId||!number(data.revision))return null;
   Object.assign(compact,{memoryId:data.memoryId,revision:data.revision,mode:data.mode});
   if(data.mode==="context"&&["full","fragment","gist","excerpt"].includes(data.form)){
     compact.form=data.form;
     compact.characters=number(data.characters);
     if(["input","world","thought","experience","dialogue","association","accessible","spontaneous","self","tool"].includes(data.via))
       compact.via=data.via;
   }
 }
 if(["cognition","perception","recall"].includes(kind)&&opaque(data.presentation))compact.presentation=data.presentation;
 if(kind==="decision_rejected"){
   if(codes.has(data.reason))compact.reason=data.reason;
   if(data.reason==="invalid_action")Object.assign(compact,safeRejectionDetail(data));
 }
 const detail={...compact};
 if(kind==="perception"){
   const {title,at,seen,value,change,stale,archived}=data.card;
   Object.assign(detail,{title,at,seen,value,change,stale,archived});
 }
 if(kind==="cognition"){
   if(number(data.retryAt)!==null)detail.retryAt=data.retryAt;
   if(cognitionErrors.has(data.resource))detail.resource=data.resource;
 }
 for(const name of ["messageId","parts","index","count","ms","revision","providerStatus","sent","wakes","recalled","receivedAt","routeRule","alarmDueAt","coalesced",
   "segment","tokens","externalUnits"]){
   if(number(data[name])!==null)detail[name]=data[name];
 }
 for(const name of ["dispatch","reason"])if(codes.has(data[name]))detail[name]=data[name];
 if(wakeRouteReasons.includes(data.routeReason))
   detail.routeReason=data.routeReason;
 for(const name of ["actionId","memoryId","eventId"])if(opaque(data[name]))detail[name]=data[name];
 if(typeof data.again==="boolean")detail.again=data.again;
 if(data.historic===true)detail.historic=true;
 if(data.attachment===true)detail.attachment=true;
 const reduced=pressure;
 const detailDays=rank===3?(reduced?7:21):rank===2?(reduced?1:7):(reduced?0:3);
 const days=rank===3?(reduced?30:90):rank===2?(reduced?7:30):(reduced?2:10);
 const until=days=>now+days*day;
 const envelope={id,kind,origin,at:number(data.at)??now,wake:number(data.wake),iteration:number(data.iteration),
   causal_id:opaque(data.causalId??data.actionId??data.eventId),compact:JSON.stringify(compact),
   detail:detailDays?JSON.stringify(detail):null,source_ref:detailDays&&dialogRef(data.sourceRef)?data.sourceRef:null,
   eligible:data.eligible===true||kind==="action_result"&&origin==="agent_action"&&!!compact.action&&!!compact.status&&compact.action!=="world"?1:0,material:data.material===true?1:0,detail_until:until(detailDays),expires_at:until(days)};
 sql.exec("INSERT INTO experience_outbox(priority,envelope) VALUES(?,?)",rank,JSON.stringify(envelope));
 return id;
}

export function flushExperience(host){
 if(host.experienceDelivery)return host.experienceDelivery;
 const flush=async()=>{
   for(let i=0;i<2;i++){
     const rows=host.sql.exec("SELECT serial,envelope FROM experience_outbox ORDER BY serial LIMIT 100").toArray();
     if(!rows.length)return true;
     const batch="["+rows.map(r=>r.envelope).join(",")+"]";
     const fields=["id","kind","origin","at","wake","iteration","causal_id","compact","detail","source_ref",
       "eligible","material","detail_until","expires_at"];
     const r=await host.env.MEMORY_DB.prepare(`INSERT OR IGNORE INTO experience_stream(${fields.join(",")})
       SELECT ${fields.map(f=>"json_extract(value,'$."+f+"')").join(",")}
       FROM json_each(?) WHERE NOT EXISTS
         (SELECT 1 FROM experience_tombstones WHERE id=json_extract(value,'$.id'))`).bind(batch).run();
     if(r.success===false)throw Error("experience_unconfirmed");
     host.experiencePressure=host.env.MIGRATION_LOCAL_IMPORT!=="yes"&&(r.meta?.size_after??0)>350_000_000;
     host.sql.exec("DELETE FROM experience_outbox WHERE serial<=?",rows.at(-1).serial);
   }
   return !host.sql.exec("SELECT 1 FROM experience_outbox LIMIT 1").toArray().length;
 };
 let pending;
 pending=flush().catch(()=>false).finally(()=>{if(host.experienceDelivery===pending)host.experienceDelivery=null;});
 return host.experienceDelivery=pending;
}

export async function readExperience(host,{before,id,wake,kind,limit,material}={}){
 const max=Math.max(1,number(limit)??12);
 const clauses=["expires_at>?"],args=[Date.now()];
 if(number(before)){clauses.push("sequence<?");args.push(before);}
 if(opaque(id)){clauses.push("id=?");args.push(id);}
 if(number(wake)){clauses.push("wake=?");args.push(wake);}
 if(typeof kind==="string"&&Object.hasOwn(priority,kind)){clauses.push("kind=?");args.push(kind);}
 if(typeof material==="boolean"){clauses.push("material=?");args.push(Number(material));}
 const {results}=await host.env.MEMORY_DB.prepare(`SELECT * FROM experience_stream WHERE ${clauses.join(" AND ")}
   ORDER BY sequence DESC LIMIT ?`).bind(...args,max+1).all();
 const items=results.slice(0,max).map(r=>{
   const fine=r.detail_until>Date.now();
   const source=fine&&r.source_ref?host.experienceDialog(r.source_ref):null;
   return {id:r.id,version:1,sequence:r.sequence,kind:r.kind,wake:r.wake,iteration:r.iteration,causalId:r.causal_id,
     origin:r.origin,at:r.at,material:r.material===1,retainedUntil:r.expires_at,detail:JSON.parse(fine&&r.detail||r.compact),...(source?{source}:{})};
 });
 return {items,before:results.length>max?items.at(-1).sequence:null};
}

export async function maintainExperience(db,now=Date.now(),pressure=false){
 if(!pressure)return;
 const compacted=db.prepare(`UPDATE experience_stream SET detail=NULL,source_ref=NULL
    WHERE sequence IN (SELECT sequence FROM experience_stream WHERE detail_until<=? AND
      (detail IS NOT NULL OR source_ref IS NOT NULL) ORDER BY detail_until LIMIT 200)`).bind(now);
 const expired=db.prepare(`DELETE FROM experience_stream WHERE sequence IN
    (SELECT sequence FROM experience_stream WHERE expires_at<=? ORDER BY expires_at LIMIT 400)`).bind(now);
 await db.batch([compacted,db.prepare("UPDATE experience_meta SET compacted=compacted+changes() WHERE id=1"),
   expired,db.prepare("UPDATE experience_meta SET expired=expired+changes() WHERE id=1")]);
}


// Only previously delivered public perceptions and non-textual own outcomes
// from the preceding wake. Conversation bodies remain in their scoped stores.
export async function recentExperience(db,wake,now){
 if(!Number.isSafeInteger(wake))return [];
 const {results}=await db.prepare(`SELECT sequence,at,kind,causal_id,compact,
   CASE WHEN detail_until>? THEN detail END detail FROM experience_stream
   WHERE wake=? AND at<=? AND expires_at>? AND
   ((origin='host' AND kind IN ('perception','wake_finished')) OR
    (origin='agent_action' AND kind='action_result')) ORDER BY sequence`).bind(now,wake,now,now).all();
 const events=[];
 for(const row of results){
   const c=JSON.parse(row.compact);
   const item={wake,sequence:row.sequence,at:row.at,kind:row.kind};
   if(row.kind==="perception"){
     if(!["common","journal","social","personal","read"].includes(c.lane))continue;
     const detail=row.detail?JSON.parse(row.detail):null;
     events.push({...item,source:c.source,id:c.id,revision:c.revision,lane:c.lane,
       title:detail?.title,stale:detail?.stale,actionId:row.causal_id??undefined});
   }else if(c.status)events.push({...item,action:c.action,status:c.status,actionId:row.causal_id??undefined});
 }
 return events;
}
