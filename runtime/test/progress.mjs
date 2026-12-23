import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {buildContext,currentEvents} from "../src/context-builder.mjs";
import {createProgress,isContinuityRead,isObservation,readKey,dispatchState} from "../src/progress.mjs";
import {readExperience} from "../src/experience.mjs";

const github={action:"github",path:"/contents/README.md"};
const journal={action:"journal",op:"list"};
const memory={action:"memory",op:"search",query:"journal"};
const readme={value:{status:200,data:{content:"public readme"}}};

test("repeatable observations reuse only bounded, verified results within a segment",async()=>{
 let time=1000;
 const progress=createProgress({}, {now:()=>time});
 assert.deepEqual(await progress.record(github,readme,{ok:true}),{kind:"changed",stableRead:true});
 const same={...github,method:"get",api:false,asUser:false};
 assert.equal(readKey(same),readKey(github));
 time+=900;
 assert.deepEqual(progress.lookup(same),{result:readme,ageMs:900});
 assert.equal(progress.lookup({...same,fresh:true}),null);
 assert.equal(progress.lookup({...same,asUser:true}),null);
 assert.equal((await progress.record(same,readme,{ok:true,reused:true})).kind,"reused");
 assert.equal(progress.finishIteration().withoutProgress,0);
 assert.equal((await progress.record(same,readme,{ok:true,reused:true})).kind,"reused");
 assert.equal(progress.finishIteration().withoutProgress,1);
 time+=30_000;
 assert.equal(progress.lookup(github),null);
 await progress.record(github,readme,{ok:true});
 progress.invalidate();
 assert.equal(progress.lookup(github),null);
 assert.equal(progress.view().reusedReads,2);
});

test("scope, method, result size and confirmation gate read reuse",async()=>{
 let time=0;
 const progress=createProgress({}, {now:()=>time});
 for(const action of [{...github,method:"PUT"},{...github,renew:true},{...github,upload:true},
   {...github,body:{}},{...github,path:"/contents/../README.md"},{...github,path:"/contents/%2FREADME.md"},
   {...github,api:true,path:"/user"},{action:"reply",text:"same"},{...journal,op:"create"},
   {...memory,op:"revise"},{action:"memory",op:"policy",dreaming:false}]){
   assert.equal(isContinuityRead(action),false,JSON.stringify(action));
 }
 assert.ok(isContinuityRead({...github,api:true,path:"/repos/a/b/contents/README.md?ref=main"}));
 assert.ok(isObservation({action:"journal",op:"read"}));
 assert.equal(isObservation({action:"journal",op:"delete"}),false);
 assert.equal(isObservation({action:"event",op:"resolve"}),false);
 const missing={value:{status:404,data:{message:"Not Found"}}};
 assert.equal((await progress.record(github,missing,{ok:false})).kind,"known_failure");
 assert.deepEqual(progress.lookup(github),{result:missing,ageMs:0});
 time=15_000;
 assert.equal(progress.lookup(github),null);
 await progress.record(github,readme,{ok:true});
 await progress.record(github,{error:"transport",uncertain:true},{ok:false});
 assert.equal(progress.lookup(github),null);
 await progress.record(github,{value:{status:200,data:"u".repeat(27_000)}},{ok:true});
 assert.equal(progress.lookup(github),null);
 assert.equal(progress.view().unavailableReads,1);
});

test("observation clocks and passive views do not manufacture progress or a reusable grant",async()=>{
 const progress=createProgress();
 const observe={action:"observe"};
 assert.equal(isContinuityRead({...observe,fresh:true}),true);
 assert.equal(readKey(observe),null);
 const first={asOf:100,total:7,cognitiveView:{asOf:101,records:[]}};
 assert.equal((await progress.record(observe,first,{ok:true})).kind,"changed");
 assert.equal(progress.lookup(observe),null);
 const next={asOf:200,total:7,cognitiveView:{asOf:201,records:[["a","self","build","new"]]}};
 assert.equal((await progress.record({...observe,fresh:true},next,{ok:true})).kind,"unchanged");
 assert.equal((await progress.record(observe,{...next,total:8},{ok:true})).kind,"changed");
});

test("new execution segments preserve progress fingerprints while refreshing result data",async()=>{
 const first=createProgress();
 const result={matches:[{id:"private",revision:2,text:"sensitive content",strength:0.6}]};
 await first.record(memory,result,{ok:true});
 first.finishIteration();
 const snapshot=JSON.parse(JSON.stringify(first.snapshot()));
 assert.ok(!JSON.stringify(snapshot).includes(result.matches[0].text));
 const next=createProgress(snapshot);
 assert.equal(next.lookup(memory),null);
 const decay={matches:[{...result.matches[0],strength:0.5999}]};
 assert.equal((await next.record(memory,decay,{ok:true})).kind,"unchanged");
 assert.equal(next.finishIteration().withoutProgress,1);
 const concurrentRevision={matches:[{...decay.matches[0],revision:3}]};
 assert.equal((await next.record({...memory,fresh:true},concurrentRevision,{ok:true})).kind,"changed");
 assert.equal(next.finishIteration().withoutProgress,0);
 await next.record({action:"reply"},{ok:true},{ok:true});
 assert.equal(next.finishIteration().withoutProgress,0);
});

test("continued owner communication preserves delivery while only new evidence advances a work episode",async()=>{
 const options={scope:"telegram:23/owner-revision-1",wake:92,defaultTarget:"telegram:23",defaultPeer:42};
 let progress=createProgress({},options);
 const reply={action:"reply",event_id:"telegram:23",text:"There were temporary provider difficulties."};
 const delivered=seq=>({ok:true,sent:1,receipts:[{dialogSeq:seq}]});
 assert.equal((await progress.record(reply,delivered(10),{ok:true})).kind,"effect");
 assert.equal(progress.finishIteration().withoutProgress,0);
 assert.equal((await progress.record({...reply,event_id:23},delivered(11),{ok:true})).kind,"repeated_effect");
 assert.equal(progress.finishIteration().withoutProgress,1);
 progress=createProgress(JSON.parse(JSON.stringify(progress.snapshot())),options);
 assert.equal((await progress.record({action:"send",text:"The service delayed the replies."},delivered(12),{ok:true})).kind,"communication_continuation");
 assert.equal(progress.finishIteration().withoutProgress,2);
 assert.equal((await progress.record({action:"history"},[{seq:10,role:"lea"},{seq:11,role:"lea"},{seq:12,role:"lea"}],{ok:true})).kind,"self_observation");
 assert.equal(progress.finishIteration().withoutProgress,3);
 assert.equal((await progress.record({action:"history"},[{seq:9,role:"owner"},{seq:12,role:"lea"}],{ok:true})).kind,"changed");
 assert.equal(progress.finishIteration().withoutProgress,0);
 // New independently obtained evidence permits another meaningful message,
 // even identical wording. A new owner intent is a different episode too.
 assert.equal((await progress.record(reply,delivered(13),{ok:true})).kind,"effect");
 const independent=createProgress(progress.snapshot(),{...options,scope:"telegram:23/owner-revision-2"});
 assert.equal((await independent.record(reply,delivered(14),{ok:true})).kind,"effect");
 assert.ok(!JSON.stringify(progress.snapshot()).includes(reply.text));
});

test("Experience reads detect independent evidence rather than their own changing telemetry",async()=>{
 const options={scope:"telegram:33",wake:92};
 let progress=createProgress({},options);
 const action={action:"experience",limit:20};
 const record=(id,kind,wake=92)=>({id,kind,wake});
 const prior=record("prior-effect","action_result",91);
 assert.equal((await progress.record(action,{items:[prior,record("first","decision_accepted")]},{ok:true})).kind,"changed");
 assert.equal(progress.finishIteration().withoutProgress,0);
 for(let i=0;i<4;i++){
   const outcome=await progress.record(action,{items:[record("attempt-"+i,"action_attempt"),record("result-"+i,"action_result"),prior]},{ok:true});
   assert.equal(outcome.kind,"unchanged");
   assert.equal(progress.finishIteration().withoutProgress,i+1);
   progress=createProgress(JSON.parse(JSON.stringify(progress.snapshot())),options);
 }
 assert.equal((await progress.record(action,{items:[record("new-attempt","action_attempt")]},{ok:true})).kind,"self_observation");
 assert.equal(progress.finishIteration().withoutProgress,5);
 const input=record("new-independent-event","input_accepted");
 assert.equal((await progress.record(action,{items:[input,record("another-attempt","action_attempt")]},{ok:true})).kind,"changed");
 assert.equal(progress.finishIteration().withoutProgress,0);
 assert.equal((await progress.record({...action,before:100},{items:[record("old-page","action_result",90)]},{ok:true})).kind,"changed");
});

test("Experience exposes its stored material distinction without removing telemetry",async()=>{
 const db=new DatabaseSync(":memory:");
 try{
   db.exec(`CREATE TABLE experience_stream(sequence INTEGER PRIMARY KEY,id TEXT,kind TEXT,wake INTEGER,iteration INTEGER,causal_id TEXT,
     origin TEXT,at INTEGER,material INTEGER,expires_at INTEGER,detail_until INTEGER,detail TEXT,compact TEXT,source_ref TEXT)`);
   const now=Date.now();
   const insert=db.prepare("INSERT INTO experience_stream(sequence,id,kind,material,expires_at,detail_until,compact) VALUES(?,?,?,?,?,?,?)");
   insert.run(1,"owner-input","input_accepted",1,now+60000,now,"{}");
   insert.run(2,"technical-read","action_attempt",0,now+60000,now,"{}");
   const host={env:{MEMORY_DB:{prepare:sql=>({bind:(...args)=>({all:async()=>({results:db.prepare(sql).all(...args)})})})}},experienceDialog:()=>null};
   assert.deepEqual((await readExperience(host)).items.map(item=>[item.id,item.material]),[["technical-read",false],["owner-input",true]]);
   assert.deepEqual((await readExperience(host,{material:true})).items.map(item=>item.id),["owner-input"]);
   assert.deepEqual((await readExperience(host,{material:false})).items.map(item=>item.id),["technical-read"]);
 }finally{db.close();}
});

test("secret and storage metadata reads and duplicate mutations have durable outcome semantics",async()=>{
 const progress=createProgress({}, {scope:"same-intent"});
 const read={action:"secret",op:"describe",id:"origin-bound-handle"},description={value:{origin:"https://example.test",status:"stored"}};
 assert.equal((await progress.record(read,description,{ok:true})).kind,"changed");
 progress.finishIteration();
 assert.equal((await progress.record(read,description,{ok:true})).kind,"unchanged");
 assert.equal(progress.finishIteration().withoutProgress,1);
 assert.ok(isObservation({action:"storage",service:"drive",op:"api",path:"files/fixture?alt=media"}));
 const create={action:"storage",service:"drive",op:"api",method:"POST",path:"files",body:{name:"A"}};
 assert.equal((await progress.record(create,{value:{status:200,data:{id:"first"}}},{ok:true})).kind,"effect");
 assert.equal(progress.finishIteration().withoutProgress,0);
 assert.equal((await progress.record(create,{value:{status:200,data:{id:"duplicate"}}},{ok:true})).kind,"repeated_effect");
 assert.equal(progress.finishIteration().withoutProgress,1);
});

test("the initiating event and pending references survive large histories and repeated results",()=>{
 const messages=Array.from({length:4},(_,i)=>({id:i+1,inputId:`telegram:${i+1}`,role:"owner",
   text:i===3?"Write something in your journal when ready.":"Long pending message ".repeat(115),
   delivery:{state:i===3?"new":"pending"},observedAt:i+1}));
 const events=currentEvents(messages);
 const note="Continue the journal entry after checking a previously missing README.";
 const receipts=Array.from({length:18},(_,i)=>({actionId:`62:${i+1}:0`,iteration:i+1,index:0,action:"github",
   state:"failed",result:{status:404},observation:{kind:i===0?"known_failure":"reused"}}));
 receipts[2]={actionId:"62:3:0",iteration:3,index:0,action:"reply",state:"confirmed",delivered:{text:"I am considering it."}};
 const built=buildContext({job:{messages,segment:{index:2,triggerEventIds:["telegram:4"]},sequence:62},iteration:19,
   events,decisions:[],receipts,history:[],memories:[],system:"Prompt. ".repeat(1200),
   candidate:{provider:"cloudflare"},progress:{withoutProgress:15,repeatedReads:17,workingNote:note}});
 const {currentInput:situation,situation:present,work,workingNote}=JSON.parse(built.encoded);
 assert.ok(built.inputBytes<=built.maxRequestBytes);
 assert.deepEqual(built.visibleInputIds,messages.map(message=>message.inputId));
 assert.equal(situation.newEvents[0].text,messages[3].text);
 assert.equal(workingNote,note);
 assert.equal(work.progress.repeatedReads,17);
 assert.ok(work.receipts.some(receipt=>receipt.action==="reply"&&receipt.delivered.text==="I am considering it."));
 assert.ok(work.receipts.filter(receipt=>receipt.observation?.kind==="reused").length<=1);
 assert.equal(present.segment.index,2);
 assert.equal(situation.pendingEvents.length,3);
 assert.ok(situation.pendingEvents.every(event=>event.text||event.textRef));
 assert.ok(built.quietEligibleInputIds.includes("telegram:4"));
});

test("inspection and catalog reads are observations and self-referential work listings do not advance",async()=>{
 const p=createProgress({},{wake:8});
 for(const d of [{action:"worker",op:"source"},{action:"worker",op:"versions"},{action:"model",provider:"subscription",model:"list"},
   {action:"help",op:"status"},{action:"backup",op:"inspect"},{action:"api",path:"/",handle:"local"}]){
   assert.ok(isObservation(d));
   assert.equal(readKey(d),null);
 }
 for(const d of [{action:"worker",op:"deploy"},{action:"api",profile:"configured"},
   {action:"api",capture:{id:"local"}},{action:"model",provider:"subscription",model:"consult"}])assert.equal(isObservation(d),false);
 const list={action:"work",op:"list"};
 const items=[{id:"7:4:2",action:"reply",wake:7,state:"confirmed"}];
 assert.equal((await p.record(list,{items},{ok:true})).kind,"changed");
 for(let i=1;i<=5;i++){
   items.unshift({id:"8:"+i+":0",wake:8,action:"work",state:"dispatching"});
   assert.equal((await p.record(list,{items},{ok:true})).kind,"unchanged");
 }
});

test("decay, ranking and export checksums are independent of revisions, edges and provenance",async()=>{
 const p=createProgress();
 for(const op of ["read","inspect","export"]){
   const record=(strength,revision)=>{
     const memory={id:"m",text:"A note",strength,revision,strengthAnchor:{value:1}};
     return p.record({action:"memory",op},op==="export"?{memories:[memory],sha256:"hash"+strength}:{memory},{ok:true});
   };
   assert.equal((await record(1,1)).kind,"changed");
   assert.equal((await record(.8,1)).kind,"unchanged");
   assert.equal((await record(.7,2)).kind,"changed");
 }
});

test("a lost bridge response never proves that an attempted write failed",()=>{
 for(const error of ["bridge_unavailable","broker_transport","unavailable","broker_http"])
   assert.equal(dispatchState("storage","failed",error),"uncertain");
 assert.equal(dispatchState("storage","failed","read_unavailable",503),"failed");
 assert.equal(dispatchState("storage","failed","bad_operation",400),"failed");
 assert.ok(isObservation({action:"secret",op:"use",method:"HEAD"}));
 assert.equal(isObservation({action:"secret",op:"revoke",method:"GET"}),false);
});
