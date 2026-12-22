import {subscriptionRequestBytes} from "./astra-route.mjs";
import {scrub} from "./trace.mjs";
import {dispatchState} from "./progress.mjs";
import {journalEvent} from "./experience.mjs";

const page=16;
const day=86400000;
const intentPart=256*1024;
const intentPage=1200;
const intentIv=12;
const completedDetailLifetime=3*day;
// Inactivity is measured from the last claim, never from a read, a timer
// or a maintenance pass. An explicit deferral is a different state.
export const handoffLifetime=day;
const receiptLifetime=14*day;
export const inputLifetime=30*day;
const activeStates="('planned','dispatching','staged')";
const heldSince="coalesce(claimed_at,received_at)";
const dormant=`settled_at IS NULL AND lease IS NULL AND outcome LIKE 'held%' AND ${heldSince}<=?`;
export const inputView=`(SELECT *, CASE WHEN ${dormant} THEN 'archived_'||outcome ELSE outcome END AS disposition
  FROM execution_inputs)`;

// Archive is an executive disposition only. Keep the claim, original
// reason, delivery evidence and source available for deliberate review.
export function archiveHeldInputs(sql,now){
 sql.exec(`UPDATE wake_replies SET status='closed' WHERE status='open' AND update_id IN
   (SELECT dialog.update_id FROM execution_inputs JOIN dialog ON dialog.seq=execution_inputs.dialog_seq
    WHERE ${dormant})`,now-handoffLifetime);
 return sql.exec(`UPDATE execution_inputs SET settled_at=${heldSince}+?,outcome='archived_'||outcome
   WHERE ${dormant}`,handoffLifetime,now-handoffLifetime).rowsWritten;
}
const encoder=new TextEncoder(),decoder=new TextDecoder();
const states=["confirmed","failed","partial","uncertain","rejected","staged"];
const actionId=(wake,iteration,index)=>`${wake}:${iteration}:${index}`;
const inputId=(source,id)=>source+":"+String(id);
const telegramMessageKinds=["message","business_message","edited_message","edited_business_message","channel_post","edited_channel_post"];
const sqlRows=(sql,query,...args)=>sql.exec(query,...args).toArray();
const first=(sql,query,...args)=>sqlRows(sql,query,...args)[0];
const validId=value=>typeof value==="string"&&/^[1-9]\d{0,14}:[1-9]\d{0,14}:\d{1,15}$/.test(value);
const routeName=route=>["cloudflare","gemini","groq","custom","subscription"].includes(route)?route:null;
const validInputId=id=>typeof id==="string"&&id.length<=250;
const validOffset=offset=>Number.isSafeInteger(offset)&&offset>=0;

function pageText(text,offset,limit=intentPage){
 const lowSurrogateAt=index=>/[\uDC00-\uDFFF]/u.test(text[index]??"");
 if(!validOffset(offset)||offset>text.length||lowSurrogateAt(offset))return null;
 const end=Math.min(text.length,offset+limit);
 const next=lowSurrogateAt(end)?end-1:end;
 return {text:text.slice(offset,next),offset,nextOffset:next<text.length?next:null};
}

export function setupLifecycle(sql){
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_inputs (
   ordinal INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, source TEXT NOT NULL,
   event_id TEXT NOT NULL, dialog_seq INTEGER, payload TEXT, received_at INTEGER NOT NULL,
   attempts INTEGER NOT NULL DEFAULT 0, claimed_at INTEGER, lease INTEGER,
   visible INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0,
   settled_at INTEGER, outcome TEXT, recovered INTEGER
 )`);
 sql.exec("CREATE INDEX IF NOT EXISTS execution_inputs_ready ON execution_inputs(next_at,ordinal) WHERE settled_at IS NULL AND lease IS NULL");
 sql.exec("CREATE INDEX IF NOT EXISTS execution_inputs_dialog ON execution_inputs(dialog_seq)");
 sql.exec("CREATE INDEX IF NOT EXISTS execution_inputs_lease ON execution_inputs(lease)");
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_decisions (
   wake INTEGER NOT NULL, iteration INTEGER NOT NULL, route TEXT, actions INTEGER NOT NULL,
   at INTEGER NOT NULL, PRIMARY KEY(wake,iteration)
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_actions (
   ordinal INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, wake INTEGER NOT NULL,
   iteration INTEGER NOT NULL, position INTEGER NOT NULL, action TEXT NOT NULL, intent TEXT,
   state TEXT NOT NULL, receipt TEXT, updated_at INTEGER NOT NULL, closed_at INTEGER
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_intents (
   id TEXT NOT NULL REFERENCES execution_actions(id) ON DELETE CASCADE,
   part INTEGER NOT NULL, sealed BLOB NOT NULL, PRIMARY KEY(id,part)
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_results (
   id TEXT NOT NULL REFERENCES execution_actions(id) ON DELETE CASCADE,
   part INTEGER NOT NULL, sealed BLOB NOT NULL, PRIMARY KEY(id,part)
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_deliveries (
   id TEXT PRIMARY KEY REFERENCES execution_actions(id) ON DELETE CASCADE
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_continuations (
   wake INTEGER PRIMARY KEY, checkpoint BLOB, plan_iteration INTEGER, controls TEXT,
   updated_at INTEGER NOT NULL
 )`);
 sql.exec("CREATE TABLE IF NOT EXISTS execution_note (id INTEGER PRIMARY KEY CHECK(id=1), sealed BLOB NOT NULL)");
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_scopes (
   wake INTEGER NOT NULL, scope TEXT NOT NULL, checkpoint BLOB, plan_iteration INTEGER, controls TEXT,
   updated_at INTEGER NOT NULL, PRIMARY KEY(wake,scope)
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_scope_notes (
   wake INTEGER NOT NULL, scope TEXT NOT NULL, sealed BLOB NOT NULL, PRIMARY KEY(wake,scope)
 )`);
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_decision_contexts (
   wake INTEGER NOT NULL, iteration INTEGER NOT NULL, context TEXT NOT NULL, scope TEXT NOT NULL, restricted INTEGER NOT NULL,
   PRIMARY KEY(wake,iteration), FOREIGN KEY(wake,iteration) REFERENCES execution_decisions(wake,iteration) ON DELETE CASCADE
 )`);
 sql.exec("CREATE INDEX IF NOT EXISTS execution_decision_context_key ON execution_decision_contexts(context,wake,iteration)");
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_context_notes (
   context TEXT NOT NULL, restricted INTEGER NOT NULL, sealed BLOB NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(context,restricted)
 )`);
 sql.exec("CREATE INDEX IF NOT EXISTS execution_actions_wake ON execution_actions(wake,state)");
 sql.exec("CREATE INDEX IF NOT EXISTS execution_actions_dispatching ON execution_actions(id) WHERE state='dispatching'");
 sql.exec("CREATE INDEX IF NOT EXISTS execution_actions_staged ON execution_actions(wake) WHERE state='staged'");
}

function accept(sql,source,id,dialogSeq,payload,receivedAt,recovered=null){
 return sql.exec(`INSERT OR IGNORE INTO execution_inputs(id,source,event_id,dialog_seq,payload,received_at,recovered)
   VALUES(?,?,?,?,?,?,?)`,inputId(source,id),source,String(id),dialogSeq,payload,receivedAt,recovered).rowsWritten>0;
}

function hydrate(sql,row){
 if(row.dialog_seq===null)return JSON.parse(row.payload);
 const found=first(sql,`SELECT update_id id,text,role,at,payload,event_id experienceId
   FROM dialog LEFT JOIN updates USING(update_id) LEFT JOIN experience_dialog USING(seq)
   WHERE dialog.seq=?`,row.dialog_seq);
 if(!found)return null;
 const {payload,...message}=found;
 if(!payload)return message;
 const update=JSON.parse(payload);
 const field=update._dialogTextField;
 if(field&&update.message){
   update.message[field]=(update._dialogTextPrefix??"")+message.text;
   delete update._dialogTextField;
   delete update._dialogTextPrefix;
 }
 if(!message.text&&message.role==="owner")message.text=JSON.stringify(update);
 return {...message,update};
}

export function readWaitingTelegram(sql,id){
 const row=first(sql,"SELECT seq AS dialog_seq FROM dialog WHERE update_id=? AND waiting=1",id);
 return row?hydrate(sql,row):null;
}

function telegramText(event){
 if(!event.update)return event.text;
 const kind=telegramMessageKinds.find(key=>event.update[key]);
 const text=kind&&event.update[kind]?.text;
 if(typeof text!=="string")return undefined;
 return text;
}

export function recoverInterrupted(sql,now){
 sql.exec(`UPDATE execution_inputs SET lease=NULL,visible=0,outcome=CASE WHEN visible=-1 THEN 'deferred' ELSE 'interrupted' END
   WHERE lease IS NOT NULL AND settled_at IS NULL`);
 abandonPlans(sql,now);
}

// Only an unfinished logical wake owns a dispatch cursor. Never revive
// abandoned steps or infer a failed effect from a missing acknowledgement.
function abandonPlans(sql,now,liveWake=null){
 fenceDispatches(sql,now,liveWake,false);
 sql.exec(`UPDATE execution_actions SET state='superseded',updated_at=?
   WHERE state IN ('planned','staged') AND wake IS NOT ?`,now,liveWake);
}

function fenceDispatches(sql,now,sequence,current){
 const match=current?"IS":"IS NOT";
 sql.exec(`UPDATE wake_replies SET status='uncertain' WHERE sequence ${match} ? AND status='dispatching'`,sequence);
 // A crash can prevent the Agent from journaling the result. Only the
 // transition owns this fact, so another recovery cannot emit it twice.
 const rows=sqlRows(sql,`UPDATE execution_actions
   SET state=CASE WHEN action IN ('pause','listen','sleep') THEN 'planned' ELSE 'uncertain' END,
   updated_at=? WHERE wake ${match} ? AND state='dispatching'
   RETURNING wake,iteration,position,id,action,state`,now,sequence);
 for(const {wake,iteration,position,id,action,state} of rows){
   if(state==="uncertain")journalEvent(sql,"action_result",
     {origin:"host",wake,iteration,index:position,actionId:id,action,status:state,reason:"interrupted"},now);
 }
}

// A technical segment can end inside a logical wake. Preserve the wake's
// input leases and controls already staged for commit, and fence dispatches
// without acknowledgements.
export function recoverSegment(sql,sequence,now){
 fenceDispatches(sql,now,sequence,true);
}

// Earlier releases used the final wake outcome as the status of unfinished
// inputs. A confirmed reply or an accepted decision for the input gives us
// evidence of prior work, not evidence that the owner's intent was fulfilled.
// Earlier final-wake classifications without matching evidence are ambiguous.
// Preserve these records as reviewable work without inventing fulfillment;
// fresh and explicitly deferred/resumed inputs retain their eligibility.
export function classifyPriorInputs(sql){
 return sql.exec(`UPDATE execution_inputs AS i
   SET outcome='held_review_'||outcome||CASE WHEN
     EXISTS(SELECT 1 FROM dialog JOIN wake_replies USING(update_id)
       WHERE dialog.seq=i.dialog_seq AND wake_replies.status IN ('confirmed','uncertain'))
     OR EXISTS(SELECT 1 FROM execution_decision_contexts c WHERE c.scope=i.id)
   THEN '' ELSE '_unverified' END
   WHERE i.source='telegram' AND i.settled_at IS NULL AND i.lease IS NULL AND i.attempts>0
   AND i.outcome IN ('acted','no_action','partial_failure','execution_error')
   AND EXISTS(SELECT 1 FROM dialog WHERE dialog.seq=i.dialog_seq AND role='owner')`).rowsWritten;
}

export function claimInputs(sql,sequence,now,legacy=[],resuming=false,finished=[]){
 classifyPriorInputs(sql);
 archiveHeldInputs(sql,now);
 for(const row of sqlRows(sql,"SELECT seq,update_id,at FROM dialog WHERE waiting=1 ORDER BY seq LIMIT ?",page)){
   accept(sql,"telegram",row.update_id,row.seq,null,row.at);
   sql.exec("UPDATE dialog SET waiting=0 WHERE seq=?",row.seq);
 }
 for(const row of sqlRows(sql,"SELECT id,body FROM event_inbox ORDER BY rowid LIMIT ?",page)){
   const event=JSON.parse(row.body);
   accept(sql,"external",row.id,null,row.body,event.observedAt??event.at??now);
   sql.exec("DELETE FROM event_inbox WHERE id=?",row.id);
 }
 for(const item of legacy.splice(0,page)){
   const event={...item,id:item.id??crypto.randomUUID()};
   accept(sql,event.source??"telegram",event.id,null,JSON.stringify(event),event.at??now);
 }
 const eligible=sqlRows(sql,`SELECT * FROM execution_inputs WHERE settled_at IS NULL
   AND (lease IS NULL OR lease=? AND visible>=0) AND next_at<=?
   AND coalesce(outcome,'') NOT LIKE 'held%'
   AND NOT EXISTS(SELECT 1 FROM json_each(?) WHERE value=execution_inputs.id)
   ORDER BY (attempts<>0),coalesce(claimed_at,received_at),ordinal LIMIT ?`,resuming?sequence:-1,now,JSON.stringify(finished),page);
 const messages=[];
 for(const row of eligible){
   const message=hydrate(sql,row);
   if(!message)continue;
   const {update}=message;
   const chat=(update?.message??update?.business_message??update?.callback_query?.message)?.chat?.id;
   let replyStatus;
   if(row.source==="telegram"&&Number.isSafeInteger(chat)){
     sql.exec(`INSERT INTO wake_replies VALUES(?,?,?,'open')
       ON CONFLICT(update_id) DO UPDATE SET sequence=excluded.sequence
       WHERE wake_replies.status='open'`,message.id,sequence,chat);
     replyStatus=first(sql,"SELECT status FROM wake_replies WHERE update_id=?",message.id)?.status;
   }
   const leased=row.lease===sequence;
   if(!leased)sql.exec(`UPDATE execution_inputs SET lease=?,claimed_at=?,attempts=attempts+1,visible=0 WHERE id=?`,sequence,now,row.id);
   messages.push({...message,observedAt:row.received_at,inputId:row.id,replyStatus,
     delivery:{state:row.recovered&&row.attempts===0?"recovered":row.attempts?"pending":"new",
       attempts:row.attempts+Number(!leased),reason:row.outcome??undefined}});
 }
 const freshRemaining=legacy.length+first(sql,`SELECT (SELECT count(*) FROM dialog WHERE waiting=1)+
   (SELECT count(*) FROM event_inbox)+
   (SELECT count(*) FROM execution_inputs WHERE attempts=0 AND settled_at IS NULL AND lease IS NULL AND next_at<=?
     AND coalesce(outcome,'') NOT LIKE 'held%') n`,now).n;
 return {messages,freshRemaining};
}

export function lifecycleCounts(sql,now=Date.now()){
 const count=first(sql,`SELECT count(*) pending,
   coalesce(sum(lease IS NOT NULL),0) leased,
   coalesce(sum(next_at>?),0) deferred,
   coalesce(sum(recovered IS NOT NULL),0) recovered,
   coalesce(sum(coalesce(disposition,'') LIKE 'held%'),0) held,
   coalesce(sum(lease IS NULL AND next_at<=? AND coalesce(disposition,'') NOT LIKE 'held%'),0) ready
   FROM ${inputView} WHERE settled_at IS NULL AND coalesce(disposition,'') NOT LIKE 'archived_%'`,
   now,now,now-handoffLifetime);
 const {activeActions,uncertain,partial}=first(sql,`SELECT
   count(*) FILTER(WHERE state IN ${activeStates}) activeActions,
   count(*) FILTER(WHERE state='uncertain' AND updated_at>?) uncertain,
   count(*) FILTER(WHERE state='partial' AND updated_at>?) partial FROM execution_actions`,
   now-receiptLifetime,now-receiptLifetime);
 const archivedInputs=first(sql,`SELECT count(*) n FROM ${inputView} WHERE disposition LIKE 'archived_%'
   AND coalesce(settled_at,${heldSince}+?)>?`,now-handoffLifetime,handoffLifetime,now-inputLifetime).n;
 return {...count,activeActions,history:{uncertain,partial,archivedInputs}};
}
export function unseenWakeInputs(sql,ids,now){
 const known=new Map(sqlRows(sql,"SELECT id,visible,settled_at,next_at,outcome FROM execution_inputs WHERE id IN (SELECT value FROM json_each(?))",
   JSON.stringify(ids)).map(row=>[row.id,row]));
 return ids.filter(id=>{
   const row=known.get(id);
   return !row||row.visible===0&&row.settled_at===null&&row.next_at<=now&&!row.outcome?.startsWith("held");
 });
}

export function settleInput(sql,sequence,id,op,afterMs,now,related=false){
 if(!validInputId(id)||!["resolve","cancel","defer","resume"].includes(op)||
    (afterMs!==undefined&&(op!=="defer"||!Number.isSafeInteger(afterMs)||afterMs<0||
      !Number.isSafeInteger(now+afterMs)||!Number.isFinite(new Date(now+afterMs).getTime()))))return {error:"event_arguments"};
 const row=first(sql,`SELECT id,lease,visible,outcome FROM execution_inputs WHERE id=? AND settled_at IS NULL
   AND (? OR lease=? AND visible>0)`,id,Number(related),sequence);
 if(!row){
   if(op==="resume"&&related&&sql.exec(`UPDATE execution_inputs SET settled_at=NULL,outcome='resumed',
       next_at=?,visible=0,lease=NULL WHERE id=? AND settled_at>? AND
       (outcome LIKE 'archived_%' OR outcome='quiet' AND source='telegram') AND
       (payload IS NOT NULL OR EXISTS (SELECT 1 FROM experience_dialog WHERE seq=execution_inputs.dialog_seq))`,
       now,id,now-inputLifetime).rowsWritten)
     return {id,status:"resumed",reopened:true};
   const settled=["resolve","cancel"].includes(op)&&first(sql,"SELECT outcome FROM execution_inputs WHERE id=? AND settled_at IS NOT NULL",id);
   return settled?{id,status:settled.outcome,already:true,priorOutcome:settled.outcome}:{error:"event_not_current"};
 }
 if(op==="resolve"||op==="cancel"){
   const status=op==="resolve"?"resolved":"cancelled";
   sql.exec(`UPDATE execution_inputs SET settled_at=?,outcome=?,lease=NULL,payload=NULL WHERE id=?`,now,status,id);
   return {id,status};
 }
 if(op==="resume"){
   if(!related&&row.lease===sequence&&row.visible>=0&&!row.outcome?.startsWith("held"))return {id,status:"resumed",already:true};
   sql.exec("UPDATE execution_inputs SET next_at=?,outcome='resumed',visible=0,lease=NULL WHERE id=?",now,id);
   return {id,status:"resumed",priorOutcome:row.outcome};
 }
 sql.exec(`UPDATE execution_inputs SET next_at=?,outcome='deferred',visible=?,lease=CASE WHEN ? THEN NULL ELSE lease END WHERE id=?`,
   now+(afterMs??0),related?0:-1,Number(related),id);
 return {id,status:"deferred",nextAt:now+(afterMs??0)};
}

export function readInput(sql,sequence,id,offset=0,now=Date.now(),related=false){
 if(!validInputId(id))return {error:"event_arguments"};
 if(!validOffset(offset))return {error:"event_offset"};
 const row=first(sql,`SELECT * FROM execution_inputs WHERE id=? AND
   ((settled_at IS NULL AND (? OR lease=? AND visible>0 AND next_at<=?))
   OR (? AND (settled_at IS NULL OR settled_at>?) AND
     (source='telegram' AND dialog_seq IS NOT NULL OR outcome LIKE 'archived_%')))`,
   id,Number(related),sequence,now,Number(related),now-inputLifetime);
 if(!row)return {error:"event_not_current"};
 const event=hydrate(sql,row);
 if(!event)return {error:"event_missing"};
 const ordinary=row.source==="telegram"?telegramText(event):undefined;
 const format=typeof ordinary==="string"?"text":"json";
 const raw=row.source==="telegram"?event.update??event:event;
 const input=pageText(format==="text"?ordinary:JSON.stringify(raw),offset);
 return input?{id,format,...input}:{error:"event_offset"};
}

export function finishInputScope(sql,sequence,code,result,now,scopeIds=null){
 const quiet=code==="no_action"||code==="acted";
 if(result?.lifecycle===true&&quiet){
   for(const id of Array.isArray(result.quietInputIds)?result.quietInputIds.slice(0,page):[]){
      if(typeof id!=="string"||scopeIds&&!scopeIds.includes(id))continue;
     const resolved=sql.exec(`UPDATE execution_inputs SET settled_at=?,outcome='quiet',lease=NULL,payload=NULL
       WHERE id=? AND lease=? AND visible=2 AND (NOT ? OR source<>'telegram' OR NOT EXISTS(
         SELECT 1 FROM dialog WHERE dialog.seq=execution_inputs.dialog_seq AND role='owner'))`,now,id,sequence,Number(result.holdOpen===true)).rowsWritten;
     if(resolved&&id.startsWith("telegram:"))sql.exec(`UPDATE wake_replies SET status='closed'
       WHERE update_id=? AND sequence=? AND status='open'`,Number(id.slice(9)),sequence);
   }
 }
 if(result?.holdReason||result?.holdOpen===true||result?.lifecycle===true){
   const status=result.holdReason==="protocol"?"held_protocol":result.holdReason==="no_progress"?"held_no_progress":result.holdReason==="source_policy"?"held_source_policy":
     ["partial_failure","execution_error","uncertain"].includes(code)?"held_"+code:"held";
   // A clock controls the next wake, never replays the presented input.
   // Keep unseen siblings and deliberate deferrals eligible independently.
   sql.exec(`UPDATE execution_inputs SET lease=NULL,visible=0,outcome=? WHERE lease=? AND settled_at IS NULL AND visible>=0
     AND (? OR visible>0)
     AND (? IS NULL OR id IN (SELECT value FROM json_each(?)))`,
     status,sequence,Number(!!result.holdReason),scopeIds?1:null,JSON.stringify(scopeIds));
 }
 const outcome=result?.listen?"listening":result?.pause?"agent_pause":Number.isFinite(result?.afterMs)?"scheduled":code;
 const terminalWork=quiet||["uncertain","partial_failure","execution_error"].includes(code);
 sql.exec(`UPDATE execution_inputs SET lease=NULL,visible=0,
   outcome=CASE WHEN visible=-1 THEN 'deferred' WHEN visible=0 AND ? THEN outcome ELSE ? END
   WHERE lease=? AND settled_at IS NULL AND (? IS NULL OR id IN (SELECT value FROM json_each(?)))`,
   Number(terminalWork),outcome,sequence,scopeIds?1:null,JSON.stringify(scopeIds));
}

export function supersedeScope(sql,sequence,scope,now,active=false){
 const row=active?first(sql,"SELECT plan_iteration FROM execution_continuations WHERE wake=?",sequence):
   first(sql,"SELECT plan_iteration FROM execution_scopes WHERE wake=? AND scope=?",sequence,scope);
 if(Number.isSafeInteger(row?.plan_iteration))sql.exec(`UPDATE execution_actions SET state='superseded',updated_at=?
   WHERE wake=? AND iteration=? AND state IN ('planned','staged')`,now,sequence,row.plan_iteration);
 if(hasCheckpointParts(sql))sql.exec("DELETE FROM execution_checkpoint_parts WHERE wake=? AND scope=?",sequence,active?"":scope);
 if(active)sql.exec("UPDATE execution_continuations SET checkpoint=NULL,plan_iteration=NULL,controls=NULL,updated_at=? WHERE wake=?",
   now,sequence);
 else sql.exec("UPDATE execution_scopes SET checkpoint=NULL,plan_iteration=NULL,controls=NULL,updated_at=? WHERE wake=? AND scope=?",
   now,sequence,scope);
}

export function finishLifecycle(sql,sequence,code,result,now,scopeIds=null,parked=[]){
 finishInputScope(sql,sequence,code,result,now,scopeIds);
 // A deliberate wake control may terminate while other inputs are parked or
 // simply awaiting their first decision. Their outcome belongs to their own
 // scope, not the last scope that happened to finish the logical wake.
 // Preserve independently observed provider deferrals if a global clock
 // decision ends this wake. Unrelated inputs are eligible on their own time;
 // their disposition was never decided by the final scope.
 for(const {id,nextAt} of parked){
   if(validInputId(id)&&Number.isSafeInteger(nextAt)&&nextAt>now)
     sql.exec("UPDATE execution_inputs SET next_at=max(next_at,?) WHERE id=? AND lease=? AND settled_at IS NULL",nextAt,id,sequence);
 }
 if(scopeIds)sql.exec(`UPDATE execution_inputs SET lease=NULL,visible=0,
   outcome=CASE WHEN visible=-1 THEN 'deferred' ELSE outcome END
   WHERE lease=? AND settled_at IS NULL`,sequence);
 recoverSegment(sql,sequence,now);
 const staged=sqlRows(sql,"SELECT id,action,intent FROM execution_actions WHERE wake=? AND state='staged' ORDER BY ordinal DESC",sequence);
 const applied=staged.find(row=>result?.scheduleActionId!==undefined?row.id===result.scheduleActionId:
   result?.pause?row.action==="pause":result?.listen?row.action==="listen":
   row.action==="sleep"&&Number.isFinite(result?.afterMs)&&JSON.parse(row.intent??"{}").minutes*60000===result.afterMs)?.id;
 for(const {id} of staged)sql.exec("UPDATE execution_actions SET state=?,updated_at=? WHERE id=?",
   id===applied?"confirmed":"superseded",now,id);
 sql.exec("UPDATE execution_actions SET state='superseded',updated_at=? WHERE wake=? AND state='planned'",now,sequence);
 releaseCheckpoints(sql,null);
}

export function setupCheckpointParts(sql){
 sql.exec(`CREATE TABLE IF NOT EXISTS execution_checkpoint_parts(
   wake INTEGER, scope TEXT, part INTEGER, sealed BLOB NOT NULL, PRIMARY KEY(wake,scope,part))`);
}
const hasCheckpointParts=sql=>!!first(sql,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='execution_checkpoint_parts'");

function releaseCheckpoints(sql,liveWake){
 if(hasCheckpointParts(sql))sql.exec("DELETE FROM execution_checkpoint_parts WHERE wake IS NOT ?",liveWake);
 for(const table of ["execution_continuations","execution_scopes","execution_scope_notes"])
   sql.exec(`DELETE FROM ${table} WHERE wake IS NOT ?`,liveWake);
 // The instance note is independent of every wake and execution lease.
}

// Swap only the active continuation. Action IDs and dispatch receipts belong to
// the whole wake and retain a single iteration sequence across all scopes.
export function switchExecutionScope(sql,sequence,from,to){
 if(from===to)return;
 if(hasCheckpointParts(sql)){
   sql.exec("DELETE FROM execution_checkpoint_parts WHERE wake=? AND scope=?",sequence,from||"");
   if(from)sql.exec("UPDATE execution_checkpoint_parts SET scope=? WHERE wake=? AND scope=''",from,sequence);
   sql.exec("UPDATE execution_checkpoint_parts SET scope='' WHERE wake=? AND scope=?",sequence,to);
 }
 if(from)sql.exec(`INSERT OR REPLACE INTO execution_scopes
   SELECT wake,?,checkpoint,plan_iteration,controls,updated_at FROM execution_continuations WHERE wake=?`,from,sequence);
 sql.exec("DELETE FROM execution_continuations WHERE wake=?",sequence);
 sql.exec(`INSERT INTO execution_continuations
   SELECT wake,checkpoint,plan_iteration,controls,updated_at FROM execution_scopes WHERE wake=? AND scope=?`,sequence,to);
 sql.exec("DELETE FROM execution_scopes WHERE wake=? AND scope=?",sequence,to);
}

export function recoveryDelay(sql,sequence,code,result){
 if(result?.holdReason||result?.pause||result?.listen||Number.isFinite(result?.afterMs)||
    !["unrecognized","decision_error","routes_unavailable","wake_failed"].includes(code)&&!result?.technicalFailure)return null;
 const {attempts}=first(sql,`SELECT min(attempts) attempts FROM execution_inputs WHERE lease=?
   AND settled_at IS NULL AND visible>=0`,sequence);
 return attempts===1?30000:attempts===2?60000:null;
}

function bounded(value,env){
 try{
   const cleaned=scrub(value,env).data;
   const encoded=JSON.stringify(cleaned);
   return encoded?.length<=3500?encoded:null;
 }catch{return null;}
}

const intentParameters=(id,iv)=>({name:"AES-GCM",iv,additionalData:encoder.encode(id)});
async function sealJson(key,id,encoded){
 const iv=crypto.getRandomValues(new Uint8Array(intentIv));
 const cipher=await crypto.subtle.encrypt(intentParameters(id,iv),key,encoder.encode(encoded));
 const blob=new Uint8Array(intentIv+cipher.byteLength);
 blob.set(iv);
 blob.set(new Uint8Array(cipher),intentIv);
 return blob;
}
async function openJson(key,id,blob){
 const data=new Uint8Array(blob);
 const clear=await crypto.subtle.decrypt(intentParameters(id,data.subarray(0,intentIv)),key,data.subarray(intentIv));
 return decoder.decode(clear);
}

export async function sealIntents(key,sequence,iteration,actions){
 return Promise.all(actions.map((action,index)=>action.action==="none"?null:
   sealJson(key,actionId(sequence,iteration,index),JSON.stringify(action))));
}

function saveSealed(sql,table,id,blob){
 for(let offset=0;offset<blob.byteLength;offset+=intentPart){
   sql.exec(`INSERT INTO ${table} VALUES(?,?,?)`,id,offset,blob.slice(offset,offset+intentPart));
 }
}

function readSealed(sql,table,sequence,id,maxBytes){
 if(!validId(id))return null;
 if(maxBytes!==undefined&&first(sql,`SELECT sum(length(sealed)) bytes FROM ${table} WHERE id=?`,id)?.bytes>maxBytes)return null;
 const rows=sqlRows(sql,`SELECT part,sealed FROM ${table} JOIN execution_actions USING(id)
   WHERE id=? AND wake<=? AND closed_at IS NULL AND (wake=? OR updated_at>?) ORDER BY part`,
   id,sequence,sequence,Date.now()-completedDetailLifetime);
 if(!rows.length)return null;
 const blob=new Uint8Array(rows.reduce((size,row)=>size+row.sealed.byteLength,0));
 for(const {part,sealed} of rows)blob.set(new Uint8Array(sealed),part);
 return blob;
}

export const readSealedIntent=(sql,sequence,id,maxBytes)=>readSealed(sql,"execution_intents",sequence,id,maxBytes);
export const readSealedResult=(sql,sequence,id,maxBytes)=>readSealed(sql,"execution_results",sequence,id,maxBytes);
export function sealResult(key,id,encoded){return sealJson(key,"result:"+id,encoded);}
export function openResult(key,id,blob){return openJson(key,"result:"+id,blob);}
export function pageWork(encoded,offset=0){
 const page=pageText(encoded,offset,4000);
 return page?{json:page.text,offset,nextOffset:page.nextOffset}:{error:"work_offset"};
}

export async function openIntent(key,id,blob,offset=0){
 if(!validId(id)||!validOffset(offset))return {error:"work_offset"};
 const page=pageText(await openIntentJson(key,id,blob),offset);
 return page?{json:page.text,offset:page.offset,nextOffset:page.nextOffset}:{error:"work_offset"};
}
export const openIntentJson=(key,id,blob)=>openJson(key,id,blob);

export async function expandWork(sql,key,sequence,rows,budget=subscriptionRequestBytes){
 // This projection is optional. Exact arguments and receipts remain pageable.
 for(const row of [...rows].reverse()){
   if(budget<=0)break;
   const result=readSealedResult(sql,sequence,row.id,budget);
   const content=result?JSON.parse(await openResult(key,row.id,result)):null;
   if(content?.private)continue;
   budget-=result?.byteLength??0;
   const intent=readSealedIntent(sql,sequence,row.id,budget);
   if(intent){
     budget-=intent.byteLength;
     row.arguments=JSON.parse(await openIntentJson(key,row.id,intent));
     row.privateArguments=!content&&row.providerRestricted!==false;
   }
   if(content)row.result=content.value;
 }
}

export function persistDecision(sql,env,sequence,iteration,route,actions,visibleIds,now,quietIds=visibleIds,sealed,controls,note,scope,context){
 if(!Number.isSafeInteger(iteration)||iteration<1||!Array.isArray(actions)||!Array.isArray(visibleIds)||!Array.isArray(quietIds))return false;
 if(sealed!==undefined&&(!Array.isArray(sealed)||sealed.length!==actions.length||
   actions.some((action,index)=>action?.action!=="none"&&!(sealed[index] instanceof Uint8Array))))return false;
 const inserted=sql.exec("INSERT OR IGNORE INTO execution_decisions VALUES(?,?,?,?,?)",
   sequence,iteration,routeName(route),actions.length,now).rowsWritten;
 if(!inserted)return false;
 const restricted=Number(controls?.privatePlan===true);
 if(context&&scope)sql.exec("INSERT INTO execution_decision_contexts VALUES(?,?,?,?,?)",sequence,iteration,context,scope,restricted);
 if(note instanceof Uint8Array){
   writeWorkingNote(sql,note);
 }
 if(controls&&typeof controls==="object"){
   const afterMs=Number.isSafeInteger(controls.afterMs)&&controls.afterMs>=0?controls.afterMs:undefined;
   const serialized=JSON.stringify({again:controls.again===true,afterMs,quietInputIds:quietIds.slice(0,page),
     ...(controls.privatePlan?{privatePlan:true}:controls.subscriptionRaw===true?{subscriptionRaw:true}:{})});
   sql.exec(`INSERT INTO execution_continuations(wake,plan_iteration,controls,updated_at) VALUES(?,?,?,?)
     ON CONFLICT(wake) DO UPDATE SET plan_iteration=excluded.plan_iteration,controls=excluded.controls,updated_at=excluded.updated_at`,
     sequence,iteration,serialized,now);
 }
 const fullyShown=new Set(quietIds.slice(0,page));
 for(const id of visibleIds.slice(0,page)){
   if(typeof id==="string")sql.exec("UPDATE execution_inputs SET visible=? WHERE id=? AND lease=? AND visible>=0",
     fullyShown.has(id)?2:1,id,sequence);
 }
 for(const [index,action] of actions.entries()){
   if(!action||action.action==="none")continue;
   const id=actionId(sequence,iteration,index);
   const intent=Object.fromEntries(["action","op","method","event_id","id","text","title","minutes","afterMs",
     "query","path","provider","name","revision","allowEarlyWake"]
     .filter(k=>typeof action[k]==="string"||typeof action[k]==="number"||typeof action[k]==="boolean")
     .map(k=>[k,typeof action[k]==="string"?action[k].slice(0,800):action[k]]));
   sql.exec(`INSERT INTO execution_actions(id,wake,iteration,position,action,intent,state,updated_at)
     VALUES(?,?,?,?,?,?,?,?)`,id,sequence,iteration,index,action.action,
     bounded(intent,env),"planned",now);
   if(sealed)saveSealed(sql,"execution_intents",id,sealed[index]);
 }
 return true;
}

export function startAction(sql,sequence,id,now){
 if(!validId(id))return false;
 const started=sql.exec(`UPDATE execution_actions SET state='dispatching',updated_at=?
   WHERE wake=? AND id=? AND state='planned'`,now,sequence,id).rowsWritten;
 return !!started;
}

export function claimDelivery(sql,sequence,id,action){
 if(!validId(id))return false;
 return !!sql.exec(`INSERT OR IGNORE INTO execution_deliveries
   SELECT id FROM execution_actions WHERE wake=? AND id=? AND action=? AND state='dispatching'`,
   sequence,id,action).rowsWritten;
}

export function completeAction(sql,env,sequence,id,receipt,now,sealed){
 if(!validId(id)||!states.includes(receipt?.state))return false;
 const {eventId,error,delivered,result}=receipt;
 const protocolStatus=result?.status??result?.value?.status;
 const state=dispatchState(receipt.action,receipt.state,error,protocolStatus);
 const projection={state,eventId,error,delivered,exactResult:sealed instanceof Uint8Array||undefined,
   result:result&&{ok:result.ok,status:result.status??result.value?.status,sent:result.sent,id:result.id,revision:result.revision,
     receipts:Array.isArray(result.receipts)?result.receipts.slice(0,8).map(r=>({messageId:r.messageId,status:r.status})):undefined}};
 const done=sql.exec(`UPDATE execution_actions SET state=?,receipt=?,updated_at=?
   WHERE wake=? AND id=? AND state='dispatching'`,state,bounded(projection,env),now,sequence,id).rowsWritten;
 if(done&&sealed)saveSealed(sql,"execution_results",id,sealed);
 return !!done;
}

function actionView(row){
 const receipt=JSON.parse(row.receipt??"null");
 // The clock is committed after dispatch. The row carries its final state.
 if(receipt&&receipt.state!==row.state)receipt.state=row.state;
 return {id:row.id,wake:row.wake,iteration:row.iteration,index:row.position,action:row.action,state:row.state,
   at:row.updated_at,intent:JSON.parse(row.intent??"null"),receipt};
}

export async function sealCheckpoint(key,sequence,encoded){
 if(typeof encoded!=="string")return null;
 const value=JSON.parse(encoded);
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 return sealJson(key,"checkpoint:"+sequence,encoded);
}
export async function sealWorkingNote(key,note,privateNote=false){
 return typeof note==="string"?
   sealJson(key,"working-note",JSON.stringify({text:note,private:!!note&&privateNote===true})):null;
}

// Keep the existing singleton as the head. Split the sealed value across
// SQLite rows only when necessary. The decision transaction owns every part.
export function setupNoteParts(sql){
 sql.exec("CREATE TABLE IF NOT EXISTS execution_note_parts(part INTEGER PRIMARY KEY, sealed BLOB NOT NULL)");
}
const hasNoteParts=sql=>!!first(sql,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='execution_note_parts'");
function writeWorkingNote(sql,blob){
 sql.exec("DELETE FROM execution_scope_notes");
 sql.exec("DELETE FROM execution_context_notes");
 sql.exec("INSERT OR REPLACE INTO execution_note VALUES(1,?)",blob.slice(0,intentPart));
 if(hasNoteParts(sql))sql.exec("DELETE FROM execution_note_parts");
 if(blob.byteLength>intentPart){
   setupNoteParts(sql);
   for(let part=intentPart;part<blob.byteLength;part+=intentPart)
     sql.exec("INSERT INTO execution_note_parts VALUES(?,?)",part,blob.slice(part,part+intentPart));
 }
}

export async function readWorkingNote(sql,key){
 // Until the first write, take the latest dated legacy note across all
 // conversations. Its original restriction follows it. A clear is an
 // encrypted empty value so an earlier checkpoint can never restore it.
 const row=first(sql,"SELECT sealed FROM execution_note WHERE id=1")??
   first(sql,"SELECT sealed FROM execution_context_notes ORDER BY updated_at DESC,restricted DESC,context LIMIT 1");
 if(!row)return undefined;
 let sealed=row.sealed;
 if(hasNoteParts(sql)){
   const parts=sqlRows(sql,"SELECT part,sealed FROM execution_note_parts ORDER BY part");
   if(parts.length){
     sealed=new Uint8Array(parts.reduce((n,r)=>n+r.sealed.byteLength,row.sealed.byteLength));
     sealed.set(new Uint8Array(row.sealed));
     for(const part of parts)sealed.set(new Uint8Array(part.sealed),part.part);
   }
 }
 const value=JSON.parse(await openJson(key,"working-note",sealed));
 if(typeof value==="string")return value?{text:value,private:true}:undefined;
 return value.text?value:undefined;
}

export function workingNotePage(note,offset=0){
 if(!note)return {error:"note_missing"};
 const page=pageText(note.text,offset);
 return page?{workingNote:page,privateContext:note.private===true}:{error:"work_offset"};
}

export function persistCheckpoint(sql,sequence,blob,now){
 if(!(blob instanceof Uint8Array))return false;
 sql.exec(`INSERT INTO execution_continuations(wake,checkpoint,updated_at) VALUES(?,?,?)
   ON CONFLICT(wake) DO UPDATE SET checkpoint=excluded.checkpoint,updated_at=excluded.updated_at`,
   sequence,blob.slice(0,intentPart),now);
 if(hasCheckpointParts(sql))sql.exec("DELETE FROM execution_checkpoint_parts WHERE wake=? AND scope=''",sequence);
 if(blob.byteLength>intentPart){
   setupCheckpointParts(sql);
   for(let part=intentPart;part<blob.byteLength;part+=intentPart)
     sql.exec("INSERT INTO execution_checkpoint_parts VALUES(?,'',?,?)",sequence,part,blob.slice(part,part+intentPart));
 }
 return true;
}

export async function resumeExecution(sql,key,sequence){
 const record=first(sql,"SELECT checkpoint,plan_iteration,controls FROM execution_continuations WHERE wake=?",sequence);
 const {iteration}=first(sql,"SELECT coalesce(max(iteration),0) iteration FROM execution_decisions WHERE wake=?",sequence);
 if(record?.checkpoint&&hasCheckpointParts(sql)){
   const tail=sqlRows(sql,"SELECT part,sealed FROM execution_checkpoint_parts WHERE wake=? AND scope='' ORDER BY part",sequence);
   const data=new Uint8Array(tail.reduce((n,row)=>n+row.sealed.byteLength,record.checkpoint.byteLength));
   data.set(new Uint8Array(record.checkpoint));
   for(const {part,sealed} of tail)data.set(new Uint8Array(sealed),part);
   record.checkpoint=data;
 }
 const checkpoint=record?.checkpoint?JSON.parse(await openJson(key,"checkpoint:"+sequence,record.checkpoint)):{};
 const cursor=record?.plan_iteration;
 if(!Number.isSafeInteger(cursor)||cursor<=(checkpoint.completedIteration??0))
   return {...checkpoint,iteration,pendingPlan:null};
 const planned=sqlRows(sql,`SELECT * FROM execution_actions WHERE wake=? AND iteration=?
   ORDER BY position`,sequence,cursor);
 const steps=[],dispatched=[];
 for(const row of planned){
   if(row.closed_at!==null||row.state!=="planned"){dispatched.push(actionView(row));continue;}
   const blob=readSealedIntent(sql,sequence,row.id);
   if(!blob)throw Error("resume_intent_missing");
   steps.push({index:row.position,action:JSON.parse(await openJson(key,row.id,blob))});
 }
 const decision=first(sql,"SELECT route FROM execution_decisions WHERE wake=? AND iteration=?",sequence,cursor);
 return {...checkpoint,iteration,pendingPlan:{...JSON.parse(record.controls),iteration:cursor,route:decision?.route,
   actionCount:planned.length,steps,dispatched}};
}

export function lastWork(sql,sequence,context,scope,restricted=false,includeCurrentScope=false,now=Date.now()){
 // A handoff needs a positive conversation match. Missing provenance is
 // never permission to inject a legacy receipt into background cognition.
 if(!context)return {decisions:[],receipts:[],more:false};
 const joined="JOIN execution_decision_contexts c USING(wake,iteration)";
 const bounds=`c.context=? AND c.restricted<=? AND
   (a.wake=? OR a.wake=? AND (c.scope<>? OR ?))`;
 const params=[context,Number(restricted),sequence-1,sequence,scope,Number(includeCurrentScope),now-handoffLifetime];
 const receipts=sqlRows(sql,`SELECT a.*,c.restricted providerRestricted FROM execution_actions a ${joined}
   WHERE ${bounds} AND a.updated_at>? AND a.closed_at IS NULL AND state NOT IN ${activeStates}
   AND (a.wake=? OR state NOT IN ('uncertain','partial','superseded'))
   ORDER BY ordinal DESC LIMIT ?`,...params,sequence,page/2+1);
 const decisions=sqlRows(sql,`SELECT a.wake,a.iteration,a.route,a.actions,a.at FROM execution_decisions a ${joined}
   WHERE ${bounds} AND a.at>? ORDER BY a.wake DESC,a.iteration DESC LIMIT 4`,...params).reverse();
 return {decisions,receipts:receipts.slice(0,page/2).reverse().map(row=>({...actionView(row),providerRestricted:row.providerRestricted===0?false:undefined})),
   more:receipts.length>page/2};
}

export function inspectWork(sql,sequence,d,now,context){
 if(d?.op==="list"){
   const before=d.before;
   if(before!==undefined&&(!Number.isSafeInteger(before)||before<1))return {error:"work_arguments"};
   const rows=sqlRows(sql,`SELECT a.* FROM execution_actions a
     LEFT JOIN execution_decision_contexts c USING(wake,iteration) WHERE wake<=? AND ordinal<? AND closed_at IS NULL
     AND (wake=? OR updated_at>?) AND (? IS NULL OR c.context=? OR (?='background' AND c.context IS NULL))
     ORDER BY ordinal DESC LIMIT ?`,sequence,before??Number.MAX_SAFE_INTEGER,sequence,now-receiptLifetime,
     context??null,context??null,context??null,page+1);
   const items=rows.slice(0,page).map(row=>{
     const item=actionView(row);
     if(!context)return item;
     // Listing is navigational. Exact arguments and results keep independent
     // provenance checks on reads, including results too large to seal.
     const {intent,receipt,...reference}=item;
     return {...reference,error:receipt?.error};
   });
   return {items,before:rows.length>page?rows[page-1].ordinal:null};
 }
 if(!validId(d?.id))return {error:"work_arguments"};
 const row=first(sql,`SELECT * FROM execution_actions WHERE id=? AND wake<=? AND (wake=? OR updated_at>?)`,
   d.id,sequence,sequence,now-receiptLifetime);
 if(!row)return {error:"work_missing"};
 if(d.op==="read")return {item:actionView(row)};
 if(d.op!=="close"||["dispatching","planned","staged"].includes(row.state)&&row.wake===sequence)return {error:"work_close"};
 if(row.closed_at!==null)return {id:d.id,status:"closed",already:true};
 sql.exec("UPDATE execution_actions SET closed_at=? WHERE id=?",now,d.id);
 sql.exec("DELETE FROM execution_intents WHERE id=?",d.id);
 sql.exec("DELETE FROM execution_results WHERE id=?",d.id);
 return {id:d.id,status:"closed"};
}

// Logical expiry is enforced on reads even when Dreaming or D1 is offline.
// Reclaim in small transactions. Keep a decision's scope until its last
// receipt is gone, including when a single plan spans many cleanup batches.
export function retireLifecycle(sql,now,liveWake=null){
 classifyPriorInputs(sql);
 archiveHeldInputs(sql,now);
 abandonPlans(sql,now,liveWake);
 releaseCheckpoints(sql,liveWake);
 for(const table of ["execution_results","execution_intents"]){
   sql.exec(`DELETE FROM ${table} WHERE id IN (SELECT id FROM execution_actions WHERE
     wake IS NOT ? AND updated_at<=? AND id IN (SELECT id FROM ${table})
     ORDER BY ordinal LIMIT 100)`,liveWake,now-completedDetailLifetime);
 }
 sql.exec(`DELETE FROM execution_actions WHERE ordinal IN (SELECT ordinal FROM execution_actions
   WHERE wake IS NOT ? AND updated_at<=? ORDER BY updated_at LIMIT 100)`,liveWake,now-receiptLifetime);
 sql.exec(`DELETE FROM execution_decisions WHERE (wake,iteration) IN
   (SELECT wake,iteration FROM execution_decisions d WHERE wake IS NOT ? AND at<=?
    AND NOT EXISTS (SELECT 1 FROM execution_actions a WHERE a.wake=d.wake AND a.iteration=d.iteration)
    ORDER BY at LIMIT 50)`,liveWake,now-receiptLifetime);
 sql.exec(`DELETE FROM execution_inputs WHERE ordinal IN (SELECT ordinal FROM execution_inputs
   WHERE settled_at<=? AND lease IS NULL ORDER BY settled_at LIMIT 100)`,now-inputLifetime);
}

export function recoverAuditedInputs(sql,sequence,ids,now){
 const receipt=first(sql,"SELECT receipt FROM wake_log WHERE sequence=?",sequence)?.receipt;
 if(!receipt)return {error:"recovery_receipt"};
 const {code,sent}=JSON.parse(receipt);
 if(code!=="unrecognized"||sent!==0)return {error:"recovery_receipt"};
 const verified=ids.map(id=>{
   const previous=first(sql,"SELECT recovered FROM execution_inputs WHERE id=?",inputId("telegram",id));
   if(previous?.recovered===sequence)return {already:true};
   const row=first(sql,`SELECT d.seq,d.at,r.status,d.waiting FROM dialog d
     JOIN wake_replies r USING(update_id) WHERE d.update_id=? AND r.sequence=? AND d.role='owner'
     AND length(d.text)>0`,id,sequence);
   return row?.status==="open"&&row.waiting===0?row:null;
 });
 if(verified.some(row=>!row))return {error:"recovery_claim"};
 let recovered=0;
 for(const [index,id] of ids.entries()){
   const row=verified[index];
   if(row.already)continue;
   if(accept(sql,"telegram",id,row.seq,null,row.at,sequence))recovered++;
 }
 return {ok:true,recovered};
}
