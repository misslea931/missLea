import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {setupLifecycle,switchExecutionScope,claimInputs,classifyPriorInputs,persistDecision,startAction,completeAction,settleInput,finishLifecycle,recoveryDelay,
 recoverInterrupted,recoverSegment,lastWork,inspectWork,recoverAuditedInputs,lifecycleCounts,retireLifecycle,archiveHeldInputs,
 handoffLifetime,sealWorkingNote,readWorkingNote,workingNotePage,sealCheckpoint,persistCheckpoint,resumeExecution,claimDelivery,
 sealIntents,readSealedIntent,openIntent,readInput,sealResult,readSealedResult,openResult,pageWork} from "../src/lifecycle.mjs";
import {currentEvents,buildContext} from "../src/context-builder.mjs";
import {setupExperience} from "../src/experience.mjs";

const now=Date.parse("2026-12-16T10:00:00Z");
function fixture(){
 const db=new DatabaseSync(":memory:");
 const sql={exec(query,...args){
   const statement=db.prepare(query);
   if(statement.columns().length)return {one:()=>statement.get(...args),toArray:()=>statement.all(...args),[Symbol.iterator]:()=>statement.iterate(...args)};
   return {rowsWritten:Number(statement.run(...args).changes)};
 }};
 for(const statement of [
   "CREATE TABLE dialog(seq INTEGER PRIMARY KEY,update_id INTEGER,role TEXT,text TEXT,at INTEGER,waiting INTEGER)",
   "CREATE TABLE updates(update_id INTEGER PRIMARY KEY,payload TEXT)",
   "CREATE TABLE event_inbox(id TEXT PRIMARY KEY,body TEXT)",
   "CREATE TABLE wake_replies(update_id INTEGER PRIMARY KEY,sequence INTEGER,chat_id INTEGER,status TEXT)",
   "CREATE TABLE wake_log(sequence INTEGER PRIMARY KEY,receipt TEXT)"
 ])sql.exec(statement);
 setupExperience(sql);
 setupLifecycle(sql);
 const incoming=(id,waiting=1)=>{
   sql.exec("INSERT INTO dialog VALUES(?,?,'owner',?,?,?)",id,id,"A private input "+id,now,waiting);
   sql.exec("INSERT INTO experience_dialog VALUES(?,?,?)",id,"experience-"+id,now+30*handoffLifetime);
   sql.exec("INSERT INTO updates VALUES(?,?)",id,JSON.stringify({update_id:id,message:{chat:{id:42}},_dialogTextField:"text"}));
 };
 return {sql,incoming};
}

test("large sealed checkpoints follow their scope and release obsolete parts",async()=>{
 const {sql}=fixture();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const save=async note=>assert.equal(persistCheckpoint(sql,1,await sealCheckpoint(key,1,JSON.stringify({note})),now),true);
 const read=async()=> (await resumeExecution(sql,key,1)).note;
 const a="a".repeat(610000),b="b".repeat(277000);
 await save(a);
 switchExecutionScope(sql,1,"a","b");
 assert.equal(await read(),undefined);
 await save(b);
 switchExecutionScope(sql,1,"b","a");
 assert.ok(await read()===a);
 await save("small");
 assert.equal(await read(),"small");
 switchExecutionScope(sql,1,"a","b");
 assert.ok(await read()===b);
 finishLifecycle(sql,1,"completed",{},now);
 assert.equal(sql.exec("SELECT count(*) n FROM execution_checkpoint_parts").one().n,0);
});

test("retains unsettled messages through rejected plans and exposes them once as ongoing inputs",()=>{
 const {sql,incoming}=fixture();
 incoming(9);incoming(10);
 const first=claimInputs(sql,1,now);
 assert.deepEqual(first.messages.map(e=>e.delivery.state),["new","new"]);
 assert.equal(recoveryDelay(sql,1,"decision_error",{}),30000);
 assert.equal(recoveryDelay(sql,1,"decision_error",{listen:true}),null);
 finishLifecycle(sql,1,"decision_error",{},now+1);
 const retried=claimInputs(sql,2,now+30000);
 assert.deepEqual(retried.messages.map(e=>e.inputId),["telegram:9","telegram:10"]);
 assert.deepEqual(retried.messages.map(e=>e.delivery.state),["pending","pending"]);
 assert.equal(retried.messages[0].text,first.messages[0].text);
 assert.equal(retried.messages[0].experienceId,first.messages[0].experienceId);
 const context=buildContext({job:{sequence:2,now},iteration:1,events:currentEvents(retried.messages),
   decisions:[],receipts:[],history:[],memories:[],system:"test",candidate:{provider:"cloudflare"},
   serializeRequest:encoded=>({content:encoded})});
 const {currentInput:situation}=JSON.parse(context.encoded);
 assert.equal(situation.newEvents.length,0);
 assert.equal(situation.pendingEvents.length,2);
 assert.deepEqual(context.visibleInputIds,["telegram:9","telegram:10"]);
 assert.equal(context.inputBytes,new TextEncoder().encode(JSON.stringify({content:context.encoded})).byteLength);
 assert.equal(settleInput(sql,2,"telegram:10","resolve",undefined,now+31000).error,"event_not_current");
 assert.equal(persistDecision(sql,{},2,1,"cloudflare",[],["telegram:9"],now+31000),true);
 assert.equal(recoveryDelay(sql,2,"decision_error",{}),60000);
 finishLifecycle(sql,2,"no_action",{lifecycle:true,quietInputIds:["telegram:9","telegram:10"]},now+32000);
 assert.equal(lifecycleCounts(sql).pending,1);
 assert.equal(sql.exec("SELECT status FROM wake_replies WHERE update_id=9").toArray()[0].status,"closed");
 const later=claimInputs(sql,3,now+60000);
 assert.deepEqual(later.messages.map(e=>e.inputId),["telegram:10"]);
 assert.equal(recoveryDelay(sql,3,"decision_error",{}),null);
});

test("carries answered inputs independently of reply eligibility and respects a deliberate defer",()=>{
 const {sql,incoming}=fixture();
 incoming(11);incoming(12);incoming(13);
 claimInputs(sql,1,now);
 const actions=[{action:"reply",text:"A deliberate reply",event_id:11},{action:"send",text:"A later send"},
   {action:"remember",text:"A planned thought"}];
 assert.equal(persistDecision(sql,{},1,1,"gemini",actions,["telegram:11","telegram:12","telegram:13"],now),true);
 assert.equal(persistDecision(sql,{},1,1,"gemini",actions,[],now),false);
 assert.equal(startAction(sql,1,"1:1:0",now),true);
 assert.equal(startAction(sql,1,"1:1:0",now),false);
 sql.exec("UPDATE wake_replies SET status='confirmed' WHERE update_id=11");
 assert.equal(completeAction(sql,{},1,"1:1:0",{state:"confirmed",eventId:11,result:{sent:1,receipts:[{messageId:7,status:"confirmed"}]}},now),true);
 assert.equal(startAction(sql,1,"1:1:1",now),true);
 assert.deepEqual(settleInput(sql,1,"telegram:13","defer",120000,now),{id:"telegram:13",status:"deferred",nextAt:now+120000});
 sql.exec("UPDATE wake_replies SET status='dispatching' WHERE update_id=12");
 recoverInterrupted(sql,now+60000);
 const active=claimInputs(sql,2,now+60000).messages;
 assert.deepEqual(active.map(e=>[e.inputId,e.replyStatus]),[["telegram:11","confirmed"],["telegram:12","uncertain"]]);
 persistDecision(sql,{},2,1,"gemini",[],active.map(e=>e.inputId),now+60000);
 assert.equal(readInput(sql,2,"telegram:11").text,"A private input 11");
 for(const {inputId} of active)assert.equal(settleInput(sql,2,inputId,"resolve",undefined,now+60000).status,"resolved");
 assert.deepEqual(settleInput(sql,2,"telegram:11","resolve",undefined,now+60000),
   {id:"telegram:11",status:"resolved",already:true,priorOutcome:"resolved"});
 const next=claimInputs(sql,3,now+120000).messages;
 assert.deepEqual(next.map(e=>e.inputId),["telegram:13"]);
 assert.equal(next[0].delivery.reason,"deferred");
 assert.deepEqual(lastWork(sql,3).receipts,[]);
 const carry={receipts:inspectWork(sql,3,{op:"list"},now+120000).items.reverse()};
 assert.deepEqual(carry.receipts.map(e=>e.state),["confirmed","uncertain","superseded"]);
 assert.equal(carry.receipts[0].receipt.result.receipts[0].messageId,7);
 assert.equal(carry.receipts[2].intent.text,"A planned thought");
 assert.equal(startAction(sql,3,"1:1:2",now),false);
 assert.equal(inspectWork(sql,3,{op:"close",id:"1:1:2"},now).status,"closed");
 assert.equal(inspectWork(sql,3,{op:"list"},now+120000).items.length,2);
});

test("a quiet owner decision is held and can be explicitly resumed or cancelled",()=>{
 const {sql,incoming}=fixture();
 incoming(41);
 claimInputs(sql,1,now);
 persistDecision(sql,{},1,1,"groq",[],["telegram:41"],now);
 finishLifecycle(sql,1,"no_action",{lifecycle:true,holdOpen:true,quietInputIds:["telegram:41"]},now+1);
 assert.equal(lifecycleCounts(sql,now+1).pending,1);
 assert.equal(sql.exec("SELECT outcome FROM execution_inputs WHERE id='telegram:41'").toArray()[0].outcome,"held");
 assert.deepEqual(claimInputs(sql,2,now+2).messages,[]);
 assert.equal(settleInput(sql,2,"telegram:41","resume",undefined,now+3,true).status,"resumed");
 assert.equal(claimInputs(sql,3,now+4).messages[0].inputId,"telegram:41");
 persistDecision(sql,{},3,1,"groq",[],["telegram:41"],now+5);
 assert.equal(settleInput(sql,3,"telegram:41","cancel",undefined,now+6).status,"cancelled");
 assert.equal(lifecycleCounts(sql).pending,0);
 assert.equal(sql.exec("SELECT text FROM dialog WHERE update_id=41").toArray()[0].text,"A private input 41");
});

test("wake 92 terminal partial failure and legacy acted outcomes retain intent without restarting old replies",()=>{
 const {sql,incoming}=fixture();
 for(const id of [51,52,53,54])incoming(id);
 claimInputs(sql,91,now);
 persistDecision(sql,{},91,1,"groq",[{action:"reply",text:"A prior answer",event_id:51}],["telegram:51"],now);
 sql.exec("UPDATE wake_replies SET status='confirmed' WHERE update_id=51");
 // Prior versions stamped terminal outcomes across unrelated leases.
 sql.exec(`UPDATE execution_inputs SET outcome=CASE WHEN id='telegram:51' THEN 'acted' ELSE 'partial_failure' END,
   lease=NULL,visible=0 WHERE id IN ('telegram:51','telegram:52')`);
 sql.exec("UPDATE execution_inputs SET lease=NULL,visible=0 WHERE id IN ('telegram:53','telegram:54')");
 assert.equal(classifyPriorInputs(sql),2);
 assert.equal(classifyPriorInputs(sql),0);
 assert.deepEqual(sql.exec("SELECT outcome FROM execution_inputs WHERE id IN ('telegram:51','telegram:52') ORDER BY id").toArray().map(row=>row.outcome),
   ["held_review_acted","held_review_partial_failure_unverified"]);
 const next=claimInputs(sql,92,now+1);
 assert.deepEqual(next.messages.map(e=>e.inputId),["telegram:53","telegram:54"]);
 persistDecision(sql,{},92,1,"groq",[],["telegram:53"],now+2);
 finishLifecycle(sql,92,"partial_failure",{lifecycle:true,holdOpen:true},now+3,["telegram:53"]);
 assert.equal(sql.exec("SELECT outcome FROM execution_inputs WHERE id='telegram:53'").toArray()[0].outcome,"held_partial_failure");
 assert.deepEqual(claimInputs(sql,93,now+4).messages.map(e=>e.inputId),["telegram:54"]);
 assert.equal(settleInput(sql,93,"telegram:52","resume",undefined,now+5,true).status,"resumed");
 assert.equal(settleInput(sql,93,"telegram:51","cancel",undefined,now+6,true).status,"cancelled");
 assert.equal(readInput(sql,93,"telegram:51",0,now+7,true).text,"A private input 51");
 assert.equal(readInput(sql,93,"telegram:51",0,now+7,false).error,"event_not_current");
 assert.equal(claimInputs(sql,94,now+8).messages[0].inputId,"telegram:52");
});

test("finishing one scope preserves the outcome and independent delay of presented work in other scopes",()=>{
 const {sql,incoming}=fixture();
 incoming(61);incoming(62);
 sql.exec("INSERT INTO event_inbox VALUES(?,?)","mail:fixture",JSON.stringify({id:"mail:fixture",source:"external",kind:"gmail"}));
 const claimed=claimInputs(sql,1,now);
 assert.equal(claimed.messages.length,3);
 // The other two scopes have been presented, and wait on their own provider.
 persistDecision(sql,{},1,1,"groq",[],["telegram:62"],now);
 persistDecision(sql,{},1,2,"cloudflare",[],["external:mail:fixture"],now);
 persistDecision(sql,{},1,3,"groq",[],["telegram:61"],now);
 finishLifecycle(sql,1,"partial_failure",{lifecycle:true,holdOpen:true},now,["telegram:61"],
   [{id:"telegram:62",nextAt:now+50},{id:"external:mail:fixture",nextAt:now+100}]);
 assert.equal(sql.exec("SELECT outcome FROM execution_inputs WHERE id='telegram:61'").toArray()[0].outcome,"held_partial_failure");
 assert.deepEqual(sql.exec("SELECT outcome FROM execution_inputs WHERE id IN ('telegram:62','external:mail:fixture') ORDER BY id").toArray().map(row=>row.outcome),[null,null]);
 assert.deepEqual(claimInputs(sql,2,now+1).messages,[]);
 assert.deepEqual(claimInputs(sql,3,now+50).messages.map(e=>e.inputId),["telegram:62"]);
 assert.deepEqual(claimInputs(sql,4,now+100).messages.map(e=>e.inputId),["external:mail:fixture"]);
});

test("legacy recovery is scoped, idempotent and preserves the original received time",()=>{
 const {sql,incoming}=fixture();
 incoming(34967499,0);
 incoming(34967500,0);
 sql.exec("INSERT INTO wake_replies VALUES(34967499,55,42,'open'),(34967500,55,42,'confirmed')");
 sql.exec("INSERT INTO wake_log VALUES(55,?)",JSON.stringify({code:"unrecognized",sent:0}));
 assert.deepEqual(recoverAuditedInputs(sql,55,[34967499,34967500],now),{error:"recovery_claim"});
 assert.equal(lifecycleCounts(sql).pending,0);
 assert.deepEqual(recoverAuditedInputs(sql,55,[34967499],now),{ok:true,recovered:1});
 const row=claimInputs(sql,60,now+86400000).messages[0];
 assert.equal(row.delivery.state,"recovered");
 assert.equal(row.observedAt,now);
 assert.equal(row.update.message.text,"A private input 34967499");
 assert.deepEqual(recoverAuditedInputs(sql,55,[34967499],now),{ok:true,recovered:0});
});

test("keeps exact undispatched actions private and reads the full plan in pages",async()=>{
 const now=Date.now();
 const {sql}=fixture();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const patch={action:"patch",find:"An original line",replacement:""};
 patch.replacement="x".repeat(1199-(JSON.stringify(patch).length-2))+"🪶"+"\nA planned replacement".repeat(95);
 const journal={action:"journal",op:"create",id:"draft",title:"Private planned title",text:"A private draft".repeat(500)};
 const payload={action:"worker",op:"deploy",source:"A deliberately large source.\n".repeat(10000)};
 const actions=[patch,journal,payload];
 const sealed=await sealIntents(key,1,1,actions);
 assert.equal(persistDecision(sql,{},1,1,"gemini",actions,[],now,[],sealed),true);
 assert.equal(sql.exec("SELECT count(*) parts FROM execution_intents WHERE id='1:1:2'").toArray()[0].parts,2);
 assert.equal(readSealedIntent(sql,0,"1:1:0"),null);
 const blob=readSealedIntent(sql,2,"1:1:0");
 assert.equal(new TextDecoder().decode(blob).includes(patch.find),false);
 await assert.rejects(openIntent(key,"1:1:1",blob));
 await assert.deepEqual(await openIntent(key,"1:1:0",blob,1200),{error:"work_offset"});
 let exact="",offset=0;
 do{
   const page=await openIntent(key,"1:1:0",blob,offset);
   if(offset===0)assert.equal(page.nextOffset,1199);
   exact+=page.json;
   offset=page.nextOffset;
 }while(offset!==null);
 assert.deepEqual(JSON.parse(exact),patch);
 assert.equal(JSON.stringify(lastWork(sql,2)).includes(patch.find),false);
 assert.equal(JSON.stringify(inspectWork(sql,2,{op:"list"},now)).includes(journal.title),false);
 assert.equal(startAction(sql,2,"1:1:0",now),false);
 assert.equal(startAction(sql,1,"1:1:0",now),true);
 assert.equal(sql.exec("SELECT count(*) parts FROM execution_intents WHERE id='1:1:0'").toArray()[0].parts,1);
 assert.equal(inspectWork(sql,2,{op:"close",id:"1:1:1"},now).status,"closed");
 assert.equal(sql.exec("SELECT count(*) parts FROM execution_intents WHERE id='1:1:1'").toArray()[0].parts,0);
});

test("retains encrypted original results after segment and wake completion for paged work reads",async()=>{
 const {sql}=fixture();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const action={action:"github",path:"/contents"};
 const stamp=Date.now();
 const original={value:{data:[{name:"docs",content:"  🪶 \r\nexact ".repeat(1200)}],status:200}};
 persistDecision(sql,{},1,1,"gemini",[action],[],stamp,[],await sealIntents(key,1,1,[action]));
 assert.equal(startAction(sql,1,"1:1:0",stamp),true);
 assert.equal(completeAction(sql,{},1,"1:1:0",{state:"confirmed",result:{status:200}},stamp,
   await sealResult(key,"1:1:0",JSON.stringify({value:original}))),true);
 finishLifecycle(sql,1,"acted",{},stamp);
 const blob=readSealedResult(sql,2,"1:1:0");
 assert.ok(blob);
 assert.equal(readSealedResult(sql,0,"1:1:0"),null);
 const data=await openResult(key,"1:1:0",blob);
 let offset=0,recovered="";
 do{
   const page=pageWork(data,offset);
   recovered+=page.json;
   offset=page.nextOffset;
 }while(offset!==null);
 assert.deepEqual(JSON.parse(recovered).value,original);
 assert.equal(inspectWork(sql,2,{op:"close",id:"1:1:0"},stamp).status,"closed");
 assert.equal(readSealedResult(sql,2,"1:1:0"),null);
});

test("wake controls stay staged until the finish transaction selects the final clock outcome",()=>{
 const {sql}=fixture();
 const actions=[{action:"sleep",minutes:1}];
 persistDecision(sql,{},2,1,"gemini",actions,[],now);
 startAction(sql,2,"2:1:0",now);
 completeAction(sql,{},2,"2:1:0",{action:"sleep",state:"staged"},now);
 assert.equal(inspectWork(sql,2,{op:"read",id:"2:1:0"},now).item.state,"staged");
 finishLifecycle(sql,2,"self_scheduled",{afterMs:60000},now);
 assert.equal(inspectWork(sql,2,{op:"read",id:"2:1:0"},now).item.state,"confirmed");
 persistDecision(sql,{},3,1,"gemini",[{action:"pause"}],[],now);
 startAction(sql,3,"3:1:0",now);
 completeAction(sql,{},3,"3:1:0",{action:"pause",state:"staged"},now);
 recoverInterrupted(sql,now+1);
 assert.equal(inspectWork(sql,4,{op:"read",id:"3:1:0"},now+1).item.state,"superseded");
});

test("interrupted clock controls retain exact intent and committed controls remain readable",async()=>{
 const {sql}=fixture();
 const now=Date.now();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const sleep={action:"sleep",minutes:1.75};
 const sealed=await sealIntents(key,1,1,[sleep]);
 assert.equal(persistDecision(sql,{},1,1,"gemini",[sleep],[],now,[],sealed),true);
 assert.equal(startAction(sql,1,"1:1:0",now),true);
 assert.equal(completeAction(sql,{},1,"1:1:0",{action:"sleep",state:"staged"},now),true);
 recoverInterrupted(sql,now+1);
 assert.equal(inspectWork(sql,2,{op:"read",id:"1:1:0"},now).item.state,"superseded");
 assert.equal(startAction(sql,2,"1:1:0",now),false);
 const exact=await openIntent(key,"1:1:0",readSealedIntent(sql,2,"1:1:0"));
 assert.deepEqual(JSON.parse(exact.json),sleep);
 const resubmitted=await sealIntents(key,2,1,[sleep]);
 assert.equal(persistDecision(sql,{},2,1,"gemini",[sleep],[],now,[],resubmitted),true);
 assert.equal(startAction(sql,2,"2:1:0",now),true);
 assert.equal(completeAction(sql,{},2,"2:1:0",{action:"sleep",state:"staged"},now),true);
 assert.ok(readSealedIntent(sql,2,"2:1:0"));
 finishLifecycle(sql,2,"self_scheduled",{afterMs:105000},now);
 assert.equal(inspectWork(sql,3,{op:"read",id:"2:1:0"},now).item.state,"confirmed");
 assert.deepEqual(JSON.parse((await openIntent(key,"2:1:0",readSealedIntent(sql,3,"2:1:0"))).json),sleep);
});

test("an incomplete event can be explicitly deferred but is never silently acknowledged",()=>{
 const {sql,incoming}=fixture();
 incoming(71);
 sql.exec("UPDATE updates SET payload=? WHERE update_id=71",JSON.stringify({
   update_id:71,message:{chat:{id:42},text:"Words ".repeat(7000)}}));
 const job={sequence:3,now,...claimInputs(sql,3,now)};
 const context=buildContext({job,iteration:1,events:currentEvents(job.messages),decisions:[],receipts:[],
   history:[],memories:[],system:"test",candidate:{provider:"cloudflare"}});
 assert.deepEqual(context.visibleInputIds,["telegram:71"]);
 assert.deepEqual(context.quietEligibleInputIds,[]);
 assert.equal(persistDecision(sql,{},3,1,"cloudflare",[],context.visibleInputIds,now,context.quietEligibleInputIds),true);
 assert.deepEqual(settleInput(sql,3,"telegram:71","defer",60000,now),{id:"telegram:71",status:"deferred",nextAt:now+60000});
 finishLifecycle(sql,3,"no_action",{lifecycle:true,quietInputIds:context.visibleInputIds},now);
 assert.deepEqual(claimInputs(sql,4,now+1).messages,[]);
 assert.equal(claimInputs(sql,5,now+60000).messages[0].inputId,"telegram:71");
});

test("reads long current input privately in stable pages after exposure to the model",()=>{
 const {sql,incoming}=fixture();
 incoming(72);
 incoming(73);
 const longText="a".repeat(1199)+"🪶"+"Later paragraphs ".repeat(150);
 sql.exec("UPDATE dialog SET text=? WHERE update_id=72",longText);
 sql.exec("UPDATE updates SET payload=? WHERE update_id=72",JSON.stringify({update_id:72,message:{chat:{id:42}},
   _dialogTextField:"text",_dialogTextPrefix:"/demo "}));
 const file={update_id:73,message:{chat:{id:42},photo:[{file_id:"example"}]}};
 sql.exec("UPDATE updates SET payload=? WHERE update_id=73",JSON.stringify(file));
 const external={source:"external",id:"large",at:now,kind:"test",data:{text:"Long payload. ".repeat(300)}};
 sql.exec("INSERT INTO event_inbox VALUES(?,?)",external.id,JSON.stringify(external));
 const {messages}=claimInputs(sql,3,now);
 assert.deepEqual(readInput(sql,3,"telegram:72",0,now),{error:"event_not_current"});
 assert.equal(persistDecision(sql,{},3,1,"gemini",[],messages.map(message=>message.inputId),now,[]),true);
 assert.deepEqual(readInput(sql,4,"telegram:72",0,now),{error:"event_not_current"});
 assert.deepEqual(readInput(sql,3,"telegram:72",1206,now),{error:"event_offset"});
 const readAll=(id,format)=>{
   let text="",offset=0;
   do{
     const page=readInput(sql,3,id,offset,now);
     assert.equal(page.id,id);
     assert.equal(page.format,format);
     assert.equal(page.offset,offset);
     if(id==="telegram:72"&&offset===0)assert.equal(page.nextOffset,1200);
     text+=page.text;
     offset=page.nextOffset;
   }while(offset!==null);
   return text;
 };
 assert.equal(readAll("telegram:72","text"),"/demo "+longText);
 assert.deepEqual(JSON.parse(readAll("telegram:73","json")),file);
 assert.deepEqual(JSON.parse(readAll("external:large","json")),external);
 assert.equal(settleInput(sql,3,"telegram:72","defer",60000,now).status,"deferred");
 assert.deepEqual(readInput(sql,3,"telegram:72",0,now),{error:"event_not_current"});
});

test("final clock identity disambiguates equivalent top-level delays and receipt state",()=>{
 const {sql}=fixture();
 for(const wake of [1,2]){
   const id=wake+":1:0";
   persistDecision(sql,{},wake,1,"cloudflare",[{action:"sleep",minutes:1}],[],now);
   startAction(sql,wake,id,now);
   completeAction(sql,{},wake,id,{action:"sleep",state:"confirmed"},now);
   assert.equal(inspectWork(sql,wake,{op:"read",id},now).item.receipt.state,"staged");
   finishLifecycle(sql,wake,"self_scheduled",{afterMs:60000,scheduleActionId:wake===1?null:id},now);
   const item=inspectWork(sql,wake,{op:"read",id},now).item;
   assert.equal(item.state,wake===1?"superseded":"confirmed");
   assert.equal(item.receipt.state,item.state);
 }
});

test("idempotent resolution preserves cancellation and cannot rewrite the original work outcome",()=>{
 const {sql,incoming}=fixture();
 incoming(33);claimInputs(sql,1,now);
 persistDecision(sql,{},1,1,"groq",[],["telegram:33"],now);
 assert.equal(settleInput(sql,1,"telegram:33","cancel",undefined,now).status,"cancelled");
 assert.deepEqual(settleInput(sql,1,"telegram:33","resolve",undefined,now),
   {id:"telegram:33",already:true,status:"cancelled",priorOutcome:"cancelled"});
});

test("holds expire on the claim clock, independently of delivery, reading and maintenance",()=>{
 const {sql,incoming}=fixture(),day=handoffLifetime;
 for(const id of [1,2,3,4,5])incoming(id);
 const ids=claimInputs(sql,7,now).messages.map(e=>e.inputId);
 persistDecision(sql,{},7,1,"subscription",[],ids.slice(0,4),now);
 sql.exec("UPDATE wake_replies SET status='uncertain' WHERE update_id=1");
 sql.exec("UPDATE wake_replies SET status='confirmed' WHERE update_id=2");
 settleInput(sql,7,ids[2],"defer",8*day,now);
 settleInput(sql,7,ids[3],"resolve",undefined,now);
 finishLifecycle(sql,7,"uncertain",{lifecycle:true,listen:true},now+1);
 assert.equal(lifecycleCounts(sql,now+day-1).held,2);
 assert.equal(readInput(sql,8,ids[0],0,now+day-1,true).text,"A private input 1");
 const expired=lifecycleCounts(sql,now+day);
 assert.deepEqual([expired.pending,expired.held,expired.deferred,expired.ready,expired.history.archivedInputs],[2,0,1,1,2]);
 assert.equal(archiveHeldInputs(sql,now+day),2);
 assert.equal(archiveHeldInputs(sql,now+day+1),0);
 assert.deepEqual(lifecycleCounts(sql,now+day+1),expired);
 assert.deepEqual(claimInputs(sql,8,now+day).messages.map(e=>e.inputId),[ids[4]]);
 assert.equal(settleInput(sql,8,ids[0],"resume",undefined,now+day).error,"event_not_current");
 for(const id of ids.slice(0,2))assert.equal(settleInput(sql,8,id,"resume",undefined,now+day,true).reopened,true);
 assert.equal(settleInput(sql,8,ids[3],"resume",undefined,now+day,true).error,"event_not_current");
 const resumed=claimInputs(sql,9,now+day+1).messages;
 assert.deepEqual(resumed.map(e=>[e.delivery.reason,e.replyStatus]),[["resumed","uncertain"],["resumed","confirmed"]]);
 assert.deepEqual(claimInputs(sql,10,now+8*day).messages.map(e=>e.inputId),[ids[2]]);
});

test("receipt history cannot become a backlog or outlive its provenance under cleanup pressure",()=>{
 const {sql}=fixture(),day=handoffLifetime;
 const actions=Array.from({length:389},()=>({action:"send",text:"Unverified"}));
 persistDecision(sql,{},1,1,"subscription",actions,[],now,[],undefined,{},undefined,"s","peer:telegram:42");
 for(const [index] of actions.entries()){
   const id="1:1:"+index;
   assert.ok(startAction(sql,1,id,now));
   assert.ok(claimDelivery(sql,1,id,"send"));
   if(index!==0)completeAction(sql,{},1,id,{state:index===388?"confirmed":index===387?"partial":"uncertain"},now);
 }
 recoverSegment(sql,1,now);
 finishLifecycle(sql,1,"uncertain",{lifecycle:true},now);
 const recovered=sql.exec("SELECT envelope FROM experience_outbox").toArray().map(r=>JSON.parse(r.envelope));
 assert.deepEqual(recovered.map(r=>[r.causal_id,r.kind,JSON.parse(r.compact).status]),[["1:1:0","action_result","uncertain"]]);
 const counts=lifecycleCounts(sql,now);
 assert.equal(counts.activeActions,0);
 assert.deepEqual(counts.history,{uncertain:387,partial:1,archivedInputs:0});
 assert.deepEqual(lastWork(sql,2,"peer:telegram:42","other",false,false,now).receipts.map(r=>r.state),["confirmed"]);
 for(const [seq,context,at] of [[2,"peer:telegram:43",now],[2,"peer:telegram:42",now+day],[3,"peer:telegram:42",now]])
   assert.deepEqual(lastWork(sql,seq,context,"other",false,false,at),{receipts:[],decisions:[],more:false});
 const read=()=>inspectWork(sql,2,{op:"read",id:"1:1:0"},now+day).item;
 assert.equal(read().state,"uncertain");
 assert.equal(startAction(sql,1,"1:1:0",now),false);
 assert.equal(claimDelivery(sql,1,"1:1:0","send"),false);
 assert.equal(completeAction(sql,{},1,"1:1:0",{state:"confirmed"},now),false);
 assert.equal(inspectWork(sql,2,{op:"close",id:"1:1:0"},now+1).status,"closed");
 assert.equal(inspectWork(sql,2,{op:"close",id:"1:1:0"},now+2).already,true);
 assert.equal(read().state,"uncertain");
 assert.equal(lifecycleCounts(sql,now+day).history.uncertain,387);
 const expire=now+14*day;
 assert.equal(inspectWork(sql,2,{op:"list"},expire).items.length,0);
 assert.equal(inspectWork(sql,2,{op:"read",id:"1:1:0"},expire).error,"work_missing");
 retireLifecycle(sql,expire);
 assert.equal(sql.exec("SELECT count(*) n FROM execution_decision_contexts").toArray()[0].n,1);
 for(let pass=0;pass<4;pass++)retireLifecycle(sql,expire);
 for(const table of ["actions","decisions","decision_contexts","deliveries"])
   assert.equal(sql.exec("SELECT count(*) n FROM execution_"+table).toArray()[0].n,0);
});

test("a parked plan outlives retention, through dispatch recovery and final release",async()=>{
 const {sql,incoming}=fixture();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const context="peer:telegram:42",scope="telegram:1",future=now+60*handoffLifetime;
 incoming(1);
 claimInputs(sql,1,now);
 const actions=[{action:"send",text:"Attempted once"},{action:"history"}];
 persistDecision(sql,{},1,1,"subscription",actions,[scope],now,[scope],await sealIntents(key,1,1,actions),
   {again:true},await sealWorkingNote(key,"Pending"),scope,context);
 persistCheckpoint(sql,1,await sealCheckpoint(key,1,JSON.stringify({completedIteration:0})),now);
 startAction(sql,1,"1:1:0",now);
 assert.equal((await readWorkingNote(sql,key)).text,"Pending");
 assert.equal((await readWorkingNote(sql,key)).text,"Pending");
 retireLifecycle(sql,future,1);
 assert.equal(lifecycleCounts(sql,future).leased,1);
 assert.equal((await readWorkingNote(sql,key)).text,"Pending");
 recoverSegment(sql,1,future);
 const {pendingPlan}=await resumeExecution(sql,key,1);
 assert.deepEqual(pendingPlan.steps,[{index:1,action:actions[1]}]);
 assert.deepEqual(pendingPlan.dispatched.map(row=>row.state),["uncertain"]);
 finishLifecycle(sql,1,"uncertain",{lifecycle:true},future);
 assert.equal((await resumeExecution(sql,key,1)).pendingPlan,null);
 assert.equal((await readWorkingNote(sql,key)).text,"Pending");
 assert.equal(inspectWork(sql,2,{op:"read",id:"1:1:1"},future).item.state,"superseded");
 assert.equal(lifecycleCounts(sql,future).activeActions,0);
});

test("one encrypted note survives omission, arbitrary inactivity and scope changes until replaced or cleared",async()=>{
 const {sql}=fixture();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const note="A".repeat(1199)+"🌙"+"reflection ".repeat(201000);
 const sealed=await sealWorkingNote(key,note,true);
 const accept=(wake,n,blob,ctx)=>persistDecision(sql,{},wake,n,"cloudflare",[],[],now,[],undefined,{},blob,"scope"+wake,ctx);
 assert.equal(accept(1,1,sealed,"first"),true);
 assert.equal(sql.exec("SELECT count(*) n FROM execution_note_parts").one().n>1,true);
 assert.equal(accept(1,1,await sealWorkingNote(key,"wrong"),"second"),false);
 finishLifecycle(sql,1,"no_action",{lifecycle:true},now);
 retireLifecycle(sql,now+3650*handoffLifetime);
 assert.equal(accept(2,1,undefined,"another"),true);
 const retained=await readWorkingNote(sql,key);
 assert.equal(retained.text,note);
 assert.equal(retained.private,true);
 const first=workingNotePage(retained);
 assert.equal(first.workingNote.nextOffset,1199);
 assert.equal(workingNotePage(retained,1200).error,"work_offset");
 assert.ok(workingNotePage(retained,1199).workingNote.text.startsWith("🌙"));
 assert.equal(accept(2,2,await sealWorkingNote(key,"A newer note"),"second"),true);
 assert.deepEqual(await readWorkingNote(sql,key),{text:"A newer note",private:false});
 assert.equal(sql.exec("SELECT count(*) n FROM execution_note_parts").one().n,0);
 assert.equal(accept(3,1,await sealWorkingNote(key,""),"first"),true);
 retireLifecycle(sql,now+8000*handoffLifetime);
 assert.equal(await readWorkingNote(sql,key),undefined);
});

test("global note adoption keeps the newest legacy restriction and an explicit clear wins over every older scope",async()=>{
 const {sql}=fixture();
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 sql.exec("INSERT INTO execution_context_notes VALUES('a',0,?,?)",await sealWorkingNote(key,"old"),now);
 sql.exec("INSERT INTO execution_context_notes VALUES('b',1,?,?)",await sealWorkingNote(key,"later",true),now+1);
 retireLifecycle(sql,now+60*handoffLifetime);
 assert.deepEqual(await readWorkingNote(sql,key),{text:"later",private:true});
 persistDecision(sql,{},5,1,"cloudflare",[],[],now,[],undefined,{},await sealWorkingNote(key,""),"s","a");
 assert.equal(await readWorkingNote(sql,key),undefined);
 assert.equal(sql.exec("SELECT count(*) n FROM execution_context_notes").one().n,0);
});
