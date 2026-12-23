import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {build} from "esbuild";
import {migrate} from "./fixtures/migrations.mjs";
import {traceName} from "../src/trace.mjs";
import {
 claimWakeClock,rearmLegacyWait,claimWakeRouteRetries,coalesceMs,discardDequeuedWakeRoutes,evaluateWakePolicy,expectedWakeAlarm,finishWakeRouteRetry,finishWakeSchedule,
 probeWakePolicy,queueWakeRouteRetry,resolveWakeRoute,routeAcceptedWake,saveWakeIngress,scheduleWake,setupWakeIngress,takeWakeTrigger,wakeIngress
} from "../src/wake-policy.mjs";

const owner={id:1,source:"telegram",role:"owner",text:"A direct message",
 update:{message:{from:{id:42,is_bot:false},chat:{id:42,type:"private"}}}};
const external={id:"mail:1",source:"external",kind:"gmail",role:"external"};
const hour=3600000;
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");

test("private humans, groups, explicit deferral and policy failures are distinguishable",async()=>{
 assert.equal(probeWakePolicy(),true);
 assert.deepEqual(evaluateWakePolicy(owner,null),{wake:true,reason:"trusted_direct"});
 assert.deepEqual(evaluateWakePolicy({...owner,role:"telegram"},{rules:[]}),{wake:true,reason:"trusted_direct"});
 assert.deepEqual(evaluateWakePolicy({...owner,update:{message:{...owner.update.message,chat:{id:42,type:"group"}}}},null),
   {wake:false,reason:"default_defer"});
 assert.deepEqual(evaluateWakePolicy(owner,{default:false}),{wake:false,reason:"configured_default"});
 const policy={rules:[{source:"telegram",contains:"direct",wake:false},{source:"telegram",wake:true},
   {source:"external",kind:"gmail",wake:true}]};
 assert.deepEqual(evaluateWakePolicy(owner,policy),{wake:false,reason:"rule",rule:0});
 assert.deepEqual(evaluateWakePolicy(external,policy),{wake:true,reason:"rule",rule:2});
 assert.deepEqual(evaluateWakePolicy({...owner,update:{message:{...owner.update.message,from:{id:42,is_bot:true}}}},null),
   {wake:false,reason:"default_defer"});
 assert.deepEqual(evaluateWakePolicy(owner,{rules:false}),{wake:false,reason:"policy_invalid"});
 assert.deepEqual(evaluateWakePolicy(owner,{rules:[{sender:42,wake:"false"}]}),{wake:false,reason:"policy_invalid"});
 assert.deepEqual(await resolveWakeRoute(async()=>{throw Error();}),{wake:false,reason:"hook_unavailable"});
 assert.deepEqual(await resolveWakeRoute(async()=>({wake:"true"})),{wake:false,reason:"hook_invalid"});
 assert.deepEqual(await resolveWakeRoute(async()=>true),{wake:true,reason:"custom_hook"});
});

test("nearby arrivals share one anchored alarm and retain physical trigger provenance",()=>{
 const state={mode:"active",nextAt:2*hour};
 const positive=evaluateWakePolicy(owner,null),negative=evaluateWakePolicy(external,null);
 assert.deepEqual(routeAcceptedWake(state,negative,"external",100),{disposition:"deferred",dueAt:2*hour});
 assert.deepEqual(routeAcceptedWake(state,positive,"telegram",200),{disposition:"armed",dueAt:200+coalesceMs});
 assert.deepEqual(routeAcceptedWake(state,positive,"telegram",900),{disposition:"coalesced",dueAt:200+coalesceMs});
 assert.deepEqual(takeWakeTrigger(state),{cause:"telegram_reactive",dueAt:200+coalesceMs,coalesced:1});
 const earlier={mode:"active",nextAt:500};
 assert.equal(routeAcceptedWake(earlier,positive,"telegram",300).disposition,"earlier_alarm");
 assert.deepEqual(takeWakeTrigger(earlier),{cause:"scheduled",dueAt:500,coalesced:0});
 assert.deepEqual(state.wakeRouting,{accepted:3,reactive:2,deferred:1,coalesced:1,errors:0,suppressed:0});
 const listening={mode:"listening",nextAt:null};
 routeAcceptedWake(listening,positive,"telegram",100);
 assert.equal(listening.mode,"active");
 assert.equal(listening.nextAt,100+coalesceMs);
});

test("a wake in flight keeps its watchdog and explicit pause wins over reaction and recovery",()=>{
 const t=1000,state={mode:"active",pending:{sequence:42,expires:t+hour},nextAt:t+hour};
 const positive=evaluateWakePolicy(owner,null);
 assert.equal(routeAcceptedWake(state,positive,"telegram",t).disposition,"after_active");
 routeAcceptedWake(state,positive,"telegram",t+50);
 assert.equal(takeWakeTrigger(state).cause,"retry");
 assert.equal(state.nextAt,t+hour);
 delete state.pending;
 finishWakeSchedule(state,t+100,{listen:true},2*hour);
 assert.equal(state.mode,"active");
 assert.deepEqual(takeWakeTrigger(state),{cause:"telegram_reactive",dueAt:t+coalesceMs,coalesced:1});
 finishWakeSchedule(state,t+300,{},2*hour,0,30000);
 assert.equal(state.nextAt,t+30300);
 assert.equal(state.alarmCause,"recovery");
 finishWakeSchedule(state,t+300,{afterMs:60000},2*hour,2,30000);
 assert.equal(state.nextAt,t+60300);
 assert.equal(state.alarmCause,"agent_schedule");
 state.interruptWake={cause:"telegram_reactive",dueAt:t+500,coalesced:0};
 finishWakeSchedule(state,t+600,{pause:true},2*hour,2,30000);
 assert.equal(state.mode,"agent_paused");
 assert.equal(state.nextAt,t+600+2*hour);
 assert.equal(routeAcceptedWake(state,positive,"telegram",t+700).disposition,"inactive");
 assert.equal(state.nextAt,t+600+2*hour);
 scheduleWake(state,t+1000,"operator");
 assert.equal(takeWakeTrigger(state).cause,"operator");
});

test("48 virtual hours of idle, listen and pause retain autonomous timing and respect chosen delays",()=>{
 const state={mode:"active",fallbackMs:2*hour};
 let now=1000;
 for(let n=0;n<24;n++){
   finishWakeSchedule(state,now,[{},{listen:true},{pause:true}][n%3],hour);
   assert.equal(state.nextAt,now+2*hour);
   assert.equal(state.alarmCause,"scheduled");
   assert.equal(claimWakeClock(state,state.nextAt-1),false);
   now=state.nextAt;
   assert.ok(claimWakeClock(state,now));
   assert.equal(state.mode,"active");
 }
 for(const decision of [{listen:true},{pause:true},{}]){
   finishWakeSchedule(state,now,{...decision,afterMs:365*24*hour},hour,10,5);
   assert.equal(state.nextAt,now+365*24*hour);
   assert.equal(state.alarmCause,"agent_schedule");
   assert.equal(rearmLegacyWait(state,now,hour),false);
   assert.ok(claimWakeClock(state,state.nextAt));
 }
 for(const mode of ["paused","stopped","active"]){
   assert.equal(rearmLegacyWait({mode,nextAt:null},now,hour),false);
 }
 for(const mode of ["paused","stopped"]){
   const inactive={mode,nextAt:null};
   finishWakeSchedule(inactive,now,{listen:true},hour);
   assert.deepEqual(inactive,{mode,nextAt:null});
 }
 const wait={mode:"listening",lastExecution:{at:now-hour},nextAt:null};
 assert.ok(rearmLegacyWait(wait,now,2*hour));
 assert.equal(wait.nextAt,now+hour);
 assert.equal(rearmLegacyWait(wait,now+10,2*hour),false);
});

function ingressDatabase(){
 const db=new DatabaseSync(":memory:");
 const sql={exec(statement,...args){
   const stmt=db.prepare(statement);
   return statement.startsWith("SELECT")?{toArray:()=>stmt.all(...args)}:stmt.run(...args);
 }};
 setupWakeIngress(sql);
 return {db,sql};
}

test("private ingress receipts are bounded and carry no content",()=>{
 const {db,sql}=ingressDatabase();
 const route={receivedAt:35,acceptedAt:50,disposition:"armed",dueAt:1550,policy:{wake:true,reason:"trusted_direct"}};
 saveWakeIngress(sql,owner,route,50);
 const result=wakeIngress(sql,[external,owner],60);
 assert.deepEqual(result,[{source:"telegram",id:1,...route}]);
 assert.equal(JSON.stringify(result).includes(owner.text),false);
 assert.deepEqual(wakeIngress(sql,[owner],73*hour),[]);
 saveWakeIngress(sql,external,{disposition:"deferred"},73*hour);
 assert.equal(db.prepare("SELECT count(*) n FROM wake_ingress").get().n,1);
 db.close();
});

test("route-only alarms back off durably and discard a check after input leaves the queue",()=>{
 const {db,sql}=ingressDatabase();
 sql.exec("CREATE TABLE dialog(update_id INTEGER PRIMARY KEY,waiting INTEGER)");
 sql.exec("INSERT INTO dialog VALUES (1,1)");
 const state={mode:"listening",nextAt:null};
 const offline={wake:false,reason:"policy_unavailable"};
 const invalid={wake:false,reason:"policy_invalid"};
 assert.equal(queueWakeRouteRetry(sql,state,external,offline,0),null);
 assert.equal(queueWakeRouteRetry(sql,state,owner,invalid,0),null);
 assert.equal(queueWakeRouteRetry(sql,state,owner,{wake:false,reason:"configured_default"},0),null);
 assert.equal(queueWakeRouteRetry(sql,state,{...owner,role:"telegram"},offline,0),5000);
 assert.equal(expectedWakeAlarm(sql,state),5000);
 saveWakeIngress(sql,owner,{receivedAt:0,policy:offline},0);
 const [first]=claimWakeRouteRetries(sql,state,5000);
 assert.deepEqual(first,{id:1,attempt:1,dueAt:15000});
 assert.equal(finishWakeRouteRetry(sql,state,first,offline,5100),true);
 assert.equal(wakeIngress(sql,[owner],5100)[0].routingRetry.retryAt,15000);
 assert.equal(state.nextAt,null);
 assert.equal(state.wakeRouting.recheckErrors,1);
 const [second]=claimWakeRouteRetries(sql,state,15000);
 assert.equal(second.dueAt,35000);
 state.mode="agent_paused";
 assert.equal(expectedWakeAlarm(sql,state),null);
 assert.equal(finishWakeRouteRetry(sql,state,second,{wake:true,reason:"trusted_direct"},15100),false);
 assert.equal(state.nextAt,null);
 state.mode="listening";
 sql.exec("UPDATE dialog SET waiting=0 WHERE update_id=1");
 discardDequeuedWakeRoutes(sql);
 assert.equal(finishWakeRouteRetry(sql,state,second,{wake:true,reason:"trusted_direct"},15100),false);
 assert.equal(expectedWakeAlarm(sql,state),null);
 db.close();
});

async function serveWakeFixture(t,segments=false,outboundService){
 const fixture=segments==="reliability"?["inference-scopes","ReliabilityFixture"]:segments==="continuity"?["inference-scopes","ContinuityFixture"]:segments==="privacy"?
   ["inference-scopes","PrivacyFixture"]:segments?["segments","SegmentFixture"]:["wake","WakeFixture"];
 const bundled=await build({entryPoints:[fileURLToPath(new URL(`fixtures/${fixture[0]}.mjs`,import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"});
 const token="test-token";
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
   name:"wake",modules:true,script:bundled.outputFiles[0].text,compatibilityDate:"2026-11-16",cf:false,
   d1Databases:{MEMORY_DB:"wake"},
   bindings:{DEMO_ADMIN_TOKEN:token,TELEGRAM_OWNER_ID:"42",TELEGRAM_WEBHOOK_SECRET:token,TELEGRAM_BOT_TOKEN:"fixture"},
   ...(outboundService?{outboundService}:{}),
   durableObjects:{FirstDemo:{className:fixture[1],useSQLite:true}}
 }]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY_DB");
 await migrate(db);
 const space=await mf.getDurableObjectNamespace("FirstDemo");
 const host=space.getByName("first-goal-free-v1");
 await host.seed();
 const post=(id,sender=42,text="Fixture input",parent)=>mf.dispatchFetch("https://local/telegram",{method:"POST",
   headers:{"x-telegram-bot-api-secret-token":token},
   body:JSON.stringify({update_id:id,message:{message_id:id,chat:{id:sender,type:"private"},from:{id:sender,is_bot:false},text,
     ...(parent==null?{}:{reply_to_message:{message_id:parent}})}})});
 return {host,post,token,db,archive:space.getByName(traceName),reconnect:()=>space.getByName("first-goal-free-v1"),
   readStatus:async()=>{
     const response=await mf.dispatchFetch("https://local/status",{headers:{authorization:"Bearer "+token}});
     return response.ok?response.json():{};
   }};
}

test("Workerd coalesces real ingress into one native wake and honors explicit deferral",async t=>{
 const {host,post}=await serveWakeFixture(t);
 const natural=(await host.status()).physicalAlarm;
 assert.equal((await (await post(1)).json()).accepted,true);
 const first=(await host.status()).physicalAlarm;
 assert.ok(first<natural);
 assert.equal((await (await post(2,43)).json()).accepted,true);
 assert.equal((await host.status()).physicalAlarm,first);
 const finished=await waitForStatus(host,s=>s.recentWakes?.length);
 const [job,independent]=await host.lastFixtureWake();
 assert.equal(finished.wakes,26);
 assert.deepEqual(job.ids,[1]);
 assert.deepEqual(job.roles,["owner"]);
 assert.deepEqual(independent.ids,[2]);
 assert.deepEqual(independent.roles,["telegram"]);
 assert.deepEqual(job.trigger,{cause:"telegram_reactive",dueAt:first,coalesced:1});
 await host.setPolicy({default:false});
 assert.equal((await (await post(3)).json()).accepted,true);
 const deferred=await host.status();
 assert.equal(deferred.physicalAlarm,finished.physicalAlarm);
 assert.equal(deferred.wakeRouting.coalesced,1);
 assert.equal(deferred.wakeRouting.deferred,1);
});

async function waitForStatus(host,predicate){
 let state;
 for(let i=0;i<100;i++){
   state=await host.status();
   if(predicate(state))return state;
   await delay(110);
 }
 assert.fail("wake fixture did not reach expected state: "+JSON.stringify(state));
}

test("Workerd resumes a parked legacy wake and Groq handles the independent owner input",async t=>{
 let sends=0;
 const {host,post,db,archive}=await serveWakeFixture(t,"privacy",async request=>{
   assert.match(request.url,/api\.telegram\.org/);
   assert.equal((await request.json()).text,"Fixture reply");
   sends++;
   return Response.json({ok:true,result:{message_id:42}});
 });
 const now=new Date().toISOString();
 await db.prepare(`INSERT INTO living_memory (id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
   VALUES ('personal-fact','fact','Personal recollection',0.8,0.8,0.8,0.8,0.8,?,?)`).bind(now,now).run();
 await host.startMail();
 const parked=await waitForStatus(host,s=>s.execution?.running===false&&s.nextCause==="continuation");
 assert.equal(parked.lifecycle.leased,2);
 await host.parkAsLegacy();
 await post(81,42,"Personal request, record 123456. Password: sample-value");
 const continued=await waitForStatus(host,s=>s.execution?.segment>=2&&s.execution?.running===false);
 if(!continued.replies){
   const trace=await archive.traceRead(26);
   assert.fail(JSON.stringify(trace?.events.map(event=>event.kind==="agent"?event.data:
     {kind:event.kind,scope:event.data?.job?.scope,source:event.data?.job?.messages.map(message=>message.kind)})));
 }
 assert.equal(continued.sequence,parked.sequence);
 assert.equal(continued.lifecycle.pending,2);
 assert.equal(continued.lifecycle.leased,2);
 assert.equal(continued.nextAt,parked.nextAt);
 const [groq]=await host.requests();
 assert.equal(groq.route,"groq");
 const context=JSON.stringify(groq.context);
 assert.match(context,/Personal request, record 123456/);
 assert.match(context,/Personal recollection/);
 assert.doesNotMatch(context,/mail-private|thread-private|sample-value/);
 await host.restoreCloudflare();
 const finished=await waitForStatus(host,s=>!s.hasInFlight&&s.lifecycle.pending===0);
 assert.equal(finished.sequence,parked.sequence);
 const [,mail]=await host.requests();
 assert.equal(mail.route,"cloudflare");
 assert.deepEqual(mail.context.currentInput.pendingEvents.map(event=>event.inputId),["external:mail:a","external:mail:b"]);
 assert.equal(sends,1);
 assert.equal((await db.prepare("SELECT count(*) n FROM experience_stream WHERE kind='input_accepted'").first()).n,3);
});

test("Workerd retains answered but open work across independent Telegram inputs, models and wakes",async t=>{
 const first="Сохрани важное из недавних разговоров о формате итогов и сама выбери форму.";
 const reply="Поняла, поручение про формат итогов остаётся открытым.";
 const note="Незавершённое намерение: выбрать и сохранить правило для итогов.";
 const memory="В итогах владелец ценит принятые решения и открытые пункты.";
 const restricted="Restricted workspace memory marker";
 const sent=[];
 const {host,post,db}=await serveWakeFixture(t,"continuity",async request=>{
   assert.match(request.url,/api\.telegram\.org/);
   sent.push((await request.json()).text);
   return Response.json({ok:true,result:{message_id:sent.length}});
 });
 await host.openWork(reply,note);
 const now=new Date().toISOString();
 const insert=db.prepare(`INSERT INTO living_memory (id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at,sensitivity)
   VALUES (?,'fact',?,0.8,0.8,0.8,0.8,0.8,?,?,?)`);
 await db.batch([insert.bind("permitted-fact",memory,now,now,"private"),insert.bind("workspace-fact",restricted,now,now,"restricted")]);
 await host.startMail();
 const parked=await waitForStatus(host,s=>s.execution?.running===false&&s.lifecycle.leased===2);
 await post(181,42,first);
 await waitForStatus(host,s=>s.replies===1&&s.execution?.running===false);
 await post(182,42,"Выбери форму сама.");
 const sameWake=await waitForStatus(host,s=>s.replies===2&&s.execution?.running===false);
 assert.equal(sameWake.sequence,parked.sequence);
 assert.equal(sameWake.lifecycle.leased,2);
 assert.equal(sameWake.lifecycle.pending,4);
 assert.equal(sameWake.nextAt,parked.nextAt);

 const activeIds=context=>[...(context.currentInput?.newEvents??[]),...(context.currentInput?.pendingEvents??[])].map(event=>event.inputId);
 const readText=(context,row)=>row?.text??context.content?.[row?.textRef]??context.privateContent?.[row?.textRef];
 const assertContinuity=context=>{
   const history=context.history.pastDialogue;
   const earlier=history.find(row=>row.inputId==="telegram:181");
   assert.equal(readText(context,earlier),first);
   assert.equal(earlier.workOpen,true);
   assert.equal(earlier.replyStatus,"confirmed");
   assert.ok(history.some(row=>row.role==="lea"&&readText(context,row)===reply));
   assert.equal(context.workingNote,note);
   assert.ok(context.work.previous.actions.some(row=>row.action==="reply"&&row.state==="confirmed"));
   assert.equal(readText(context,context.memory.recollections.find(row=>row.id==="permitted-fact")),memory);
   assert.doesNotMatch(JSON.stringify(context),/mail-private|thread-private|Restricted workspace memory marker/);
 };

 const switched=(await host.requests()).find(row=>row.model==="openai/gpt-oss-20b"&&activeIds(row.context).includes("telegram:182"));
 assert.ok(switched,"fallback model received the new input");
 assert.deepEqual(activeIds(switched.context),["telegram:182"]);
 assertContinuity(switched.context);

 await host.restoreCloudflare();
 await waitForStatus(host,s=>!s.hasInFlight&&s.lifecycle.pending===2);
 const mail=(await host.requests()).find(row=>row.route==="cloudflare");
 assert.deepEqual(mail.context.currentInput.pendingEvents.map(event=>event.inputId),["external:mail:a","external:mail:b"]);
 assert.equal(mail.context.workingNote,note);

 await host.exhaustCloudflare();
 await post(183,42,"Как продвигается открытое поручение?");
 const next=await waitForStatus(host,s=>s.replies===3&&(!s.hasInFlight||s.execution?.running===false));
 assert.equal(next.sequence,parked.sequence+1);
 const later=(await host.requests()).find(row=>activeIds(row.context).includes("telegram:183"));
 assert.equal(later.model,"openai/gpt-oss-120b");
 assert.deepEqual(activeIds(later.context),["telegram:183"]);
 assertContinuity(later.context);
 assert.deepEqual(sent,[reply,reply,reply]);
});

test("Workerd cancels stale #91-style work, holds an empty decision and explicitly resumes it",async t=>{
 const sent=[];
 const {host,post,archive}=await serveWakeFixture(t,"reliability",async request=>{
   sent.push((await request.json()).text);
   return Response.json({ok:true,result:{message_id:sent.length}});
 });
 await host.startMail();
 await waitForStatus(host,s=>s.lifecycle.leased===2&&s.execution?.running===false);
 await post(201,42,"Send a test letter.");
 await waitForStatus(host,s=>s.lifecycle.leased===3&&s.execution?.running===false);
 const oldCalls=(await host.requests()).length;
 await post(202,42,"Cancel the letter.");
 await waitForStatus(host,s=>s.lifecycle.pending===3&&s.lifecycle.leased===2&&s.execution?.running===false);
 await post(203,42,"Create and read a text document on Drive.");
 await waitForStatus(host,s=>s.lifecycle.pending===4&&s.lifecycle.leased===2&&s.execution?.running===false);
 assert.deepEqual(sent,[]);
 await post(204,42,"Resume the document task.");
 await waitForStatus(host,s=>s.replies===1&&s.lifecycle.pending===4&&s.lifecycle.leased===2&&s.execution?.running===false);
 assert.deepEqual(sent,["Resumed fixture work"]);
 const requests=await host.requests();
 const active=row=>[...(row.context.currentInput?.newEvents??[]),...(row.context.currentInput?.pendingEvents??[])].map(event=>event.inputId);
 assert.equal(requests.slice(oldCalls).filter(row=>active(row).includes("telegram:201")).length,0);
 const resumed=requests.filter(row=>active(row).includes("telegram:203")).at(-1).context;
 assert.ok(resumed.history.pastDialogue.some(row=>row.inputId==="telegram:204"&&row.afterActiveInput===true));
 assert.ok(resumed.history.pastDialogue.some(row=>row.inputId==="telegram:202"));
 assert.doesNotMatch(JSON.stringify(requests),/mail-private|thread-private/);
 const record=await archive.traceRead(26);
 const operations=record.events.filter(e=>e.kind==="agent"&&e.data.kind==="tool_call").map(e=>e.data.data.entry.op);
 for(const name of ["cancel","resume","resolve","list"])assert.ok(operations.includes(name));
});

test("Workerd reconciles the audited old letter without replaying it and atomically cancels related work",async t=>{
 const sent=[];
 const {host,post,archive}=await serveWakeFixture(t,"reliability",async request=>{
   sent.push((await request.json()).text);
   return Response.json({ok:true,result:{message_id:sent.length}});
 });
 await host.seedIntentAudit();
 const plain=value=>JSON.parse(JSON.stringify(value));
 const snapshot=await host.status(),old=plain(await host.intentAuditState());
 const ref=async(id,text)=>({id:"telegram:"+id,sha256:Array.from(new Uint8Array(
   await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),byte=>byte.toString(16).padStart(2,"0")).join("")});
 const request={source:snapshot.sourceSha,sequence:snapshot.sequence,segment:null,expectedAt:snapshot.physicalAlarm,
   cancellation:{target:await ref(301,"Send the letter."),precedent:await ref(302,"Send another test letter."),
     witness:await ref(303,"Cancel the letter and create a document."),effect:"92:77:1"}};
 assert.equal((await host.reconcileIntents({...request,expectedAt:request.expectedAt+1})).ok,false);
 const invalid={...request,cancellation:{...request.cancellation,witness:await ref(303,"Different evidence.")}};
 assert.equal((await host.reconcileIntents(invalid)).ok,false);
 assert.deepEqual(plain(await host.intentAuditState()),old);
 assert.deepEqual(plain(await host.reconcileIntents(request)),{ok:true,classifications:1,cancelled:1,idempotent:false,nextAt:snapshot.nextAt});
 assert.equal((await host.reconcileIntents(request)).idempotent,true);
 const after=await host.status(),repaired=plain(await host.intentAuditState());
 assert.equal(after.physicalAlarm,snapshot.physicalAlarm);
 assert.deepEqual(repaired.effect,old.effect);
 assert.equal(repaired.inputs.find(input=>input.id==="telegram:301").outcome,"cancelled");
 assert.equal(repaired.inputs.find(input=>input.id==="telegram:303").outcome,"held");
 assert.equal(after.lifecycle.pending,snapshot.lifecycle.pending-1);
 assert.deepEqual(sent,[]);
 // The first attempt includes a foreign conversation and must have no effects.
 // The replacement explicitly selects the two authorized related inputs.
 assert.equal((await (await post(205,42,"Cancel the related old work.")).json()).accepted,true);
 await waitForStatus(host,s=>s.wakes===94&&!s.hasInFlight);
 const final=plain(await host.intentAuditState());
 assert.equal(final.inputs.find(input=>input.id==="telegram:304").outcome,"cancelled");
 assert.equal(final.inputs.find(input=>input.id==="telegram:305").outcome,"cancelled");
 assert.equal(final.inputs.find(input=>input.id==="telegram:306").outcome,"held");
 assert.deepEqual(sent,[]);
 const record=await archive.traceRead(94);
 const results=record.events.filter(e=>e.kind==="agent"&&e.data.kind==="tool_result").map(e=>e.data.data);
 assert.equal(results[0].receipt.result.error,"event_not_current");
 assert.equal(results[1].receipt.result.status,"cancelled");
 const contexts=await host.requests();
 assert.ok(contexts[0].context.history.pastDialogue.some(row=>row.inputId==="telegram:301"&&row.workState==="cancelled"));
});

test("Workerd runs consecutive autonomous wakes from a legacy wait and timed listen and pause",async t=>{
 const {host}=await serveWakeFixture(t);
 await host.listenFixture();
 await host.waitSeries();
 const id=crypto.randomUUID();
 assert.ok(await host.migrationFreeze(id));
 assert.ok(await host.migrationThaw(id));
 const migrated=await host.status();
 assert.equal(migrated.mode,"listening");
 assert.equal(migrated.nextAt,migrated.physicalAlarm);
 assert.ok(migrated.nextAt>Date.now());
 assert.equal(migrated.nextCause,"scheduled");
 const result=await waitForStatus(host,s=>s.wakes===28&&!s.hasInFlight);
 const jobs=await host.lastFixtureWake();
 assert.deepEqual(jobs.map(j=>j.trigger.cause),["scheduled","agent_schedule","agent_schedule"]);
 assert.ok(jobs.every(j=>!j.ids.length));
 assert.equal(result.nextAt,result.physicalAlarm);
 assert.ok(result.nextAt>Date.now()+23*hour);
});

test("Workerd rechecks unavailable routing while listening and uses the policy in force at retry",async t=>{
 const {host,post,token}=await serveWakeFixture(t);
 await host.listenFixture();
 await host.setRoutingError(true);
 assert.equal((await (await post(11,43)).json()).accepted,true);
 const pending=await host.status();
 assert.equal(pending.mode,"listening");
 assert.equal(pending.nextAt,null);
 assert.ok(pending.routingRetryAt>Date.now());
 assert.equal(pending.physicalAlarm,pending.routingRetryAt);
 assert.equal(pending.expectedPhysicalAlarm,pending.physicalAlarm);
 assert.equal((await host.observe()).clock,true);
 assert.equal((await host.dreamAdmission(token)).allowed,false);
 await host.setPolicy({default:false});
 await host.setRoutingError(false);
 const deferred=await waitForStatus(host,s=>s.wakeRouting?.rechecks===1);
 assert.equal(deferred.mode,"listening");
 assert.equal(deferred.physicalAlarm,null);
 assert.equal(deferred.routingRetryAt,null);
 assert.equal(deferred.wakes,pending.wakes);
 assert.equal(deferred.queuedEvents,1);
 assert.equal((await host.dreamAdmission(token)).allowed,true);
 await host.setRoutingError(true);
 assert.equal((await (await post(12,42,"/demo Fixture admits the retry")).json()).accepted,true);
 await host.setPolicy({default:false,rules:[{source:"telegram",role:"owner",contains:"Fixture admits the retry",wake:true}]});
 await host.setRoutingError(false);
 const rechecked=await waitForStatus(host,s=>s.wakeRouting?.rechecks===2);
 assert.equal(rechecked.routingRetryAt,null);
 assert.equal(rechecked.nextAt,rechecked.physicalAlarm);
 assert.equal(rechecked.expectedPhysicalAlarm,rechecked.nextAt);
 const finished=await waitForStatus(host,s=>s.recentWakes?.some(w=>w.wake===pending.wakes+1));
 const jobs=await host.lastFixtureWake();
 assert.equal(finished.wakeRouting.accepted,2);
 assert.equal(finished.wakes,pending.wakes+1);
 assert.deepEqual(jobs.map(job=>job.ids),[[11],[12]]);
 assert.equal(jobs[0].trigger.cause,"telegram_reactive");
});

test("Workerd resumes a resource-bounded plan and schedules an unseen reactive input",async t=>{
 const {host,post,archive}=await serveWakeFixture(t,true);
 await host.armFixture("yield");
 await post(21);
 await waitForStatus(host,s=>s.execution?.segment===1&&s.physicalAlarm-Date.now()<120000);
 for(let i=0;i<30&&!(await host.fixtureState())?.length;i++)await delay(35);
 await post(22,42,"Fixture reply to the ongoing input",21);
 await host.releaseFixture();
 const finished=await waitForStatus(host,s=>s.recentWakes?.some(w=>w.wake===27));
 const [first,second,followup]=await host.fixtureState();
 assert.equal(first.sequence,1);
 assert.deepEqual(second,{sequence:1,index:2,physical:second.physical,incoming:["telegram:22","telegram:21"],
   triggerIds:["telegram:22"],progress:1,hasNote:true,states:["confirmed"],steps:[1,2]});
 assert.equal(second.physical.cause,"continuation");
 assert.deepEqual(followup.triggerIds,["telegram:22"]);
 assert.equal(followup.hasNote,true);
 assert.equal(followup.priorFingerprints,undefined);
 assert.equal(followup.hasPrivateCheckpointField,false);
 assert.equal(finished.wakes,27);
 assert.equal(finished.lifecycle.pending,0);
 const observed=(await host.observe()).wakes.find(w=>w.wake===26);
 assert.equal(observed.ms>0,true);
 let trace;
 for(let i=0;i<30&&!(trace?.complete);i++){await delay(60);trace=await archive.traceRead(26);}
 assert.equal(trace.complete,true);
 assert.deepEqual(trace.segments.map(x=>x.code),["yielded","acted"]);
 assert.equal(JSON.stringify(trace).includes("private fixture working note"),false);
});

test("Workerd commits one multi-row working note, pages it, retains it on omission and clears it across wakes",async t=>{
 const {host,post}=await serveWakeFixture(t,true);
 await host.armFixture("note");
 for(let i=1;i<=4;i++){
   await post(90+i);
   await waitForStatus(host,s=>s.wakes===25+i&&!s.hasInFlight);
 }
 const state=await host.fixtureState();
 assert.deepEqual(state.map(row=>row.seen),["absent","whole","whole","absent"]);
 assert.deepEqual(state.map(row=>row.tail),["end of the stored note","end of the stored note","note_missing","note_missing"]);
});

test("Workerd archives an old hold, keeps attributed history and resumes only the named input",async t=>{
 const {host,post}=await serveWakeFixture(t,true);
 await host.armFixture("archive");
 await post(81);
 const first=await waitForStatus(host,s=>!s.hasInFlight&&s.sequence===1);
 assert.equal(first.lastOutcome,"uncertain");
 assert.equal(first.lifecycle.held,1);
 await host.ageHolds();
 const dormant=await host.status();
 assert.equal(dormant.lifecycle.pending,0);
 assert.equal(dormant.lifecycle.history.archivedInputs,1);
 assert.equal(dormant.queuedEvents,0);
 assert.equal(dormant.physicalAlarm,first.physicalAlarm);
 await post(82);
 const end=await waitForStatus(host,s=>!s.hasInFlight&&s.sequence===3);
 const [,second,third]=await host.fixtureState();
 assert.deepEqual(second.incoming,["telegram:82"]);
 assert.deepEqual(second.open,[]);
 assert.equal(second.history.find(e=>e.update_id===81).workOpen,0);
 assert.equal(second.archive.items[0].workState,"archived_held_uncertain");
 assert.equal(second.retained.eventExact.text,"Fixture input");
 assert.equal(second.resume.reopened,true);
 assert.deepEqual(third.incoming,["telegram:81"]);
 assert.equal(third.delivery,"uncertain");
 assert.equal(end.lifecycle.pending,0);
 assert.equal(end.replies,0);
});

test("Workerd watchdog fences a stale segment and keeps accepted unstarted work",async t=>{
 const {host,post,archive}=await serveWakeFixture(t,true);
 await host.armFixture("watchdog");
 await post(31);
 await waitForStatus(host,s=>s.execution?.segment===1&&s.physicalAlarm-Date.now()<550);
 await post(32,42,"Fixture reply during watchdog recovery",31);
 const finished=await waitForStatus(host,s=>s.recentWakes?.some(w=>w.wake===27));
 const [,second,followup]=await host.fixtureState();
 assert.equal(second.sequence,1);
 assert.equal(second.index,2);
 assert.equal(second.physical.cause,"retry");
 assert.deepEqual(second.incoming,["telegram:32","telegram:31"]);
 assert.deepEqual(second.states,["confirmed","uncertain"]);
 assert.deepEqual(second.steps,[2]);
 assert.equal(await host.fixtureStale(),false);
 assert.equal(finished.lifecycle.history.uncertain,1);
 assert.deepEqual(followup.triggerIds,["telegram:32"]);
 let trace;
 for(let i=0;i<30&&trace?.segments?.length!==2;i++){await delay(60);trace=await archive.traceRead(26);}
 assert.equal(trace.events.some(e=>e.kind==="segment_start"&&e.data.job.segment.recovering),true);
 assert.equal(trace.events.some(e=>e.kind==="finish"&&e.data.code==="acted"),true);
});

test("Workerd reclaims the accepted plan after a process abort",async t=>{
 const {host,post,archive,reconnect,readStatus}=await serveWakeFixture(t,true);
 await host.armFixture("abort");
 await post(41);
 await waitForStatus(host,s=>s.execution?.segment===1&&s.physicalAlarm-Date.now()<1100);
 for(let i=0;i<30&&!(await host.fixtureState())?.length;i++)await delay(35);
 await post(42,42,"Fixture reply before process abort",41);
 await host.releaseFixture();
 const finished=await waitForStatus({status:()=>readStatus().catch(()=>({}))},s=>s.recentWakes?.some(w=>w.wake===27));
 const [,second,followup]=await reconnect().fixtureState();
 assert.equal(second.physical.cause,"retry");
 assert.deepEqual(second.states,["confirmed","uncertain"]);
 assert.deepEqual(second.steps,[2]);
 assert.deepEqual(followup.triggerIds,["telegram:42"]);
 assert.equal(finished.lifecycle.history.uncertain,1);
 let trace;
 for(let i=0;i<30&&trace?.segments?.length!==2;i++){await delay(60);trace=await archive.traceRead(26);}
 assert.equal(trace.segments[0].code,"interrupted");
 assert.equal(trace.complete,false);
});

test("Workerd can recheck one exact quota-parked segment after a release",async t=>{
 const {host,post}=await serveWakeFixture(t,true);
 await host.armFixture("quota");
 await post(51);
 await waitForStatus(host,s=>s.execution?.segment===1&&s.physicalAlarm-Date.now()<120000);
 for(let i=0;i<30&&!(await host.fixtureState())?.length;i++)await delay(35);
 await host.releaseFixture();
 const paused=await waitForStatus(host,s=>s.execution?.running===false&&s.nextCause==="continuation");
 const target={sequence:paused.sequence,segment:1,expectedAt:paused.nextAt};
 assert.equal((await host.recheckParkedSegment({...target,segment:2})).ok,false);
 assert.equal((await host.status()).physicalAlarm,paused.nextAt);
 const newTime=await host.recheckParkedSegment(target);
 assert.equal(newTime.ok,true);
 assert.ok(newTime.nextAt<paused.nextAt);
 assert.equal((await host.recheckParkedSegment(target)).ok,false);
 const result=await waitForStatus(host,s=>s.recentWakes?.some(w=>w.wake===26));
 const [,continued]=await host.fixtureState();
 assert.equal(continued.sequence,paused.sequence);
 assert.deepEqual(continued.steps,[1,2]);
 assert.equal(result.wakes,paused.wakes);
});

test("Workerd can re-admit unresolved input after an exact locally rejected reply",async t=>{
 const {host,post}=await serveWakeFixture(t,true);
 await host.armFixture("rejected_reply");
 assert.equal((await (await post(11)).json()).accepted,true);
 for(let i=0;i<60&&(await host.status()).lastOutcome!=="execution_error";i++)await delay(80);
 const before=await host.status();
 assert.equal(before.lastOutcome,"execution_error");
 assert.equal(before.lifecycle.pending,1);
 assert.equal(before.replies,0);
 const expected={sequence:before.sequence,expectedAt:before.physicalAlarm};
 assert.equal((await host.recheckRejectedReply({...expected,sequence:expected.sequence+1})).ok,false);
 const resumed=await host.recheckRejectedReply(expected);
 assert.equal(resumed.ok,true);
 assert.equal((await host.recheckRejectedReply(expected)).ok,false);
 for(let i=0;i<100&&(await host.status()).sequence===before.sequence;i++)await delay(80);
 const next=(await host.fixtureState())?.at(-1);
 assert.equal(next.sequence,before.sequence+1);
 assert.equal(next.physical.cause,"recovery");
 assert.deepEqual(next.incoming,["telegram:11"]);
 assert.equal((await host.status()).replies,0);
});

test("Workerd accepts independent replies to resolved work and fences interrupted delivery",async t=>{
 const calls=[];
 const {host,post,readStatus,reconnect}=await serveWakeFixture(t,true,async request=>{
   const body=await request.json();
   calls.push(body.text);
   if(calls.length===2)return Response.json({}, {status:503});
   return Response.json({ok:true,result:{message_id:calls.length,chat:{id:42}}});
 });
 await host.armFixture("communication");
 assert.equal((await (await post(71)).json()).accepted,true);
 const finished=await waitForStatus({status:()=>readStatus().catch(()=>({}))},
   s=>s.recentWakes?.some(w=>w.wake===26));
 assert.deepEqual(calls,["I will prepare it.","The result is ready.","The result is ready."]);
 const rows=await reconnect().fixtureState();
 assert.deepEqual(rows.map(row=>[row.index,row.delivery,row.incoming]),[
   [1,"confirmed",["telegram:71"]],[2,"uncertain",[]],[3,"confirmed",[]]]);
 assert.equal(finished.lifecycle.history.uncertain,1);
 assert.equal(finished.replies,2);
 assert.equal((await (await post(72)).json()).accepted,true);
 const later=await waitForStatus({status:()=>readStatus().catch(()=>({}))},s=>s.recentWakes?.some(w=>w.wake===27));
 assert.deepEqual(calls,["I will prepare it.","The result is ready.","The result is ready.","One more detail."]);
 assert.equal(later.replies,3);
});
