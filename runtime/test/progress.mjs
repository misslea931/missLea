import assert from "node:assert/strict";
import test from "node:test";
import {buildContext,currentEvents} from "../src/context-builder.mjs";
import {createProgress,isContinuityRead,isObservation,readKey} from "../src/progress.mjs";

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
 const {situation,work}=JSON.parse(built.encoded);
 assert.ok(built.inputBytes<=built.maxRequestBytes);
 assert.deepEqual(built.visibleInputIds,messages.map(message=>message.inputId));
 assert.equal(situation.newEvents[0].text,messages[3].text);
 assert.equal(work.progress.workingNote,note);
 assert.equal(work.progress.repeatedReads,17);
 assert.ok(work.receipts.some(receipt=>receipt.action==="reply"&&receipt.delivered.text==="I am considering it."));
 assert.ok(work.receipts.filter(receipt=>receipt.observation?.kind==="reused").length<=1);
 assert.equal(situation.segment.index,2);
 assert.ok(situation.pendingEvents.some(event=>event.detailsOmitted));
 assert.ok(built.quietEligibleInputIds.includes("telegram:4"));
});
