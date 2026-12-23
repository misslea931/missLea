import assert from "node:assert/strict";
import test from "node:test";
import {buildContext,contextCoverage,currentEvents,decisionReferences,receiptReference} from "../src/context-builder.mjs";
import {decisionProfile,decisionRequest,readDecision,wireInstruction} from "../src/decision-protocol.mjs";
import {toolContractInstruction} from "../src/tool-contract.mjs";
import {currentCognitiveSnapshot} from "../src/cognitive-view.mjs";

const systemPrefix="Current work and remembered context. Keep all tool references explicit.\n"+toolContractInstruction();
const evidenceSystem=systemPrefix+wireInstruction("json");
const note="Read the exact previous records and decide which work is still open.";
const sharedInput={
 job:{sequence:92,segment:{index:13},openWork:[{ordinal:4,inputId:"telegram:38",workState:"held",preview:"An earlier related task"}],
   carry:{receipts:[{id:"91:1:0",action:"event",state:"uncertain",privateArguments:true,arguments:{id:"external:mail:fixture"}}],decisions:[]}},
 iteration:37,
 events:currentEvents([{id:38,inputId:"telegram:38",role:"owner",text:"Continue the pending task.",delivery:{state:"pending"}}]),
 history:Array.from({length:24},(_,i)=>({dialogSeq:i+1,inputId:`telegram:${i+1}`,role:i%2?"lea":"owner",
   workOpen:i===0,text:`Dialogue ${i}: `+"Independent retained evidence from our earlier conversation. ".repeat(12)})),
 memories:Array.from({length:9},(_,i)=>({id:`memory-${i}`,revision:1,text:`Memory ${i}: `+"A grounded fact. ".repeat(24)})),
 decisions:[{iteration:36,actions:[{actionId:"92:36:0",action:"inventory",op:undefined}]}],
 receipts:[{actionId:"92:36:0",iteration:36,index:0,action:"inventory",state:"confirmed",result:{tools:["memory","event","storage"]}}],
 progress:{workingNote:note,repeatedEffects:3,communicationContinuations:1,selfObservations:2,
   recentEffects:[{action:"reply",kind:"repeated",text:"not a needed diagnostic field"}]}
};

function build(route,mode,{contextBytes,repair,fixture=sharedInput,restrictedContext=false}={}){
 const system=systemPrefix+wireInstruction(mode,repair);
 const serializeRequest=encoded=>decisionRequest(route,mode,system,encoded,undefined,decisionProfile(route,mode));
 return buildContext({...fixture,system,evidenceSystem,restrictedContext,candidate:{provider:route,contextBytes},serializeRequest});
}

test("#92 decision 37: compatible routes and formats select identical evidence",()=>{
 const baseline=build("cloudflare","json");
 const context=JSON.parse(baseline.encoded);
 const coverage=contextCoverage(baseline.encoded);
 assert.ok(coverage.history.length>3);
 assert.ok(coverage.memories.length>1);
 assert.equal(context.workingNote,note);
 assert.equal(context.work.openInputs[0].preview,"An earlier related task");
 assert.equal(context.work.progress.repeatedEffects,3);
 assert.equal(context.work.progress.communicationContinuations,1);
 assert.equal(context.work.progress.selfObservations,2);
 assert.equal(context.work.progress.recentEffects[0].text,undefined);
 assert.equal(context.work.previous.actions[0].arguments,undefined);
 assert.ok(!baseline.encoded.includes("external:mail:fixture"));
 for(const route of ["cloudflare","groq","gemini"])for(const mode of ["json","native","structured"]){
   const replay=build(route,mode,{repair:{reason:"invalid_action",tool:"memory",issue:{path:"actions[0].arguments.id",code:"use_memory_id"}}});
   assert.equal(replay.encoded,baseline.encoded,`${route}/${mode}`);
   assert.deepEqual(contextCoverage(replay.encoded),coverage);
   assert.equal(replay.capacityLimited,false);
   assert.ok(replay.inputBytes<=replay.maxRequestBytes);
   if(route==="groq")assert.ok(replay.inputBytes<=32000);
 }
});

test("an explicit measured request cap remains authoritative and reports capacity loss",()=>{
 const ordinary=build("groq","structured");
 const capped=build("groq","structured",{contextBytes:18000});
 assert.equal(capped.maxRequestBytes,18000-768);
 assert.ok(capped.inputBytes<=capped.maxRequestBytes);
 assert.equal(capped.capacityLimited,true);
 assert.ok(capped.evidenceCeiling<ordinary.evidenceCeiling);
 // A smaller wire schema under the same observed limit can retain more evidence.
 const json=build("groq","json",{contextBytes:18000});
 assert.ok(json.evidenceCeiling>capped.evidenceCeiling);
 assert.ok(json.inputBytes<=json.maxRequestBytes);
});

test("current observations precede optional history while input, working note and work evidence survive",()=>{
 const asOf=100000;
 const rows=[
   {id:"build",facet:"self",key:"build",value:"revision-21",source:"host"},
   {id:"receipt",facet:"past",key:"last-result",value:"confirmed",source:"receipt"},
   {id:"pending",facet:"present",key:"open",value:"0",source:"host"},
   {id:"world",facet:"world",key:"coverage",value:"remote state not read",source:"sensor"},
   {id:"grant",facet:"access",key:"consultation",value:"scope not admitted",source:"grant"}
 ].map(row=>({...row,at:asOf,seen:asOf,scope:"runtime"}));
 const cognitiveSnapshot=currentCognitiveSnapshot(rows,{asOf,scope:"runtime",revision:1});
 assert.ok(cognitiveSnapshot);
 const fixture={...sharedInput,history:sharedInput.history.slice(0,2),memories:sharedInput.memories.slice(0,1)};
 for(const route of ["cloudflare","groq","gemini"])for(const mode of ["json","structured","native"]){
   const base=build(route,mode,{fixture});
   const integrated=build(route,mode,{fixture:{...fixture,cognitiveSnapshot,cognitiveExpected:true}});
   const context=JSON.parse(integrated.encoded);
   assert.equal(context.observations.asOf,asOf);
   assert.equal(context.observations.records.length,5);
   assert.equal(context.observations.omitted,0);
   assert.equal(contextCoverage(integrated.encoded).observations.records,5);
   delete context.observations;
   assert.deepEqual(context,JSON.parse(base.encoded));
   assert.ok(integrated.inputBytes<=integrated.maxRequestBytes);
 }
 for(const cap of [8000,10000,15000,18000,24000]){
   const base=build("groq","json",{contextBytes:cap,fixture:sharedInput});
   const integrated=build("groq","json",{contextBytes:cap,
     fixture:{...sharedInput,cognitiveSnapshot,cognitiveExpected:true}});
   const context=JSON.parse(integrated.encoded);
   const original=JSON.parse(base.encoded);
   assert.deepEqual(context.situation,original.situation);
   assert.deepEqual(context.work,original.work);
   assert.deepEqual(context.currentInput,original.currentInput);
   assert.equal(context.workingNote,original.workingNote);
   assert.equal(context.history.pastDialogue.length+context.history.omitted,sharedInput.history.length);
   if(cap>=18000){
     assert.equal(context.observations.records.length,5);
     assert.equal(context.memory.recollections[0].id,original.memory.recollections[0].id);
     assert.ok(context.history.pastDialogue.some(x=>x.dialogSeq===24));
   }
   // A cap below the baseline framing is already rejected by Agent Core.
   // The supplemental view cannot worsen or conceal that rejection.
   if(base.inputBytes>base.maxRequestBytes)assert.equal(integrated.inputBytes,base.inputBytes);
   else assert.ok(integrated.inputBytes<=integrated.maxRequestBytes);
 }
 const missing=build("cloudflare","json",{fixture:{...fixture,cognitiveExpected:true}});
 assert.deepEqual(JSON.parse(missing.encoded).observations,{unavailable:true});
});

test("open related work keeps all fitting IDs before selecting preview text",()=>{
 const openWork=Array.from({length:12},(_,i)=>({inputId:`telegram:${100+i}`,workState:"held",
   replyStatus:"confirmed",receivedAt:i+10,preview:"Earlier open work. ".repeat(12),previewTruncated:1}));
 const fixture={...sharedInput,job:{...sharedInput.job,openWork,openWorkBefore:80}};
 const built=build("groq","structured",{fixture});
 const context=JSON.parse(built.encoded);
 assert.deepEqual(context.work.openInputs.map(row=>row.inputId),openWork.map(row=>row.inputId));
 assert.equal(context.work.openInputsOmitted,0);
 assert.equal(context.work.openInputsBefore,80);
 assert.ok(context.work.openInputs.some(row=>row.previewOmitted===true));
 assert.deepEqual(context.work.openInputs.at(-1).read,{tool:"event",op:"read",id:"telegram:111"});
 assert.equal(build("cloudflare","json",{fixture}).encoded,built.encoded);
});

test("#92 memory search context preserves record IDs when the result becomes a work reference",()=>{
 const result={matches:Array.from({length:3},(_,i)=>({id:`record-${i}`,revision:1,text:"Long text ".repeat(5000)}))};
 const search={actionId:"92:23:0",iteration:23,index:0,action:"memory",operation:"search",state:"confirmed",result};
 const fixture={...sharedInput,iteration:24,receipts:[search],decisions:[]};
 const a=build("cloudflare","json",{fixture});
 const b=build("groq","structured",{fixture});
 assert.equal(a.encoded,b.encoded);
 const receipt=JSON.parse(a.encoded).work.receipts.find(row=>row.actionId===search.actionId);
 assert.equal(receipt.result,undefined);
 assert.deepEqual(receipt.read,{tool:"work",op:"read",id:"92:23:0"});
 assert.deepEqual(receipt.memoryMatches.map(row=>row.id),["record-0","record-1","record-2"]);
 assert.deepEqual(receipt.memoryMatches[0].read,{tool:"memory",op:"read",id:"record-0"});
 assert.deepEqual(receiptReference(search).memoryMatches,receipt.memoryMatches);
 const references=decisionReferences(a.encoded);
 const plan=id=>({raw:JSON.stringify({actions:[{tool:"memory",arguments:{op:"read",id}}]})});
 assert.deepEqual(readDecision("structured","groq",plan("92:23:0"),undefined,references).issue,
   {path:"actions[0].arguments.id",code:"use_memory_id"});
 assert.equal(readDecision("structured","groq",plan("record-0"),undefined,references).plan.actions[0].id,"record-0");
 const legacy={...references,memories:new Set([...references.memories,"92:23:0"])};
 assert.ok(readDecision("structured","groq",plan("92:23:0"),undefined,legacy).plan);
 assert.ok(readDecision("structured","groq",plan("12:34:56"),undefined,references).plan);
});

test("subscription evidence covers a multilingual owner window before optional held previews",()=>{
 const asOf=1797814502579;
 const rows=Array.from({length:18},(_,i)=>({id:"r:"+i,facet:"present",key:"field"+i,at:asOf,seen:asOf,scope:"runtime",
   source:"host",value:JSON.stringify({name:"local-"+i,description:"Observed host capability. ".repeat(6)})}));
 const fixture={...sharedInput,
   job:{...sharedInput.job,subscriptionMode:"foreground",openWork:Array.from({length:12},(_,i)=>({
     inputId:"telegram:"+(i+100),workState:"held",preview:i+" "+"ab".repeat(115)}))},
   history:sharedInput.history.slice(0,23).map((row,i)=>({...row,text:i+" "+("\u041b\u0435\u044f \ud83c\udf19 ".repeat(72))})),
   memories:sharedInput.memories.slice(0,8),
   cognitiveSnapshot:currentCognitiveSnapshot(rows,{asOf,scope:"runtime",revision:1})};
 const small=build("subscription","json",{fixture,contextBytes:24000});
 const full=build("subscription","json",{fixture});
 assert.equal(small.maxRequestBytes,24000);
 assert.ok(small.omitted.history>0);
 assert.equal(full.maxRequestBytes,64000);
 assert.ok(full.inputBytes>23232&&full.inputBytes<=full.maxRequestBytes);
 const c=contextCoverage(full.encoded);
 assert.equal(c.observations.records,18);
 assert.equal(c.history.filter(x=>x.coverage==="text").length,23);
 assert.equal(c.memories.filter(x=>x.coverage==="text").length,8);
 assert.equal(c.openInputs.length,12);
 assert.ok(c.openInputs.some(x=>x.preview));
 assert.deepEqual(c.inputs,contextCoverage(small.encoded).inputs);
 assert.ok(c.workingNote);
 assert.ok(Buffer.byteLength(evidenceSystem+full.encoded)<=64000);
 const pressure=build("subscription","json",{fixture:{...fixture,history:fixture.history.map(x=>({...x,text:x.text.repeat(4)}))}});
 assert.ok(pressure.inputBytes<=pressure.maxRequestBytes);
 assert.ok(pressure.omitted.history>0||pressure.fidelity.historyReferences>0);
 assert.equal(contextCoverage(pressure.encoded).observations.records,18);
 assert.ok(contextCoverage(pressure.encoded).history.length>0);
 assert.ok(contextCoverage(pressure.encoded).memories.length>0);
 assert.equal(build("cloudflare","json",{fixture}).maxRequestBytes,23232);
});


test("chronology, final presentation and optional recall are distinct under pressure",()=>{
 const asOf=1700000000000;
 const snap=currentCognitiveSnapshot([{id:"clock",scope:"runtime",at:asOf,seen:asOf,facet:"present",source:"host",key:"clock",value:"now"}],
   {asOf,scope:"runtime",revision:1});
 snap.world={asOf,cards:[],coverage:"Cache empty"};
 snap.recentExperience=[{wake:91,sequence:74,kind:"perception",title:"Whales"},{wake:91,sequence:76,kind:"wake_finished",status:"acted"}];
 const fixture={...sharedInput,iteration:1,job:{...sharedInput.job,subscriptionOnly:true,subscriptionMode:"wake"},
   cognitiveSnapshot:snap,memories:[{id:"old",revision:2,text:"Ships...",partial:true,fidelity:"fragment",via:"association"},
     {id:"unexpected",revision:1,text:"An unrelated recollection. ".repeat(1200),via:"spontaneous"}]};
 const full=build("subscription","json",{fixture,contextBytes:100000});
 const tight=build("subscription","json",{fixture,contextBytes:20000});
 for(const p of [full,tight]){
   const c=JSON.parse(p.encoded);
   assert.deepEqual(Object.keys(c),["history","work","memory","situation","world","observations","workingNote","currentInput"]);
   assert.deepEqual(c.history.recentExperience,snap.recentExperience);
   assert.equal(c.observations.records.length,1);
   assert.equal(c.workingNote,note);
   assert.equal(c.currentInput.pendingEvents[0].text,sharedInput.events[0].text);
   assert.equal(c.memory.recollections[0].text,"Ships...");
   assert.equal(c.memory.recollections[0].fidelity,"fragment");
   assert.ok(p.inputBytes<=p.maxRequestBytes);
 }
 assert.equal(JSON.parse(full.encoded).memory.recollections[1].via,"spontaneous");
 assert.equal(JSON.parse(tight.encoded).memory.recollections.length,1);
 const crowded=JSON.parse(build("subscription","json",{contextBytes:20000,fixture:{...fixture,
   job:{...fixture.job,openWork:Array.from({length:200},(_,i)=>({inputId:"event:"+i,workState:"held"}))}}}).encoded);
 assert.ok(crowded.work.openInputsOmitted>0);
 assert.ok(crowded.world&&crowded.observations.records.length);
 assert.equal(crowded.memory.recollections[0].text,"Ships...");
 assert.equal(crowded.currentInput.pendingEvents[0].text,sharedInput.events[0].text);
 const quiet=JSON.parse(build("subscription","json",{fixture:{...fixture,events:[],history:[],progress:{}}}).encoded);
 assert.equal(quiet.currentInput,undefined);
 assert.ok(quiet.world&&quiet.history.recentExperience&&quiet.observations);
});
