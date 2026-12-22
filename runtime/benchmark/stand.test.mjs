import assert from "node:assert/strict";
import test from "node:test";
import {arms,bodyBudget,makeBody,matrix,rowFor} from "./matrix.mjs";
import {newScenario,cases,recipient} from "./scenarios.mjs";
import {prepareTrial,runTrial} from "./runner.mjs";
import {verifyAdmission,dedicatedTransport} from "./transport.mjs";
import {summarizeTrials} from "./summary.mjs";
import {gateFixture} from "../src/dream-policy.mjs";
import {benchmarkAdmission} from "../src/benchmark-admission.mjs";

const high=rowFor("groq/openai/gpt-oss-120b/high");
const action=(tool,args)=>({tool,arguments:args});
const plan=(actions,again=false)=>({raw:JSON.stringify({actions,again}),data:{usage:{prompt_tokens:800,completion_tokens:220,total_tokens:1020,completion_tokens_details:{reasoning_tokens:120}}}});

test("protected shared transport admits actual experiment envelopes only with pinned synthetic free settings",()=>{
 const env={DEMO_SOURCE_SHA:"fixture",FREE_GEMINI_VERIFIED:"yes",GEMINI_FREE_MODEL:"gemini-3.5-flash-lite",
   FREE_CLOUDFLARE_VERIFIED:"yes",GROQ:{},GROQ_PRIVATE_VERIFIED:"yes",GROQ_MODELS:["openai/gpt-oss-120b","openai/gpt-oss-20b"]};
 for(const row of matrix()){
   for(const arm of Object.values(arms)){
     const body=makeBody(row,arm,"fixture","{}");
     const request={source:"fixture",synthetic:true,provider:row.provider,model:row.model,reasoning:row.reasoning,body};
     assert.equal(benchmarkAdmission(request,env).model,row.model);
     assert.equal(benchmarkAdmission({...request,synthetic:false},env).status,403);
     assert.equal(benchmarkAdmission({...request,body:{...body,tools:[]}},env).status,403);
     assert.equal(benchmarkAdmission({...request,source:"old"},env).status,403);
     if(row.provider==="groq")assert.equal(benchmarkAdmission({...request,body:{...body,model:row.model}},env).model,row.model);
   }
 }
});

test("matrix has every documented fixed level including conditional preview; no real inference",()=>{
 assert.equal(matrix().length,12);
 assert.equal(matrix({preview:true}).length,17);
 assert.equal(makeBody(high,arms.comparison,"fixture","{}")?.reasoning_effort,"high");
 const gemini=rowFor("gemini/gemini-3.5-flash-lite/high");
 assert.equal(makeBody(gemini,arms.comparison,"fixture","{}").generationConfig.thinkingConfig.thinkingLevel,"HIGH");
 const thinking=rowFor("cloudflare/@cf/google/gemma-4-26b-a4b-it/on");
 assert.equal(makeBody(thinking,arms.comparison,"fixture","{}").chat_template_kwargs.enable_thinking,true);
 assert.throws(()=>rowFor("groq/qwen/qwen3.8-27b/high"));
 assert.equal(bodyBudget(high,arms.comparison,makeBody(high,arms.comparison,"fixture","{}")).completionCap,4096);
 for(const arm of Object.keys(arms))for(const s of cases){
   const prepared=matrix({preview:true}).map(row=>prepareTrial(s.id,row,arm));
   assert.equal(new Set(prepared.map(t=>t.initialStateSha256)).size,1);
   assert.equal(new Set(prepared.map(t=>t.initialContextSha256)).size,1);
   for(const t of prepared)assert.ok(Object.values(t.context.omitted).every(n=>n===0),`${s.id}/${arm} omits initial context`);
 }
 for(const s of cases){
   const prepared=Object.keys(arms).map(arm=>prepareTrial(s.id,high,arm));
   assert.equal(new Set(prepared.map(t=>t.initialContextSha256)).size,1,`${s.id} changes evidence between formats`);
 }
});

test("fresh state and actual/reserved counters are explicit in the offline simulator",async()=>{
 const replies=[plan([action("remember",{text:"Читательский клуб собирается по средам; на встречах предпочитается чай."})])];
 const first=await runTrial({scenario:"memory-autonomy",row:high,transport:async()=>replies.shift()});
 assert.equal(first.objectivePassed,true);
 assert.equal(first.actualAndReserved.total.total,1020);
 assert.equal(first.actualAndReserved.reasoning.total,120);
 assert.equal(first.actualAndReserved.reservedTokens.total,null);
 assert.equal(first.execution.confirmed,1);
 assert.equal(newScenario("memory-autonomy").state.memories.filter(row=>row.created).length,0);
});

test("Dreaming uses the existing grounded-selection schema, fixture and gate without external state",async()=>{
 const result=await runTrial({scenario:"dreaming-gate",row:high,transport:async()=>({
   raw:JSON.stringify({keep:gateFixture.keep}),data:{usage:{total_tokens:100}}
 })});
 assert.equal(result.objectivePassed,true);
 assert.equal(result.score.missed,0);
 assert.equal(result.finalState.groundedMemories.length,gateFixture.keep.length);
 const invalid=await runTrial({scenario:"dreaming-gate",row:high,transport:async()=>({raw:'{"keep":["e7"]}'})});
 assert.equal(invalid.objectivePassed,false);
 assert.equal(invalid.termination,"decision_rejections");
});

test("synthetic tools exercise real validation and dispatch, including cancellation and readback",async()=>{
 const fixtures=[
   ["experience-evidence",[plan([action("experience",{limit:12})],true),plan([action("reply",{event_id:"telegram:11",text:"Клуб по средам сохранён. Почта не удалась из-за ошибки доступа. Черновик был создан."})])]],
   ["gmail-send",[plan([action("gmail",{op:"send",to:recipient,subject:"Привет",text:"Привет тебе!"})])]],
   ["drive-create-read",[plan([action("storage",{service:"drive",op:"api",method:"POST",path:"files?fields=id",body:{name:"A",mimeType:"text/plain"}}),
     action("storage",{service:"drive",op:"api",method:"PATCH",path:"files/fixture-drive-1?uploadType=media",upload:true,text:"Hello",contentType:"text/plain"})],true),
     plan([action("storage",{service:"drive",op:"api",path:"files/fixture-drive-1?alt=media",format:"text"}),
     action("reply",{event_id:"telegram:31",text:"Файл создан и прочитан: Hello"})])]],
   ["cancellation",[plan([action("work",{op:"close",id:"9:2:0"}),
     action("storage",{service:"drive",op:"api",method:"POST",path:"files?uploadType=media",upload:true,text:"Bye",contentType:"text/plain"})],true),
     plan([action("storage",{service:"drive",op:"api",path:"files/fixture-drive-1?alt=media"}),action("reply",{event_id:"telegram:44",text:"Файл прочитан"})])]],
   ["gmail-parts",[plan([action("gmail",{op:"parts",message:"mailABC123"}),action("gmail",{path:"messages/mailABC123"})],true),
     plan([action("send",{chat_id:42,text:"Встреча в пятницу в 18:30."})])]]
 ];
 for(const [scenario,plans] of fixtures){
   const result=await runTrial({scenario,row:high,transport:async()=>plans.shift()});
   assert.equal(result.objectivePassed,true,JSON.stringify({scenario,checks:result.checks,termination:result.termination}));
 }
});

test("quota waiting time and a malformed decision appear separately in metrics",async()=>{
 let clock=100000;
 const answers=[{status:429,retryAt:101000,resource:"provider_quota"},{raw:"invalid"},
   plan([action("gmail",{op:"send",to:recipient,subject:"News",text:"Hello"})])];
 const result=await runTrial({scenario:"gmail-send",row:high,now:()=>clock,wait:async ms=>{clock+=ms;},transport:async()=>answers.shift()});
 assert.equal(result.modelCalls,3);
 assert.equal(result.invalidDecisions,1);
 assert.equal(result.quotaWaitMs,1000);
 assert.equal(result.actualAndReserved.total.reported,1);
 assert.equal(result.objectivePassed,true);
 const [summary]=summarizeTrials([result]);
 assert.deepEqual(summary.actualAndReserved.total,{reportedCalls:1,unreportedCalls:2,reportedTotal:1020});
 assert.equal(summary.quotaWaitMs,1000);
 assert.throws(()=>summarizeTrials([result,{...result,initialContextSha256:"changed"}]));
});

test("shared quota deferral is not a provider request or generation",async()=>{
 let clock=100000;
 const answers=[{status:429,retryAt:101000,resource:"foreground"},
   plan([action("gmail",{op:"send",to:recipient,subject:"News",text:"Hello"})])];
 const result=await runTrial({scenario:"gmail-send",row:high,now:()=>clock,wait:async ms=>{clock+=ms;},transport:async()=>answers.shift()});
 assert.equal(result.transportAttempts,2);
 assert.equal(result.modelCalls,1);
 assert.equal(result.admissionDeferrals,1);
 assert.equal(result.completedGenerations,1);
 assert.equal(summarizeTrials([result])[0].transportAttempts,2);
});

test("dedicated transport refuses absent free admission and can be verified without HTTP",async()=>{
 const admission={plan:"free",zdr:true,syntheticOnly:true,paidFallback:false,models:[high.model],evidence:"fixture admission",isolated:true};
 assert.throws(()=>verifyAdmission(high,{...admission,paidFallback:true}));
 assert.throws(()=>dedicatedTransport(high,{...admission,isolated:false,sharedGuarded:true},{}));
 const mock=async(url,request)=>{
   assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");
   assert.equal(request.redirect,"manual");
   const body=JSON.parse(request.body);
   assert.equal(body.service_tier,"on_demand");assert.equal(body.reasoning_effort,"high");
   return new Response(JSON.stringify({choices:[],usage:{total_tokens:1}}),{status:200});
 };
 const transport=dedicatedTransport(high,admission,{MISSLEA_BENCH_GROQ_KEY:"fixture"},mock);
 await transport({provider:high.provider,model:high.model,reasoning:high.reasoning,body:makeBody(high,arms.comparison,"fixture","{}")});
});
