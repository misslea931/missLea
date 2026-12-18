import assert from "node:assert/strict";
import test from "node:test";
import {buildContext,contextCoverage,currentEvents,decisionReferences,receiptReference} from "../src/context-builder.mjs";
import {decisionProfile,decisionRequest,readDecision,wireInstruction} from "../src/decision-protocol.mjs";
import {toolContractInstruction} from "../src/tool-contract.mjs";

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
 assert.equal(context.work.progress.workingNote,note);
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
