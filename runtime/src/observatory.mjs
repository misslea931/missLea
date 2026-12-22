import {expectedWakeAlarm,wakeCauses} from "./wake-policy.mjs";
import {lifecycleCounts} from "./lifecycle.mjs";

const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const day=86400000;
const outcomes=["no_action","acted","unrecognized","decision_error","execution_error","partial_failure","uncertain",
 "listening","self_scheduled","agent_pause","routes_unavailable","wake_failed"];
export const tools="telegram model send reply history remember revise memory experience sql fetch patch github worker session inventory secret storage config api pause listen sleep observe journal".split(" ");
export function metrics(v){
 if(!v||typeof v!=="object")return null;
 const out={};
 for(const k of [...tools,"recalls","changes","programs","connected","disconnected","resources","customCalls","customUsage","customTokens",
   "nativeDecisions","structuredDecisions","jsonDecisions","formatRejected","formatRecovered",
   "modelAttempts","actionAttempts","externalUnits","reusedReads","repeatedReads","unavailableReads"])out[k]=count(v[k]);
 return out;
}
// No memory text or row identifiers are copied. Track actual SQL mutations, including direct writes.
export async function setup(db){
 const statements=["CREATE TABLE IF NOT EXISTS obs_days(day INTEGER PRIMARY KEY, added INTEGER DEFAULT 0, revised INTEGER DEFAULT 0, forgotten INTEGER DEFAULT 0, self INTEGER DEFAULT 0)"];
 for(const [op,col,ref] of [["INSERT","added","new"],["UPDATE","revised","new"],["DELETE","forgotten","old"]]){
   const self=x=>x+".kind IN ('belief','goal','value')";
   statements.push("CREATE TRIGGER IF NOT EXISTS obs_"+col+" AFTER "+op+" ON living_memory BEGIN INSERT INTO obs_days(day,"+col+",self) VALUES(unixepoch()/86400,1,("+self(ref)+(op==="UPDATE"?" OR "+self("old"):"")+")) ON CONFLICT(day) DO UPDATE SET "+col+"="+col+"+1,self=self+excluded.self; END");
 }
 await db.batch(statements.map(s=>db.prepare(s)));
}
export async function memory(db,dreamer){
 try{
   const [[summary,history,experience,dreaming,policy],cycles]=await Promise.all([db.batch([
    db.prepare("SELECT count(*) n,unixepoch(min(created_at))*1000 oldest,sum(revision-1) revisions FROM living_memory"),
    db.prepare("SELECT day,added,revised,forgotten,self FROM obs_days ORDER BY day DESC LIMIT 366"),
    db.prepare("SELECT inserted,material_count,compacted,expired FROM experience_meta WHERE id=1"),
    db.prepare("SELECT batches,retained,last_commit_at FROM dreaming_checkpoint WHERE id=1"),
    db.prepare("SELECT pressure,evicted FROM living_memory_policy WHERE id=1")
   ]),Promise.resolve().then(()=>dreamer?.cycleSummary()).catch(()=>null)]);
   const {n,oldest,revisions}=summary.results[0];
   const e=experience.results[0],d=dreaming.results[0],p=policy.results[0];
   return {n:count(n),oldest:count(oldest),revisions:count(revisions),
     days:history.results.map(r=>[count(r.day)*day,...["added","revised","forgotten","self"].map(k=>count(r[k]))]),
     experience:{recorded:count(e.inserted),material:count(e.material_count),compacted:count(e.compacted),expired:count(e.expired)},
     dreaming:{batches:count(d.batches),retained:count(d.retained),last:count(d.last_commit_at),
       ...(cycles?{cycles:count(cycles.cycles),calls:count(cycles.calls),tokens:count(cycles.tokens),
         interruptions:count(cycles.interruptions),lastCycle:count(cycles.last?.endedAt)}:{})},
     storage:{pressure:p.pressure===1,evicted:count(p.evicted)}};
 }catch{return null;}
}
// Published commissioning receipts from docs/first-demo-status.md. No interpolation between records.
const first=["10:28:24","10:28:45","10:29:05","10:34:18","10:46:53"].map((t,i)=>({wake:i+1,at:Date.parse("2026-12-12T"+t+"Z")}));
// Keep only the public projection in the outbox. Wake receipts already live in SQLite.
function project(r){
 const {wake,at,route,ms,reactive,calls,tokens,reported,actions,initiated,stored,trigger,alarmLagMs,coalesced,code,
   segments,interruptions,yields,budgetYields,wallMs}=r;
 return {wake,at,route:["gemini","cloudflare","groq","custom","subscription"].includes(route)?route:null,ms,reactive,calls,tokens,reported,actions,initiated,stored,
   ...(Number.isSafeInteger(segments)?{segments:count(segments),interruptions:count(interruptions),yields:count(yields),
     budgetYields:count(budgetYields),wallMs:count(wallMs)}:{}),
   ...(wakeCauses.includes(trigger)?{trigger,alarmLagMs:count(alarmLagMs),coalesced:count(coalesced)}:{}),
   ...(outcomes.includes(code)?{outcome:code}:{})};
}
export function reading(host,state,mem,now){
 const sql=host.sql;
 const {dropped,rejected}=sql.exec("SELECT dropped,rejected FROM experience_local WHERE id=1").one();
 if(mem)mem={...mem,experience:{...mem.experience,dropped:count(dropped),errors:count(rejected)}};
 const social=sql.exec(`WITH messages AS (
 SELECT at,role='lea' AS sent,CASE WHEN role='lea' THEN NULL WHEN role='owner' THEN ? ELSE json_extract(payload,'$.message.from.id') END AS peer
 FROM dialog LEFT JOIN updates USING(update_id) WHERE role='lea' OR role='owner' OR json_type(payload,'$.message')='object'
 UNION ALL SELECT at,1,peer FROM obs_sent)
 SELECT at/86400000*86400000 AS date,sum(1-sent) AS incoming,sum(sent) AS outgoing,count(distinct peer) AS people,max(at)/3600000*3600000 AS last FROM messages GROUP BY date ORDER BY date DESC LIMIT 366`,Number(host.env.TELEGRAM_OWNER_ID)).toArray();
 const people=sql.exec("SELECT count(distinct peer) n FROM (SELECT CASE WHEN role='owner' THEN ? ELSE json_extract(payload,'$.message.from.id') END peer FROM dialog JOIN updates USING(update_id) UNION SELECT peer FROM obs_sent UNION SELECT ? WHERE EXISTS(SELECT 1 FROM dialog WHERE role='lea'))",Number(host.env.TELEGRAM_OWNER_ID),Number(host.env.TELEGRAM_OWNER_ID)).one().n;
 const wakeRouting=state.wakeRouting?Object.fromEntries(["accepted","reactive","deferred","coalesced","errors","suppressed","rechecks","recheckErrors"]
   .map(k=>[k,count(state.wakeRouting[k])])):null;
 const {pending,deferred,history:{uncertain}}=lifecycleCounts(sql,now);
 return {asOf:now,started:first[0].at,total:state.wakes,last:state.lastWake,next:state.nextAt,active:!!state.pending,
   wakeRouting,nextTrigger:wakeCauses.includes(state.alarmCause)?state.alarmCause:null,lifecycle:{pending,deferred,uncertain},
   clock:null,mode:state.mode,social,people,memory:mem,wakes:(state.recentWakes??[]).map(project)};
}
export function expand(sql,base,sequence){
 const wakes=new Map();
 for(const r of [...first,...base.wakes])wakes.set(r.wake,r);
 for(const row of sql.exec("SELECT receipt FROM wake_log WHERE sequence<=? ORDER BY sequence DESC LIMIT 2000",sequence)){
   const r=project(JSON.parse(row.receipt));
   wakes.set(r.wake,r);
 }
 return {...base,wakes:[...wakes.values()].sort((a,b)=>a.wake-b.wake)};
}
export async function snapshot(host,state){
 const data=reading(host,state,await memory(host.env.MEMORY_DB,host.dreamStub?.()),Date.now());
 data.clock=(await host.ctx.storage.getAlarm())===expectedWakeAlarm(host.sql,state);
 return expand(host.sql,data,state.sequence);
}
