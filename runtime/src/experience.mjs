import {wakeCauses,wakeRouteReasons} from "./wake-policy.mjs";

const day=86400000;
const priority={input_accepted:3,telegram_delivery:3,wake_finished:2,memory_revision:2,
 action_attempt:1,action_result:2,decision_accepted:1,decision_rejected:1,wake_started:1,external_action:2,
 segment_finished:1};
const statuses=new Set(["confirmed","failed","uncertain","rejected","partial","acted","no_action","execution_error",
 "partial_failure","listening","self_scheduled","agent_pause","unrecognized","decision_error","routes_unavailable","wake_failed","superseded",
 "yielded","interrupted"]);
const codes=new Set(["json","duplicate_key","shape","control","mixed_or_invalid_actions","unrecognized","invalid_action",
 "conflict","provider","route","quota","transport","array","single","shorthand","empty","reply","send",
 "native","structured","json","native_response","native_call","decision_schema","provider_schema","context_capacity","github_rest_path",
 "read_unavailable","model_budget","action_budget","external_budget","time_budget","wall_time","provider_budget","provider_unavailable","no_progress","reactive_input","watchdog","interrupted","agent_exception"]);
const words=new Set("none pause listen sleep history observe inventory reply send remember revise memory experience sql telegram fetch patch runtime help github worker config session backup browser gmail storage secret infisical cloudflare ackuna api model journal event work".split(" "));
const number=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const opaque=x=>typeof x==="string"&&/^[a-z0-9:-]{1,90}$/i.test(x)?x:null;
const dialogRef=x=>typeof x==="string"&&/^dialog:[1-9]\d{0,14}$/.test(x);
export const initialRetention=30*day;

export function setupExperience(sql){
 sql.exec("CREATE TABLE IF NOT EXISTS experience_outbox (serial INTEGER PRIMARY KEY AUTOINCREMENT, priority INTEGER NOT NULL, envelope TEXT NOT NULL)");
 sql.exec("CREATE TABLE IF NOT EXISTS experience_local (id INTEGER PRIMARY KEY CHECK(id=1), dropped INTEGER NOT NULL DEFAULT 0, rejected INTEGER NOT NULL DEFAULT 0)");
 sql.exec("INSERT OR IGNORE INTO experience_local(id) VALUES(1)");
 sql.exec("CREATE TABLE IF NOT EXISTS experience_dialog (seq INTEGER PRIMARY KEY, event_id TEXT UNIQUE, retire_at INTEGER NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS experience_dialog_retire ON experience_dialog(retire_at,seq)");
}

export function journalEvent(sql,kind,data,now,pressure){
 try{return experienceEvent(sql,kind,data,now,pressure);}catch{
   try{sql.exec("UPDATE experience_local SET rejected=rejected+1 WHERE id=1");}catch{}
   return null;
 }
}

export function experienceEvent(sql,kind,data={},now=Date.now(),pressure=false){
 const rank=priority[kind];
 if(!rank)return null;
 const count=sql.exec("SELECT count(*) n FROM experience_outbox").one().n;
 if(count>=8192||count>=4096&&rank<3){
   sql.exec("UPDATE experience_local SET dropped=dropped+1 WHERE id=1");
   if(rank<3||count>=8192&&!sql.exec("DELETE FROM experience_outbox WHERE serial=(SELECT min(serial) FROM experience_outbox WHERE priority<3)").rowsWritten)return null;
 }
 const id=crypto.randomUUID();
 const origin=["owner","telegram","external","agent_action","host","dream"].includes(data.origin)?data.origin:"host";
 const compact={};
 if(statuses.has(data.status))compact.status=data.status;
 if(words.has(data.action))compact.action=data.action;
 if(data.mode==="reply"||data.mode==="send")compact.mode=data.mode;
 if(["telegram","event","scheduled"].includes(data.cause))compact.cause=data.cause;
 if(wakeCauses.includes(data.wakeTrigger))compact.wakeTrigger=data.wakeTrigger;
 if(["cloudflare","gemini","groq","custom","subscription"].includes(data.route))compact.route=data.route;
 if(data.provenance==="workspace"||data.provenance==="independent")compact.provenance=data.provenance;
 const detail={...compact};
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
 const reduced=count>1024||pressure;
 const detailDays=rank===3?(reduced?7:21):rank===2?(reduced?1:7):(reduced?0:3);
 const days=rank===3?(reduced?30:90):rank===2?(reduced?7:30):(reduced?2:10);
 const envelope={id,kind,origin,at:number(data.at)??now,wake:number(data.wake),iteration:number(data.iteration),
   causal_id:opaque(data.causalId??data.actionId??data.eventId),compact:JSON.stringify(compact),
   detail:detailDays?JSON.stringify(detail):null,source_ref:detailDays&&dialogRef(data.sourceRef)?data.sourceRef:null,
   eligible:data.eligible===true?1:0,material:data.material===true?1:0,detail_until:now+detailDays*day,expires_at:now+days*day};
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
       FROM json_each(?) WHERE json_extract(value,'$.expires_at')>? AND NOT EXISTS
         (SELECT 1 FROM experience_tombstones WHERE id=json_extract(value,'$.id'))`).bind(batch,Date.now()).run();
     if(r.success===false)throw Error("experience_unconfirmed");
     host.experiencePressure=(r.meta?.size_after??0)>350_000_000;
     host.sql.exec("DELETE FROM experience_outbox WHERE serial<=?",rows.at(-1).serial);
   }
   return !host.sql.exec("SELECT 1 FROM experience_outbox LIMIT 1").toArray().length;
 };
 let pending;
 pending=flush().catch(()=>false).finally(()=>{if(host.experienceDelivery===pending)host.experienceDelivery=null;});
 return host.experienceDelivery=pending;
}

export async function readExperience(host,{before,id,wake,kind,limit,material}={}){
 const max=Math.min(30,Math.max(1,number(limit)??12));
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

export async function maintainExperience(db,now=Date.now()){
 const compacted=db.prepare(`UPDATE experience_stream SET detail=NULL,source_ref=NULL
    WHERE sequence IN (SELECT sequence FROM experience_stream WHERE detail_until<=? AND
      (detail IS NOT NULL OR source_ref IS NOT NULL) ORDER BY detail_until LIMIT 200)`).bind(now);
 const expired=db.prepare(`DELETE FROM experience_stream WHERE sequence IN
    (SELECT sequence FROM experience_stream WHERE expires_at<=? ORDER BY expires_at LIMIT 400)`).bind(now);
 await db.batch([compacted,db.prepare("UPDATE experience_meta SET compacted=compacted+changes() WHERE id=1"),
   expired,db.prepare("UPDATE experience_meta SET expired=expired+changes() WHERE id=1")]);
}
