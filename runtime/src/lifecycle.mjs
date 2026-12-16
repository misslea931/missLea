import {scrub} from "./trace.mjs";

const page=16;
const day=86400000;
const intentPart=256*1024;
const intentPage=1200;
const intentIv=12;
const encoder=new TextEncoder(),decoder=new TextDecoder();
const states=["confirmed","failed","partial","uncertain","rejected","staged"];
const clockActions=["pause","listen","sleep"];
const actionId=(wake,iteration,index)=>`${wake}:${iteration}:${index}`;
const inputId=(source,id)=>source+":"+String(id);
const telegramMessageKinds=["message","business_message","edited_message","edited_business_message","channel_post","edited_channel_post"];
const sqlRows=(sql,query,...args)=>sql.exec(query,...args).toArray();
const first=(sql,query,...args)=>sqlRows(sql,query,...args)[0];
const validId=value=>typeof value==="string"&&/^[1-9]\d{0,14}:[1-9]\d{0,14}:\d{1,15}$/.test(value);
const routeName=route=>["cloudflare","gemini","custom"].includes(route)?route:null;
const validInputId=id=>typeof id==="string"&&id.length<=250;
const validOffset=offset=>Number.isSafeInteger(offset)&&offset>=0;

function pageText(text,offset){
 const lowSurrogateAt=index=>/[\uDC00-\uDFFF]/u.test(text[index]??"");
 if(!validOffset(offset)||offset>text.length||lowSurrogateAt(offset))return null;
 const end=Math.min(text.length,offset+intentPage);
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
 return kind==="message"&&event.role==="owner"?event.text??text:text;
}

export function completeReplyInput(sql,eventId,status,now){
 if(status!=="confirmed"&&status!=="uncertain")return;
 sql.exec(`UPDATE execution_inputs SET settled_at=?,outcome=?,lease=NULL,payload=NULL
   WHERE id=? AND settled_at IS NULL`,now,"reply_"+status,inputId("telegram",eventId));
}

export function recoverInterrupted(sql,now){
 const holds=sqlRows(sql,"SELECT update_id FROM wake_replies WHERE status='dispatching'");
 for(const {update_id} of holds)completeReplyInput(sql,update_id,"uncertain",now);
 sql.exec("UPDATE wake_replies SET status='uncertain' WHERE status='dispatching'");
 sql.exec(`UPDATE execution_inputs SET lease=NULL,visible=0,outcome=CASE WHEN visible=-1 THEN 'deferred' ELSE 'interrupted' END
   WHERE lease IS NOT NULL AND settled_at IS NULL`);
 sql.exec(`UPDATE execution_actions SET state=CASE WHEN action IN ('pause','listen','sleep') THEN 'planned' ELSE 'uncertain' END,
   updated_at=? WHERE state IN ('dispatching','staged')`,now);
}

export function claimInputs(sql,sequence,now,legacy=[]){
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
 const eligible=sqlRows(sql,`SELECT * FROM execution_inputs WHERE settled_at IS NULL AND lease IS NULL
   AND next_at<=? ORDER BY coalesce(claimed_at,received_at),ordinal LIMIT ?`,now,page);
 const messages=[];
 for(const row of eligible){
   const message=hydrate(sql,row);
   if(!message)continue;
   const {update}=message;
   const chat=(update?.message??update?.business_message??update?.callback_query?.message)?.chat?.id;
   if(row.source==="telegram"&&Number.isSafeInteger(chat)){
     sql.exec(`INSERT INTO wake_replies VALUES(?,?,?,'open')
       ON CONFLICT(update_id) DO UPDATE SET sequence=excluded.sequence
       WHERE wake_replies.status='open'`,message.id,sequence,chat);
     const status=first(sql,"SELECT status FROM wake_replies WHERE update_id=?",message.id)?.status;
     if(status==="confirmed"||status==="uncertain"||status==="dispatching"){
       completeReplyInput(sql,message.id,status==="confirmed"?"confirmed":"uncertain",now);
       continue;
     }
   }
   sql.exec(`UPDATE execution_inputs SET lease=?,claimed_at=?,attempts=attempts+1,visible=0 WHERE id=?`,sequence,now,row.id);
   messages.push({...message,observedAt:row.received_at,inputId:row.id,
     delivery:{state:row.recovered&&row.attempts===0?"recovered":row.attempts?"pending":"new",
       attempts:row.attempts+1,reason:row.outcome??undefined}});
 }
 const freshRemaining=legacy.length+first(sql,`SELECT (SELECT count(*) FROM dialog WHERE waiting=1)+
   (SELECT count(*) FROM event_inbox)+
   (SELECT count(*) FROM execution_inputs WHERE attempts=0 AND settled_at IS NULL AND lease IS NULL AND next_at<=?) n`,now).n;
 return {messages,freshRemaining};
}

export function lifecycleCounts(sql,now=Date.now()){
 const count=first(sql,`SELECT count(*) pending,
   coalesce(sum(lease IS NOT NULL),0) leased,
   coalesce(sum(next_at>?),0) deferred,
   coalesce(sum(recovered IS NOT NULL),0) recovered
   FROM execution_inputs WHERE settled_at IS NULL`,now);
 const uncertain=first(sql,"SELECT count(*) n FROM execution_actions WHERE state='uncertain' AND closed_at IS NULL").n;
 return {...count,uncertain};
}

export function settleInput(sql,sequence,id,op,afterMs,now){
 if(!validInputId(id)||!["resolve","defer"].includes(op)||
    (afterMs!==undefined&&(op!=="defer"||!Number.isSafeInteger(afterMs)||afterMs<0||
      !Number.isSafeInteger(now+afterMs)||!Number.isFinite(new Date(now+afterMs).getTime()))))return {error:"event_arguments"};
 const row=first(sql,`SELECT id FROM execution_inputs WHERE id=? AND lease=? AND visible>0 AND settled_at IS NULL`,id,sequence);
 if(!row)return {error:"event_not_current"};
 if(op==="resolve"){
   sql.exec(`UPDATE execution_inputs SET settled_at=?,outcome='resolved',lease=NULL,payload=NULL WHERE id=?`,now,id);
 }else{
   sql.exec(`UPDATE execution_inputs SET next_at=?,outcome='deferred',visible=-1 WHERE id=?`,now+(afterMs??0),id);
 }
 return {id,status:op==="resolve"?"resolved":"deferred"};
}

export function readInput(sql,sequence,id,offset=0,now=Date.now()){
 if(!validInputId(id))return {error:"event_arguments"};
 if(!validOffset(offset))return {error:"event_offset"};
 const row=first(sql,`SELECT * FROM execution_inputs
   WHERE id=? AND lease=? AND visible>0 AND settled_at IS NULL AND next_at<=?`,id,sequence,now);
 if(!row)return {error:"event_not_current"};
 const event=hydrate(sql,row);
 if(!event)return {error:"event_missing"};
 const ordinary=row.source==="telegram"?telegramText(event):undefined;
 const format=typeof ordinary==="string"?"text":"json";
 const raw=row.source==="telegram"?event.update??event:event;
 const input=pageText(format==="text"?ordinary:JSON.stringify(raw),offset);
 return input?{id,format,...input}:{error:"event_offset"};
}

export function finishLifecycle(sql,sequence,code,result,now){
 const quiet=code==="no_action"||code==="acted";
 if(result?.lifecycle===true&&quiet){
   for(const id of Array.isArray(result.quietInputIds)?result.quietInputIds.slice(0,page):[]){
     if(typeof id!=="string")continue;
     const resolved=sql.exec(`UPDATE execution_inputs SET settled_at=?,outcome='quiet',lease=NULL,payload=NULL
       WHERE id=? AND lease=? AND visible=2`,now,id,sequence).rowsWritten;
     if(resolved&&id.startsWith("telegram:"))sql.exec(`UPDATE wake_replies SET status='closed'
       WHERE update_id=? AND sequence=? AND status='open'`,Number(id.slice(9)),sequence);
   }
 }
 sql.exec(`UPDATE execution_inputs SET lease=NULL,visible=0,outcome=CASE WHEN visible=-1 THEN 'deferred' ELSE ? END
   WHERE lease=? AND settled_at IS NULL`,code,sequence);
 sql.exec("UPDATE execution_actions SET state='uncertain',updated_at=? WHERE wake=? AND state='dispatching'",now,sequence);
 const staged=sqlRows(sql,"SELECT id,action,intent FROM execution_actions WHERE wake=? AND state='staged' ORDER BY ordinal DESC",sequence);
 const applied=staged.find(row=>result?.pause?row.action==="pause":result?.listen?row.action==="listen":
   row.action==="sleep"&&Number.isFinite(result?.afterMs)&&JSON.parse(row.intent??"{}").minutes*60000===result.afterMs)?.id;
 for(const {id} of staged)sql.exec("UPDATE execution_actions SET state=?,updated_at=? WHERE id=?",
   id===applied?"confirmed":"superseded",now,id);
 sql.exec(`DELETE FROM execution_intents WHERE id IN (SELECT id FROM execution_actions WHERE wake=? AND state<>'planned')`,sequence);
}

export function recoveryDelay(sql,sequence,code,result){
 if(result?.pause||result?.listen||Number.isFinite(result?.afterMs)||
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

export async function sealIntents(key,sequence,iteration,actions){
 return Promise.all(actions.map(async (action,index)=>{
   if(action.action==="none")return null;
   const iv=crypto.getRandomValues(new Uint8Array(intentIv));
   const cipher=await crypto.subtle.encrypt(intentParameters(actionId(sequence,iteration,index),iv),
     key,encoder.encode(JSON.stringify(action)));
   const blob=new Uint8Array(intentIv+cipher.byteLength);
   blob.set(iv);
   blob.set(new Uint8Array(cipher),intentIv);
   return blob;
 }));
}

function saveSealedIntent(sql,id,blob){
 for(let offset=0;offset<blob.byteLength;offset+=intentPart){
   sql.exec("INSERT INTO execution_intents VALUES(?,?,?)",id,offset,blob.slice(offset,offset+intentPart));
 }
}

export function readSealedIntent(sql,sequence,id){
 if(!validId(id))return null;
 const rows=sqlRows(sql,`SELECT part,sealed FROM execution_intents JOIN execution_actions USING(id)
   WHERE id=? AND wake<=? AND closed_at IS NULL AND state IN ('planned','staged') ORDER BY part`,id,sequence);
 if(!rows.length)return null;
 const blob=new Uint8Array(rows.reduce((size,row)=>size+row.sealed.byteLength,0));
 for(const {part,sealed} of rows)blob.set(new Uint8Array(sealed),part);
 return blob;
}

export async function openIntent(key,id,blob,offset=0){
 if(!validId(id)||!validOffset(offset))return {error:"work_offset"};
 const clear=await crypto.subtle.decrypt(intentParameters(id,blob.subarray(0,intentIv)),key,blob.subarray(intentIv));
 const page=pageText(decoder.decode(clear),offset);
 return page?{json:page.text,offset:page.offset,nextOffset:page.nextOffset}:{error:"work_offset"};
}

export function persistDecision(sql,env,sequence,iteration,route,actions,visibleIds,now,quietIds=visibleIds,sealed){
 if(!Number.isSafeInteger(iteration)||iteration<1||!Array.isArray(actions)||!Array.isArray(visibleIds)||!Array.isArray(quietIds))return false;
 if(sealed!==undefined&&(!Array.isArray(sealed)||sealed.length!==actions.length||
   actions.some((action,index)=>action?.action!=="none"&&!(sealed[index] instanceof Uint8Array))))return false;
 const inserted=sql.exec("INSERT OR IGNORE INTO execution_decisions VALUES(?,?,?,?,?)",
   sequence,iteration,routeName(route),actions.length,now).rowsWritten;
 if(!inserted)return false;
 const fullyShown=new Set(quietIds.slice(0,page));
 for(const id of visibleIds.slice(0,page)){
   if(typeof id==="string")sql.exec("UPDATE execution_inputs SET visible=? WHERE id=? AND lease=? AND visible>=0",
     fullyShown.has(id)?2:1,id,sequence);
 }
 for(const [index,action] of actions.entries()){
   if(!action||action.action==="none")continue;
   const id=actionId(sequence,iteration,index);
   const intent=Object.fromEntries(["action","op","method","event_id","id","text","title","minutes","afterMs",
     "query","path","provider","name","revision"]
     .filter(k=>typeof action[k]==="string"||typeof action[k]==="number")
     .map(k=>[k,typeof action[k]==="string"?action[k].slice(0,800):action[k]]));
   sql.exec(`INSERT INTO execution_actions(id,wake,iteration,position,action,intent,state,updated_at)
     VALUES(?,?,?,?,?,?,?,?)`,id,sequence,iteration,index,action.action,
     bounded(intent,env),"planned",now);
   if(sealed)saveSealedIntent(sql,id,sealed[index]);
 }
 return true;
}

export function startAction(sql,sequence,id,now){
 if(!validId(id))return false;
 const started=sql.exec(`UPDATE execution_actions SET state='dispatching',updated_at=?
   WHERE wake=? AND id=? AND state='planned'`,now,sequence,id).rowsWritten;
 if(!started)return false;
 sql.exec(`DELETE FROM execution_intents WHERE id=? AND EXISTS(SELECT 1 FROM execution_actions
   WHERE id=? AND action NOT IN ('pause','listen','sleep'))`,id,id);
 return true;
}

export function completeAction(sql,env,sequence,id,receipt,now){
 if(!validId(id)||!states.includes(receipt?.state))return false;
 const {eventId,error,delivered,result}=receipt;
 const protocolStatus=result?.status??result?.value?.status;
 const state=receipt.state==="confirmed"&&clockActions.includes(receipt.action)?"staged":
   receipt.state==="failed"&&(protocolStatus>=500||error==="broker_http")?"uncertain":receipt.state;
 const projection={state,eventId,error,delivered,
   result:result&&{ok:result.ok,status:result.status??result.value?.status,sent:result.sent,id:result.id,revision:result.revision,
     receipts:Array.isArray(result.receipts)?result.receipts.slice(0,8).map(r=>({messageId:r.messageId,status:r.status})):undefined}};
 return !!sql.exec(`UPDATE execution_actions SET state=?,receipt=?,updated_at=?
   WHERE wake=? AND id=? AND state='dispatching'`,state,bounded(projection,env),now,sequence,id).rowsWritten;
}

function actionView(row){
 return {id:row.id,wake:row.wake,iteration:row.iteration,index:row.position,action:row.action,state:row.state,
   at:row.updated_at,intent:JSON.parse(row.intent??"null"),receipt:JSON.parse(row.receipt??"null")};
}

export function lastWork(sql,sequence){
 const unfinished=sqlRows(sql,`SELECT * FROM execution_actions WHERE wake<? AND closed_at IS NULL
   AND state IN ('planned','uncertain','partial') ORDER BY ordinal DESC LIMIT ?`,sequence,page/2+1);
 const receipts=sqlRows(sql,`SELECT * FROM execution_actions WHERE wake<? AND closed_at IS NULL
   AND state IN ('confirmed','failed','rejected','superseded') ORDER BY ordinal DESC LIMIT ?`,sequence,page/2+1);
 const decisions=sqlRows(sql,`SELECT wake,iteration,route,actions,at FROM execution_decisions
   WHERE wake<? ORDER BY wake DESC,iteration DESC LIMIT 4`,sequence).reverse();
 const selected=[...unfinished.slice(0,page/2),...receipts.slice(0,page/2)].sort((a,b)=>a.ordinal-b.ordinal);
 return {decisions,receipts:selected.map(actionView),more:unfinished.length>page/2||receipts.length>page/2};
}

export function inspectWork(sql,sequence,d,now){
 if(d?.op==="list"){
   const before=d.before;
   if(before!==undefined&&(!Number.isSafeInteger(before)||before<1))return {error:"work_arguments"};
   const rows=sqlRows(sql,`SELECT * FROM execution_actions WHERE wake<=? AND ordinal<? AND closed_at IS NULL
     ORDER BY ordinal DESC LIMIT ?`,sequence,before??Number.MAX_SAFE_INTEGER,page+1);
   return {items:rows.slice(0,page).map(actionView),before:rows.length>page?rows[page-1].ordinal:null};
 }
 if(!validId(d?.id))return {error:"work_arguments"};
 const row=first(sql,"SELECT * FROM execution_actions WHERE id=? AND wake<=?",d.id,sequence);
 if(!row)return {error:"work_missing"};
 if(d.op==="read")return {item:actionView(row)};
 if(d.op!=="close"||row.state==="dispatching"||row.wake===sequence&&row.state==="planned")return {error:"work_close"};
 sql.exec("UPDATE execution_actions SET closed_at=? WHERE id=?",now,d.id);
 sql.exec("DELETE FROM execution_intents WHERE id=?",d.id);
 return {id:d.id,status:"closed"};
}

export function retireLifecycle(sql,now){
 sql.exec(`DELETE FROM execution_decisions WHERE (wake,iteration) IN
   (SELECT wake,iteration FROM execution_decisions WHERE at<? ORDER BY at LIMIT 50)`,now-14*day);
 sql.exec(`DELETE FROM execution_actions WHERE ordinal IN (SELECT ordinal FROM execution_actions
   WHERE (closed_at IS NOT NULL OR state IN ('confirmed','failed','rejected','superseded')) AND updated_at<? ORDER BY updated_at LIMIT 100)`,now-14*day);
 sql.exec(`DELETE FROM execution_inputs WHERE ordinal IN (SELECT ordinal FROM execution_inputs
   WHERE settled_at<? ORDER BY settled_at LIMIT 100)`,now-30*day);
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
