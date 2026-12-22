import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {registerHooks} from "node:module";
import {setupArchive,readArchive,append,purge,ttl,scrub,recorder} from "../src/trace.mjs";
import {buildContext,currentEvents,historyContext,requestBody} from "../src/context-builder.mjs";
import {decisionRequest,readDecision,decisionProbe} from "../src/decision-protocol.mjs";

const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==="cloudflare:workers")return {shortCircuit:true,url:"data:text/javascript,export class WorkerEntrypoint{}"};
 return next(specifier,context);
}});
const {think,decode,success,execute}=await import("../src/agent.mjs");
hook.deregister();

test("journal publishes exact text with revision checks and can remove a published entry",async()=>{
 let bytes=Buffer.from('{"version":1,"entries":[]}'),sha="a".repeat(40),writes=0,stale=false;
 const endpoint="/repos/misslea931/misslea931.github.io/contents/entries.json";
 const env={TOOLS:{fetch:async (url,init)=>{
   assert.equal(url,"https://broker.internal/");
   const d=JSON.parse(init.body);
   assert.equal(d.action,"github");
   if(d.method==="GET"){
     assert.equal(d.path,endpoint+"?ref=journal");
     return Response.json({value:{status:200,data:{sha,encoding:"base64",content:bytes.toString("base64")}}});
   }
   assert.equal(d.path,endpoint);
   assert.equal(d.body.branch,"journal");
   assert.equal(d.body.sha,sha);
   if(stale)return Response.json({value:{status:409}});
   bytes=Buffer.from(d.body.content,"base64");
   sha=(++writes).toString(16).padStart(40,"0");
   return Response.json({value:{status:200,data:sha}});
 }}};
 const command=(op,args={})=>({...args,action:"journal",op});
 const action=(op,args)=>execute(env,{},command(op,args));
 const draft={id:"fixture",title:"A private test fixture",text:"First line\n\nSecond line \\ & <tag> \u2014 \u041f\u0440\u0438\u0432\u0435\u0442"};
 assert.equal(decode({actions:[command("create",draft)]}).plan.actions.length,1);
 assert.equal(decode({actions:[command("delete",{id:draft.id})]}).reason,"invalid_action");
 const first=await action("create",draft);
 assert.equal(first.revision,1);
 assert.equal((await action("create",draft)).revision,1);
 assert.equal(writes,1);
 assert.equal((await action("read",{id:draft.id})).entry.text,draft.text);
 assert.equal((await action("list")).entries[0].text,undefined);
 stale=true;
 assert.equal((await action("edit",{id:draft.id,revision:1,text:"Replacement"})).error,"journal_conflict");
 stale=false;
 assert.equal((await action("edit",{id:draft.id,revision:1,text:"Replacement"})).revision,2);
 assert.equal((await action("delete",{id:draft.id,revision:1})).error,"journal_conflict");
 assert.deepEqual(await action("delete",{id:draft.id,revision:2}),{id:draft.id,deleted:true});
 assert.equal((await action("list")).entries.length,0);
});

test("trace redaction handles duplicate JSON, sensitive results, auth and private URLs",()=>{
 const env={TELEGRAM_BOT_TOKEN:"fixture-only-token",DEMO_ADMIN_TOKEN:"private-root"};
 const secret="would-leak";
 const text=JSON.stringify({update:{message:{text:"Hello",password:secret}},cookie:secret,
  results:[{action:"gmail",result:{value:{body:secret,status:200}}},{action:"api",result:{value:{data:secret}}}]});
 const r=scrub({context:text,raw:JSON.stringify({actions:[{action:"browser",op:"fill",text:secret}]}),
  headers:{Authorization:secret},password:secret,key:secret,api_key:secret,
  links:["https://example.test/?x="+secret,"Bearer "+secret,"private-root","fixture-only-token","OTP: 125690"]},env);
 for(const v of [secret,"125690",...Object.values(env)])assert.ok(!JSON.stringify(r).includes(v));
 assert.equal(JSON.parse(r.data.context).update.message.text,"Hello");
 assert.equal(JSON.parse(r.data.context).results[0].result.status,200);
 assert.equal(JSON.parse(r.data.raw).actions[0].action,"browser");
 assert.equal(scrub(' { "actions" : [ ] } ',env).data,' { "actions" : [ ] } ');
});

test("encrypted multi-part archive authenticates rows, refuses expired reads and cleans independently",async t=>{
 const db=new DatabaseSync(":memory:");t.after(()=>db.close());
 let alarm=null;
 const ctx={storage:{sql:{exec(q,...args){
   const rows=db.prepare(q).all(...args);
   return {one:()=>rows[0],toArray:()=>rows};
 }},getAlarm:async()=>alarm,setAlarm:async t=>{alarm=t;},transactionSync:f=>f()}};
 setupArchive(ctx.storage.sql);
 const env={DEMO_ADMIN_TOKEN:"fixture-only"},at=Date.now();
 const data=[{kind:"start",example:"private example".repeat(22000)},{kind:"agent",data:{kind:"stop"}},{kind:"finish"}];
 const expires=at+ttl;
 await append(ctx,env,46,0,expires,JSON.stringify(data));
 assert.equal(alarm,expires);
 const parts=db.prepare("SELECT sealed FROM trace_parts").all();
 assert.ok(parts.length>1);
 assert.ok(parts.every(r=>!Buffer.from(r.sealed).includes("private example")));
 const got=await readArchive(ctx,env,46);
 assert.ok(got.complete);
 assert.deepEqual(got.events,data);
 await assert.rejects(readArchive(ctx,{DEMO_ADMIN_TOKEN:"wrong"},46));
 db.exec("UPDATE trace_parts SET wake=47");
 await assert.rejects(readArchive(ctx,env,47));
 db.exec("UPDATE trace_parts SET expires=1");
 assert.equal(await readArchive(ctx,env,47),null);
 await purge(ctx);
 assert.equal(db.prepare("SELECT count(*) n FROM trace_parts").get().n,0);
});

test("trace failure cannot abort execution",async()=>{
 const writes=[];
 const note=recorder({waitUntil:p=>writes.push(p)},{FirstDemo:{getByName(){throw Error();}}},1,Date.now());
 note("start",{},true);note("finish",{},true);
 await Promise.all(writes);
});

const owner={id:8,experienceId:"owner-event",role:"owner",text:"new current request"};
async function play(raws,history=[],down=false,overrides={},messages=[],routes=[{provider:"cloudflare",decisionMode:"json"}],job={}){
 const events=[],sends=[],inputs=[],deliveries=[],journal=[];
 const io={history:async()=>history,traceEvent:async(kind,data)=>{if(down)throw Error();events.push({kind,data});},
  experienceEvent:async(kind,data)=>journal.push({kind,data}),
  model:async(provider,system,context,model,body)=>{
    inputs.push({provider,system,context,body});
    if(!raws.length)throw Error();
    const raw=raws.shift();
    return raw?.mockProviderResponse??{raw};
  },
  send:async(text,eventId,chatId)=>{
    sends.push(text);
    deliveries.push({eventId,chatId});
    return {ok:true,sent:1,receipts:[{messageId:23,dialogSeq:61,status:"confirmed",chars:text.length}]};
  }};
 const env={MEMORY_DB:{prepare(){return {all:async()=>({results:[]})};}},
 BROKER:{fetch:async()=>Response.json({value:routes})}};
 Object.assign(io,overrides);
 const result=await think(env,io,{sequence:10,now:8,messages,wake:messages.length?"telegram":"scheduled",
   privateInferenceRoutes:["cloudflare","gemini"],...job});
 return {result,inputs,sends,events,deliveries,journal};
}
test("shorthand, canonical actions, identity instruction and no implicit replay",async()=>{
 const a=await play(['{"reply":"hi","again":true}','{"actions":[]}'],[],false,{},[owner]);
 assert.deepEqual(a.sends,["hi"]);
 assert.equal(a.result.code,"acted");
 const repeated=JSON.parse(a.inputs[1].context);
 assert.equal(repeated.work.receipts[0].result.ok,true);
 assert.equal(repeated.work.receipts[0].delivered.text,"hi");
 assert.equal(repeated.situation.newEvents[0].reply.state,"served");
 assert.equal(a.events.find(e=>e.kind==="accepted").data.dispatch,"shorthand");
 assert.equal(scrub(a.inputs[0].system,{}).data,a.inputs[0].system);
 assert.equal(a.inputs[0].system.split("\n")[0],"You are Miss Lea. Decisions about your goals and actions are yours.");
 assert.ok(a.inputs[0].system.includes("Credentials are managed by the broker."));
 assert.match(a.inputs[0].system.split("\n").at(-1),/^sleep\(/);
 assert.deepEqual((await play([{action:"send",chat_id:"owner",text:"hello"}],[],true)).sends,["hello"]);
 assert.deepEqual(decode({remember:"idea"}).plan.actions,[{action:"remember",text:"idea"}]);
 for(const x of [{},{actions:[]},'{"actions":[],"again":false}']){
   const quiet=await play([x]);
   assert.equal(quiet.result.code,"no_action");
   assert.equal(quiet.result.afterMs,undefined);
   assert.deepEqual(quiet.sends,[]);
 }
});
test("paged inputs and intentions are available only in the private decision context",async()=>{
 const input={action:"event",op:"read",id:"telegram:8",offset:12};
 const work={action:"work",op:"read",id:"9:1:0",offset:12};
 const content="private exact page";
 const a=await play([{actions:[input,work],again:true},{actions:[]}],[],false,{
   readEvent:async command=>({id:command.id,eventExact:{text:content,offset:12,nextOffset:37}}),
   executionWork:async()=>({intentExact:{json:content,offset:12,nextOffset:37},item:{id:"9:1:0"}})
 },[{...owner,inputId:input.id}]);
 const context=JSON.parse(a.inputs[1].context);
 assert.deepEqual(context.work.receipts.map(row=>row.state),["confirmed","confirmed"]);
 assert.equal(context.work.receipts[0].result.eventExact.text,content);
 assert.equal(context.work.receipts[1].result.intentExact.json,content);
 assert.ok(!JSON.stringify(scrub({context:a.inputs[1].context,events:a.events},{})).includes(content));
 assert.equal(decode({...input,op:"resolve"}).reason,"invalid_action");
 assert.equal(decode({...work,offset:-1}).reason,"invalid_action");
 const isolated=await play([{actions:[work],again:true},{mockProviderResponse:{status:503}}],[],false,{
   executionWork:async()=>({intentExact:{json:content},item:{id:"9:1:0"}})
 },[],[{provider:"cloudflare",decisionMode:"json"},{provider:"gemini",decisionMode:"json"}]);
 assert.deepEqual(isolated.inputs.map(request=>request.provider),["cloudflare","cloudflare"]);
 assert.ok(isolated.events.some(event=>event.kind==="skip"&&event.data.reason==="private_policy"));
});
test("reject ambiguous or malformed batches before any side effects",async()=>{
 const send={action:"reply",text:"hello"};
 for(const x of ['{','[]','{"reply":"first","repl\\u0079":"second"}',{"reply":"hi",remember:"idea"},
   {message:"hello"},{reply:"hi",chat_id:42},{reply:" "},{actions:[],action:"send",chat_id:"owner",text:"hello"},
   {...send,chatId:42},{actions:[send,null]},{actions:[send,{reply:"hi"}]},
   {actions:[send,{action:"remember"}]},{actions:[send,{action:"bogus"}]},
   {actions:[send,{action:"sleep",minutes:1}],afterMs:0},{...send,again:"false"},{actions:[],afterMs:"null"}]){
   const a=await play([x,x],[1,2]);
   assert.equal(a.result.code,"decision_error",JSON.stringify(x));
   assert.deepEqual(a.sends,[]);
   assert.equal(a.inputs.length,2);
 }
});

test("native function and structured responses normalize only the declared decision shape",async()=>{
 const native={actions:[{tool:"history",arguments:{limit:4}},{tool:"event",arguments:{op:"read",id:"telegram:123"}},
   {tool:"memory",arguments:{op:"search",query:"paper lantern"}},{tool:"github",arguments:{path:"/contents/README.md"}},
   {tool:"journal",arguments:{op:"list"}}],again:true};
 const quiet={actions:[],again:false};
 for(const route of ["cloudflare","gemini"]){
   const requests=[];
   const verified=await decisionProbe(route,async(_,body)=>{
     requests.push(body);
     if(!body.tools)return {raw:JSON.stringify(native)};
     return route==="cloudflare"?{data:{choices:[{message:{tool_calls:[{function:{name:"submit_decision",arguments:JSON.stringify(native)}}]}}]}}:
       {data:{candidates:[{content:{parts:[{thought:true,text:"hidden"},{functionCall:{name:"submit_decision",args:native}}]}}]}};
   });
   assert.equal(verified.native,true,JSON.stringify(verified));
   assert.equal(verified.structured,true,JSON.stringify(verified));
   assert.equal(requests.length,2);
   assert.equal(route==="cloudflare"?requests[0].tool_choice.function.name:requests[0].toolConfig.functionCallingConfig.mode,
     route==="cloudflare"?"submit_decision":"ANY");
   assert.ok(route==="cloudflare"?requests[1].response_format.json_schema:requests[1].generationConfig.responseJsonSchema);
 }
 assert.equal(readDecision("json","cloudflare",{raw:{actions:[{memory:{op:"search"}}]}}).reason,"invalid_action");
 for(const args of ['{"actions":[],"actions":[{"tool":"send","arguments":{"text":"bad"}}]}',
   {actions:[{tool:"history",arguments:{action:"send",limit:1}}]}]){
   assert.ok(readDecision("native","cloudflare",{data:{tool_calls:[{name:"submit_decision",arguments:args}]}}).reason);
 }
 const calls=[{name:"submit_decision",arguments:quiet},{name:"submit_decision",arguments:native}];
 assert.equal(readDecision("native","cloudflare",{data:{tool_calls:calls}}).reason,"native_call");
});

test("a format failure can use a structured replacement without executing its rejected batch",async()=>{
 const bad={actions:[{tool:"send",arguments:{chat_id:"owner",text:"must not run"}},{tool:"github",arguments:{path:"README.md"}}]};
 const good={actions:[{tool:"reply",arguments:{text:"accepted after format repair"}}]};
 const a=await play([{mockProviderResponse:{data:{tool_calls:[{name:"submit_decision",arguments:bad}]}}},good],
   [],false,{},[owner],[{provider:"cloudflare"}]);
 assert.deepEqual(a.sends,["accepted after format repair"]);
 assert.equal(a.result.stats.structuredDecisions,1);
 assert.equal(a.result.stats.formatRejected,1);
 assert.equal(a.result.stats.formatRecovered,1);
 assert.ok(a.inputs[1].system.includes("github_rest_path"));
 assert.deepEqual(a.inputs[0].body.tool_choice,{type:"function",function:{name:"submit_decision"}});
 assert.equal(a.inputs[1].body.response_format.type,"json_schema");
 assert.match(a.inputs[1].system,/rejected before execution/);
 for(const e of a.events.filter(e=>e.kind==="context")){
   const body=a.inputs[e.data.attempt-1].body;
   assert.equal(e.data.inputBytes,Buffer.byteLength(JSON.stringify(body)));
 }
});
const segmentFixture=(limits={})=>({index:1,startedAt:Date.now(),limits:{models:8,external:12,milliseconds:60_000,...limits}});
const segmentChannel={beginSegment:async()=>true,segmentStatus:async()=>({interrupt:false}),checkpoint:async()=>true};
const jsonRoute=[{provider:"cloudflare",decisionMode:"json"}];

test("an admitted personal Gemini route still cannot receive Workspace data",async()=>{
 const gmail={id:"mail:receipt",inputId:"external:mail:receipt",kind:"gmail",source:"external",
   data:{id:"receipt",sender:"fixture@example.test"}};
 const telegram={...owner,inputId:"telegram:8"};
 const quota={mockProviderResponse:{status:429,retryAt:Date.now()+3_600_000,resource:"daily_neurons"}};
 const routes=[...jsonRoute,{provider:"gemini",decisionMode:"json"}];
 const reads=[];
 const channel={...segmentChannel,readEvent:async command=>{
   reads.push(command.id);
   return {id:command.id,eventExact:{text:"Synthetic mail notification"}};
 }};
 const feed=[quota,{actions:[{action:"event",op:"read",id:"mail:receipt"}]}];
 const denied=await play(feed.slice(),[],false,channel,[telegram,gmail],routes,{segment:segmentFixture()});
 assert.deepEqual(denied.inputs.map(input=>input.provider),["cloudflare"]);
 assert.equal(denied.result.continuationReason,"provider_budget");
 assert.deepEqual(reads,[]);
 const stillDenied=await play(feed.slice(),[],false,channel,[telegram,gmail],routes,
   {segment:segmentFixture(),privateInferenceRoutes:["cloudflare","gemini"]});
 assert.deepEqual(stillDenied.inputs.map(input=>input.provider),["cloudflare"]);
 const allowed=await play(feed.slice(1),[],false,channel,[gmail],routes,{segment:segmentFixture()});
 assert.deepEqual(allowed.inputs.map(input=>input.provider),["cloudflare"]);
 assert.equal(allowed.events.find(({kind})=>kind==="accepted").data.canonicalizedEventReads,1);
 const call=allowed.events.find(({kind})=>kind==="tool_call").data.entry;
 assert.deepEqual(call,{action:"event",op:"read",id:gmail.inputId});
 assert.deepEqual(reads,[gmail.inputId]);
 assert.equal(allowed.result.code,"acted");
});

test("a transient ready route retries before another route's daily budget reset",async()=>{
 const started=Date.now(),reset=started+3_600_000;
 const quota={mockProviderResponse:{status:429,retryAt:reset,resource:"daily_neurons"}};
 const unavailable={mockProviderResponse:{status:503}};
 const routes=[...jsonRoute,{provider:"gemini",decisionMode:"json"}];
 const checkpoint=[];
 const a=await play([quota,unavailable],[],false,{
   ...segmentChannel,checkpoint:async value=>{checkpoint.push(JSON.parse(value));return true;}
 },[owner],routes,{segment:segmentFixture()});
 assert.equal(a.result.continuationReason,"provider_unavailable");
 assert.equal(a.result.noProgress,true);
 assert.ok(a.result.resumeAt>=started+15_000&&a.result.resumeAt<=Date.now()+15_000);
 assert.equal(a.events.find(event=>event.kind==="segment_yield").data.resumeAt,a.result.resumeAt);
 assert.deepEqual(a.inputs.map(request=>request.provider),["cloudflare","gemini"]);
 assert.deepEqual(a.sends,[]);
 assert.equal(checkpoint.length,1);
 const recovered=await play([{actions:[]}],[],false,segmentChannel,[owner],routes,
   {segment:segmentFixture(),resume:checkpoint[0]});
 assert.deepEqual(recovered.inputs.map(request=>request.provider),["gemini"]);
 assert.equal(recovered.result.code,"no_action");
 assert.equal(recovered.result.continuation,undefined);
 assert.deepEqual(recovered.sends,[]);
});

test("a rejected #91-style tool decision preserves repair and switches format across segments",async()=>{
 const model="openai/gpt-oss-120b",routes=[{provider:"groq",model}];
 const settings={segment:segmentFixture(),groqModels:[model],privateInferenceRoutes:["cloudflare","groq"]};
 const claimed={...owner,inputId:"telegram:8"},checkpoint=[];
 const invalid={actions:[{tool:"gmail",arguments:{op:"send",subject:"Fixture"}}]};
 const quota={mockProviderResponse:{status:429,retryAt:Date.now()+60_000}};
 const first=await play([invalid,quota],[],false,{...segmentChannel,checkpoint:async encoded=>{checkpoint.push(JSON.parse(encoded));return true;}},[claimed],routes,settings);
 assert.equal(first.result.continuationReason,"provider_budget");
 const saved=checkpoint.at(-1),error=Object.values(saved.repairStates)[0];
 assert.equal(error.tool,"gmail");
 assert.equal(error.mode,"structured");
 assert.equal(error.count,1);
 const reset={...saved,routeWaits:{}};
 const next=await play([{actions:[]}],[],false,segmentChannel,[claimed],routes,{...settings,resume:reset});
 assert.equal(next.result.code,"no_action");
 assert.equal(next.inputs[0].body.response_format.type,"json_object");
 assert.match(next.inputs[0].system,/gmail/);
 assert.ok(next.events.some(event=>event.kind==="context"&&event.data.coverage?.inputs[0].id==="telegram:8"));
});

test("repairing a malformed tool keeps the same available evidence budget",async()=>{
 const history=Array.from({length:18},(_,index)=>({seq:index+1,role:index%2?"lea":"owner",text:`Turn ${index} ${String(index).padEnd(900,"t")}`}));
 const result=await play([{actions:[{tool:"gmail",arguments:{op:"send",subject:"Fixture"}}]},{actions:[]}],history,false,{},[owner]);
 const contexts=result.events.filter(event=>event.kind==="context").map(event=>event.data);
 assert.equal(contexts.length,2);
 assert.equal(contexts[0].evidenceCeiling,contexts[1].evidenceCeiling);
 assert.ok(contexts[1].maxRequestBytes>=contexts[0].maxRequestBytes);
 const whole=context=>context.coverage.history.filter(row=>row.coverage==="text").length;
 assert.ok(whole(contexts[0])>4);
 assert.ok(whole(contexts[1])>=whole(contexts[0])-1);
});

test("new working notes do not reset unchanged-observation progress across #91-style reads",async()=>{
 const input={...owner,inputId:"telegram:8"},checkpoints=[];
 const plans=Array.from({length:5},(_,i)=>({actions:[{tool:"event",arguments:{op:"read",id:input.inputId}}],again:true,workingNote:`Observation ${i}`}));
 const result=await play([...plans,{actions:[]}],[],false,{...segmentChannel,readEvent:async()=>({id:input.inputId,eventExact:{format:"text",text:input.text}}),
   checkpoint:async encoded=>{checkpoints.push(JSON.parse(encoded));return true;}},[input],jsonRoute,{segment:segmentFixture()});
 assert.equal(result.result.continuationReason,undefined);
 assert.ok(checkpoints.at(-1).progress.withoutProgress>=4);
 assert.equal(JSON.parse(result.inputs.at(-1).context).work.progress.workingNote,"Observation 4");
 assert.ok(!checkpoints.some(cp=>"workingNote" in cp));
});

test("external inactivity does not stop reflection or discard explicit continuation at a resource boundary",async()=>{
 const checkpoints=[];
 const channel={...segmentChannel,checkpoint:async encoded=>{checkpoints.push(JSON.parse(encoded));return true;}};
 const settings={segment:segmentFixture({models:6})};
 const steps=Array.from({length:6},()=>({actions:[],again:true}));
 const first=await play(steps.slice(),[],false,channel,[],jsonRoute,settings);
 assert.equal(first.inputs.length,6);
 assert.equal(first.result.continuationReason,"model_budget");
 assert.equal(first.result.holdReason,undefined);
 const second=await play([...steps.slice(0,5),{actions:[]}],[],false,channel,[],jsonRoute,
   {segment:segmentFixture({models:6}),resume:checkpoints.at(-1)});
 assert.equal(second.inputs.length,6);
 assert.equal(second.result.code,"no_action");
 assert.equal(second.result.continuation,undefined);
 assert.ok(checkpoints.at(-1).progress.withoutProgress>=11);
 assert.deepEqual(second.sends,[]);
});

test("repeated effects remain distinct and require independent decisions",async()=>{
 const input={...owner,inputId:"telegram:8",replyStatus:"confirmed"};
 const plans=Array.from({length:5},()=>({actions:[{tool:"reply",arguments:{event_id:input.inputId,text:"A reply."}}],again:true}));
 const result=await play([...plans,{actions:[]}],[],false,segmentChannel,[input],jsonRoute,{segment:segmentFixture()});
 assert.equal(result.sends.length,5);
 assert.equal(result.result.holdReason,undefined);
 assert.equal(JSON.parse(result.inputs.at(-1).context).work.progress.repeatedEffects,4);
});

test("Experience self-observation is not new evidence and does not end thought",async()=>{
 const input={...owner,inputId:"telegram:8"},settings={segment:segmentFixture(),scope:input.inputId};
 let calls=0;
 const plans=Array.from({length:8},()=>({actions:[{tool:"experience",arguments:{limit:20}}],again:true}));
 const result=await play(plans,[],false,{...segmentChannel,experience:async()=>({items:[
   {id:"prior",wake:9,kind:"input_accepted"},{id:`attempt-${++calls}`,wake:10,kind:"action_attempt"}]})},[input],jsonRoute,settings);
 assert.equal(result.result.continuationReason,"model_budget");
 assert.equal(calls,8);
 assert.equal(result.events.filter(e=>e.kind==="tool_result"&&e.data.observation?.kind==="unchanged").length,7);
});

test("a failing previously preferred native format tries verified JSON before parking #91",async()=>{
 const route={provider:"cloudflare"},key=JSON.stringify(route),input={...owner,inputId:"telegram:8"};
 const settings={segment:segmentFixture(),decisionFormats:{cloudflare:{json:true}},resume:{preferredModes:{[key]:"native"}}};
 const unavailable={mockProviderResponse:{status:503}};
 const result=await play([unavailable,{actions:[]}],[],false,segmentChannel,[input],[route],settings);
 assert.equal(result.result.code,"no_action");
 assert.ok(result.inputs[0].body.tools);
 assert.equal(result.inputs[1].body.response_format.type,"json_object");
 assert.ok(result.events.some(event=>event.kind==="format_fallback"&&event.data.nextMode==="json"));
 const resumed=await play([{actions:[]}],[],false,segmentChannel,[input],[route],{...settings,
   resume:{...settings.resume,providerDelay:{cloudflare:{reason:"provider_unavailable"}}}});
 assert.equal(resumed.inputs[0].body.response_format.type,"json_object");
});

test("Groq quota falls back with the same input and Gmail never reaches the Groq route",async()=>{
 const model="openai/gpt-oss-120b";
 const routes=[{provider:"groq",model},{provider:"cloudflare",decisionMode:"json"}];
 const claimed={...owner,inputId:"telegram:8"};
 const gmail={id:"mail:receipt",inputId:"external:mail:receipt",kind:"gmail",source:"external",data:{id:"receipt"}};
 const settings={segment:segmentFixture(),groqModels:[model],privateInferenceRoutes:["cloudflare","groq"]};
 const quota={mockProviderResponse:{status:429,retryAt:Date.now()+60_000,resource:"groq_local_quota"}};
 const result=await play([quota,{actions:[]}],[],false,segmentChannel,[claimed],routes,settings);
 assert.deepEqual(result.inputs.map(row=>row.provider),["groq","cloudflare"]);
 assert.equal(result.inputs[0].body.response_format.type,"json_schema");
 const events=result.inputs.map(({body})=>JSON.parse(body.messages[1].content).situation.newEvents);
 assert.deepEqual(events[0],events[1]);
 assert.equal(result.result.code,"no_action");
 const privateWake=await play([{actions:[]}],[],false,segmentChannel,[claimed,gmail],routes,settings);
 assert.deepEqual(privateWake.inputs.map(row=>row.provider),["cloudflare"]);
});

test("the earliest actual budget reset controls an all-quota segment",async()=>{
 const first=Date.now()+1_800_000,second=first+30_000;
 const quota=retryAt=>({mockProviderResponse:{status:429,retryAt}});
 const routes=[...jsonRoute,{provider:"gemini",decisionMode:"json"}];
 const a=await play([quota(second),quota(first)],[],false,segmentChannel,[owner],routes,{segment:segmentFixture()});
 assert.equal(a.result.continuationReason,"provider_budget");
 assert.equal(a.result.resumeAt,first);
 assert.equal(a.result.noProgress,false);
 assert.deepEqual(a.sends,[]);
});

test("resource yield preserves the accepted plan cursor and prior outbound receipts",async()=>{
 const first={action:"send",chat_id:"owner",text:"first"},second={action:"send",chat_id:"owner",text:"second"};
 const checkpoints=[];
 const firstSegment=await play([{actions:[first,second],workingNote:"Send the second part next."}],[],false,{
   ...segmentChannel,checkpoint:async value=>{checkpoints.push(JSON.parse(value));return true;}
 },[],jsonRoute,{segment:segmentFixture({actions:1})});
 assert.deepEqual(firstSegment.sends,["first"]);
 assert.equal(firstSegment.result.continuationReason,"action_budget");
 const resume={...checkpoints.at(-1),pendingPlan:{iteration:1,route:"cloudflare",actionCount:2,
   dispatched:[{index:0,state:"confirmed"}],steps:[{index:1,action:second}]}};
 const secondSegment=await play([],[],false,segmentChannel,[],jsonRoute,{segment:segmentFixture(),resume});
 assert.deepEqual(secondSegment.sends,["second"]);
 assert.equal(secondSegment.inputs.length,0);
 assert.equal(secondSegment.result.code,"acted");
 assert.deepEqual(secondSegment.result.quietInputIds,[]);
 const local=await play([{actions:[{action:"history"},{action:"history"}]}],[],false,segmentChannel,
   [],jsonRoute,{segment:segmentFixture({actions:1})});
 assert.equal(local.result.continuationReason,"action_budget");
 assert.equal(local.result.stats.actionAttempts,1);
});

test("a repeated read is observed while the segment yields at its model budget",async()=>{
 const read={action:"memory",op:"search",query:"Living memory"};
 const plan={actions:[read],again:true};
 let underlyingReads=0;
 const result=await play([plan,plan,plan],[],false,{...segmentChannel,memoryAction:async()=>{
   underlyingReads++;
   return {matches:[]};
 }},[],jsonRoute,{segment:segmentFixture({models:3})});
 assert.equal(underlyingReads,1);
 assert.equal(result.inputs.length,3);
 assert.equal(result.result.continuationReason,"model_budget");
 assert.equal(result.result.stats.reusedReads,2);
 assert.equal(result.result.stats.repeatedReads,2);
 const third=JSON.parse(result.inputs.at(-1).context);
 assert.equal(third.work.progress.reusedReads,1);
});

test("a failed read has a different receipt from an interrupted outbound action",async()=>{
 const fail=async()=>{throw Error("transport");},receipts=[];
 const result=await play([{actions:[{action:"memory",op:"search",query:"memo"},{action:"send",chat_id:"owner",text:"outbound"}]}],[],false,{
   ...segmentChannel,memoryAction:fail,send:fail,beginDecision:async()=>true,beginAction:async()=>true,
   finishAction:async(_,encoded)=>{receipts.push(JSON.parse(encoded));return true;}
 },[],jsonRoute,{segment:segmentFixture()});
 assert.deepEqual(receipts.map(row=>[row.state,row.error]),[["failed","read_unavailable"],["uncertain","unconfirmed"]]);
 assert.equal(result.result.stats.unavailableReads,1);
});

test("interrupted checkpoints preserve staged pause and terminal quiet choices",async()=>{
 const pendingPlan={iteration:1,route:"cloudflare",actionCount:1,steps:[],
   dispatched:[{id:"10:1:0",iteration:1,index:0,action:"pause",state:"staged"}]};
 const staged=await play([],[],false,segmentChannel,[],jsonRoute,{segment:segmentFixture(),resume:{iteration:1,pendingPlan}});
 assert.equal(staged.result.code,"agent_pause");
 assert.equal(staged.inputs.length,0);
 const resume={iteration:2,completedIteration:2,completedPlan:true,quietInputIds:["telegram:8"]};
 const quiet=await play([],[],false,segmentChannel,[],jsonRoute,{segment:segmentFixture(),resume});
 assert.equal(quiet.result.code,"no_action");
 assert.deepEqual(quiet.result.quietInputIds,["telegram:8"]);
 assert.equal(quiet.inputs.length,0);
 const noted=await play([{actions:[],workingNote:"Revisit the input after the current pause."}],[],false,{},
   [{...owner,inputId:"telegram:8"}]);
 assert.deepEqual(noted.result.quietInputIds,[]);
 const next=await play([{actions:[]}],[],false,{},[],[{provider:"gemini",decisionMode:"json"}],
   {workingNote:"Private work note",workingNotePrivate:true});
 assert.ok(!next.inputs[0].context.includes("Private work note"));
});
test("dispatch waits for a durable decision and receipt storage precedes diagnostics",async()=>{
 const send={action:"send",chat_id:"owner",text:"a deliberate action"};
 for(const hook of ["beginDecision","beginAction"]){
   const a=await play([send],[],false,{[hook]:()=>false});
   assert.equal(a.result.code,"decision_error");
   assert.equal(a.result.technicalFailure,true);
   assert.deepEqual(a.sends,[]);
 }
 const order=[];
 const a=await play([send],[],false,{
   beginDecision:()=>true,
   beginAction:id=>{order.push("dispatch");return id==="10:1:0";},
   finishAction:(id,encoded)=>{
     order.push("receipt");
     const receipt=JSON.parse(encoded);
     return receipt.actionId===id&&receipt.state==="confirmed"&&receipt.delivered.text===send.text;
   },
   experienceEvent:kind=>{if(kind==="action_result")order.push("diagnostic");}
 });
 assert.deepEqual(a.sends,[send.text]);
 assert.equal(a.result.code,"acted");
 assert.deepEqual(order,["dispatch","receipt","diagnostic"]);
});
test("an input reference permits an explicit disposition while quiet settles fully presented inputs",async()=>{
 const full={...owner,inputId:"telegram:8"};
 const clipped={...owner,id:9,inputId:"telegram:9",text:"x".repeat(36_000)};
 const displayed=[];
 const result=await play([{actions:[]}],[],false,{
   beginDecision:(_iteration,_route,_actions,visible,quiet)=>{
     displayed.push(...visible);
     return quiet.length===1;
   }
 },[full,clipped]);
 assert.deepEqual(displayed,["telegram:8","telegram:9"]);
 assert.equal(result.result.code,"no_action");
 assert.deepEqual(result.result.quietInputIds,["telegram:8"]);
});
test("failed, partial, uncertain and unavailable outcomes",async()=>{
 const a={action:"send",chat_id:"owner",text:"ok"};
 const send=async()=>({ok:false,status:403});
 assert.equal((await play([a],[],false,{send})).result.code,"execution_error");
 assert.equal((await play([{actions:[{action:"history"},a]}],[],false,{send})).result.code,"partial_failure");
 for(const send of [async()=>({ok:false,uncertain:true}),async()=>{throw Error();}]){
   for(const plan of [a,{actions:[{action:"history"},a]}]){
     const {result}=await play([plan],[],false,{send});
     assert.equal(result.code,"uncertain");
     assert.equal(result.failures,0);
     assert.equal(result.technicalFailure,false);
   }
 }
 assert.equal((await play([a],[],false,{send:async()=>({ok:false,sent:1})})).result.code,"partial_failure");
 assert.equal((await play([{reply:"ok",again:true},"{"],[],false,{},[owner])).result.code,"partial_failure");
 assert.equal((await play([])).result.code,"routes_unavailable");
 assert.equal(success({action:"revise"},{error:"conflict"}),false);
 assert.equal(success({action:"revise"},{id:"x",revision:2}),true);
 assert.equal(success({action:"github"},{value:{status:403}}),false);
 assert.equal(success({action:"config",op:"get"},{value:false}),true);
});
test("all dispatch families have explicit schemas and reject error receipts",()=>{
 const samples={sleep:{minutes:1},reply:{text:"test"},send:{chat_id:"owner",text:"test"},
   remember:{text:"note"},revise:{text:"note",id:"id",revision:1},history:{},experience:{},memory:{op:"quota"},observe:{},sql:{sql:"select 1"},
   model:{provider:"cloudflare"},telegram:{method:"getMe"},runtime:{op:"status"},help:{op:"list"},
   fetch:{url:"https://example.test"},patch:{find:"x",replacement:"y"},github:{path:"/user"},
   config:{op:"list"},session:{op:"verify"},backup:{op:"list"},secret:{op:"list"},infisical:{op:"list"},
   worker:{op:"list"},browser:{op:"list"},gmail:{op:"grant"},storage:{op:"grant",service:"drive"},
   cloudflare:{path:"/queues"},api:{profile:"test"},inventory:{},ackuna:{op:"use"}};
 for(const [action,args] of Object.entries(samples)){
   const d={action,...args};
   assert.ok(decode({actions:[d]}).plan,action);
   assert.equal(success(d,{error:"operation"}),false);
   assert.equal(success(d,{ok:false}),false);
   assert.equal(decode({...d,unknown:"bad"}).plan,undefined);
 }
});
test("memory shorthand, guarded revision and write errors",async()=>{
 const raw=[{remember:"idea"}, {action:"revise",id:"known",revision:1,text:"updated"}];
 for(const changes of [3,0]){
   for(const plan of raw){
     let writes=0;
     const env={BROKER:{fetch:async()=>Response.json({value:null})}};
     const r=await think(env,{history:async()=>[],model:async()=>({raw:plan}),memoryAction:async action=>{
       writes++;
       return changes?{id:"known",revision:action.action==="revise"?2:1}:{error:"conflict"};
     }},{messages:[]});
     assert.equal(writes,1);
     assert.equal(r.writes,changes?1:0);
     assert.equal(r.code,changes?"acted":"execution_error");
   }
 }
});

test("a scheduled wake cannot reactivate archived input as a reply",async()=>{
 const old=[{seq:1,update_id:8,role:"owner",text:"past topic"},{seq:2,role:"lea",text:"already sent"}];
 const a=await play([{reply:"already sent",again:true},{actions:[]}],old);
 assert.deepEqual(a.sends,[]);
 const context=JSON.parse(a.inputs[1].context);
 assert.equal(context.situation.newEvents.length,0);
 assert.deepEqual(context.history.pastDialogue.map(row=>row.role),["owner","lea"]);
 assert.equal(context.work.receipts[0].error,"reply_event_required");
 assert.equal(a.journal.some(e=>e.kind==="action_attempt"),false);
});

test("a separately chosen reply remains possible after an uncertain delivery",async()=>{
 const tried=[];
 const raw=()=>({reply:"a deliberate repeat",again:true});
 const a=await play([raw(),raw(),raw(),{action:"send",text:"a deliberate repeat",chat_id:"owner",again:true},{actions:[]}],
   [],false,{send:async(text,eventId)=>{
     tried.push(eventId);
     if(tried.length===1)return {ok:false,status:404};
     if(tried.length===2)return {ok:false,uncertain:true};
     return {ok:true,sent:1};
   }},[owner]);
 assert.deepEqual(tried,[8,8,8,undefined]);
 const context=JSON.parse(a.inputs.at(-1).context);
 assert.equal(context.situation.newEvents[0].reply.state,"served");
 assert.equal(context.work.decisions.length,4);
 assert.deepEqual(context.work.receipts.map(row=>row.state),["failed","uncertain","confirmed","confirmed"]);
 const delivered=context.work.receipts[3].delivered;
 assert.equal(delivered.text??context.content[delivered.textRef],"a deliberate repeat");
});

test("a reply selects a specific current event and stays bound to its destination",async()=>{
 const second={...owner,id:9,experienceId:"second-event"};
 const other={id:16,experienceId:"other-event",role:"telegram",update:{update_id:16,message:{text:"hello",chat:{id:31}}}};
 const a=await play([{actions:[
   {action:"reply",text:"ambiguous"},
   {action:"reply",event_id:16,chat_id:12,text:"wrong chat"},
   {action:"reply",event_id:16,text:"bound"},
   {action:"reply",event_id:8,text:"one"},
   {action:"reply",text:"remaining"}]}],[],false,{},[owner,second,other]);
 assert.deepEqual(a.sends,["bound","one","remaining"]);
 assert.deepEqual(a.deliveries,[{eventId:16,chatId:31},{eventId:8,chatId:undefined},{eventId:9,chatId:undefined}]);
 assert.deepEqual(a.journal.filter(e=>e.kind==="action_attempt").map(e=>e.data.causalId),
   ["other-event","owner-event","second-event"]);
});

test("Gemini can bind a reply to the stable current Telegram inputId",async()=>{
 const numbered={...owner,inputId:"telegram:8"};
 const choose={...owner,id:9,inputId:"telegram:9",experienceId:"chosen"};
 const thirdParty={id:16,inputId:"telegram:16",role:"telegram",update:{update_id:16,message:{text:"Hello",chat:{id:31}}}};
 const external={id:16,inputId:"external:16",source:"external",role:"external"};
 const reply=(event_id,text,chat_id)=>({tool:"reply",arguments:{event_id,text,...(chat_id===undefined?{}:{chat_id})}});
 const plan={actions:[
   reply("telegram:404","archived"),
   reply("external:16","outside Telegram"),
   reply("telegram:16","wrong chat",12),
   reply("telegram:9","current selected"),
   reply("telegram:9","already served"),
   {tool:"event",arguments:{op:"defer",id:"telegram:16",afterMs:1000}},
   reply("telegram:16","deferred"),
   reply(8,"numeric compatibility")
 ]};
 const sent=[];
 const a=await play([plan],[],false,{settleEvent:async d=>({id:d.id,status:"deferred"}),
   send:async(text,eventId,chatId)=>{
     if(eventId===404)return {ok:false,error:"reply_event_required"};
     sent.push([text,eventId,chatId]);
     return {ok:true,sent:1};
   }},
   [numbered,choose,thirdParty,external],[{provider:"gemini",decisionMode:"structured"}]);
 assert.deepEqual(sent,[["current selected",9,undefined],["already served",9,undefined],
   ["deferred",16,31],["numeric compatibility",8,undefined]]);
 const branch=a.inputs[0].body.generationConfig.responseJsonSchema.properties.actions.items.anyOf
   .find(row=>row.properties.tool.enum[0]==="reply");
 assert.match(branch.properties.arguments.properties.event_id.description,/inputId.*numeric id/);
 assert.deepEqual(a.events.filter(e=>e.kind==="tool_result"&&e.data.receipt.action==="reply")
   .map(e=>e.data.receipt.result.error).filter(Boolean),
 ["reply_event_required","reply_event_required","reply_chat_mismatch"]);
});

test("per-provider UTF-8 request caps keep roles, mandatory inputs and display explicit omissions",()=>{
 const events=currentEvents([{...owner,inputId:"telegram:8",text:"你好🌙".repeat(9000)},{
   id:9,role:"telegram",update:{update_id:9,message:{text:"fresh",chat:{id:12},photo:[{file_id:"sample"}]}}}]);
 const history=historyContext([
   {seq:1,payload:'{"update_id":8}',role:"owner",text:"current duplicate"},
   {seq:2,update_id:9,role:"telegram",text:"fresh duplicate"},
   ...Array.from({length:24},(_,i)=>({seq:3+i,role:"lea",text:"\u0430\u0440\u0445\u0438\u0432".repeat(300)}))
 ],events);
 assert.equal(history.length,24);
 const system="stable instruction";
 for(const candidate of [{provider:"cloudflare"},{provider:"gemini"},{profile:"api",model:"m",contextBytes:10000}]){
   const route=candidate.profile?"custom":candidate.provider;
   const {encoded,inputBytes,maxRequestBytes,omitted}=buildContext({job:{sequence:20},iteration:1,events,
     decisions:[],receipts:[],history,memories:[],system,candidate});
   const context=JSON.parse(encoded);
   assert.equal(inputBytes,Buffer.byteLength(JSON.stringify(requestBody(route,system,encoded,candidate.model))));
   assert.ok(inputBytes<=maxRequestBytes);
   assert.deepEqual(context.situation.newEvents.map(event=>event.role),["owner","telegram"]);
   assert.equal(context.situation.newEvents[0].detailsOmitted,true);
   assert.deepEqual(context.situation.newEvents[0].read,{tool:"event",op:"read",id:"telegram:8"});
   assert.equal(context.situation.newEvents[0].text,undefined);
   assert.ok(omitted.history>0||context.history.pastDialogue.some(row=>row.detailsOmitted));
   assert.ok(!encoded.includes("duplicate"));
 }
});

test("the Journal audit pattern retains original tool values and exposes provider delays across a segment",()=>{
 const text="  Подготовь запись, если захочешь.\r\n🌙  ";
 const note="  Дочитать результат, затем решить, хочу ли писать. ".repeat(9);
 const events=currentEvents([{...owner,inputId:"telegram:8",text,replyStatus:"confirmed",delivery:{state:"pending"}}]);
 const original={value:{status:200,data:[".github","README.md","docs","runtime","scripts","site"].map(name=>({name,path:name}))}};
 const receipts=[
   {actionId:"69:2:0",iteration:2,index:0,action:"github",state:"confirmed",arguments:{path:"/contents"},
     observation:{kind:"changed"},result:original},
   {actionId:"69:3:0",iteration:3,index:0,action:"github",state:"confirmed",observation:{kind:"reused"},result:original},
   {actionId:"69:4:0",iteration:4,index:0,action:"history",state:"confirmed",
     result:[{text:"  🪶 \r\n".repeat(9000)}]}
 ];
 const past="  Earlier original correspondence.\n".repeat(34);
 const memory={id:"dream:example",revision:1,text:"  Exact memory as stored.  "};
 const job={sequence:69,segment:{index:2,previous:{reason:"external_budget",resumeAt:123}},
   providerDelay:{gemini:{status:503,reason:"provider_unavailable"}}};
 const {encoded,fidelity,inputBytes,maxRequestBytes}=buildContext({job,iteration:5,events,decisions:[],receipts,
   history:[{dialogSeq:19,role:"lea",text:past}],memories:[memory],system:"fixture",
   candidate:{provider:"gemini"},progress:{workingNote:note}});
 const context=JSON.parse(encoded);
 assert.ok(inputBytes<=maxRequestBytes);
 assert.equal(context.situation.pendingEvents[0].text,text);
 assert.equal(context.situation.pendingEvents[0].reply.state,"served");
 assert.deepEqual(context.situation.segment.provider,job.providerDelay);
 assert.deepEqual(context.situation.segment.previous,job.segment.previous);
 assert.equal(context.work.progress.workingNote,note);
 assert.deepEqual(context.work.receipts.find(r=>r.actionId==="69:2:0").result,original);
 const large=context.work.receipts.find(r=>r.actionId==="69:4:0");
 assert.equal(large.result,undefined);
 assert.deepEqual(large.read,{tool:"work",op:"read",id:"69:4:0"});
 assert.equal(context.history.pastDialogue[0].text,past);
 assert.deepEqual(context.memory.recollections[0],memory);
 assert.deepEqual([fidelity.wholeResults,fidelity.resultReferences,fidelity.noteCoverage],[1,1,"whole"]);
});

test("the Groq budget preserves a fitting active input, earlier open work, and a whole recollection",()=>{
 const text="Continue the previous request. "+"Details on how I want to handle it. ".repeat(12);
 const events=currentEvents([{...owner,inputId:"telegram:8",text,delivery:{state:"pending"}}]);
 const workingNote="Continue evaluating what should be saved.";
 const receipt={actionId:"90:1:0",iteration:1,index:0,action:"reply",state:"confirmed",result:{ok:true,sent:1}};
 const input={job:{sequence:90,segment:{index:2}},iteration:2,events,decisions:[],receipts:[receipt],
   history:[],memories:[],candidate:{provider:"groq"},progress:{workingNote}};
 const tight=buildContext({...input,system:"Fixed tool catalog. ".repeat(550)});
 assert.ok(tight.inputBytes<=tight.maxRequestBytes);
 assert.equal(tight.fidelity.inputReferences,0);
 assert.equal(JSON.parse(tight.encoded).situation.pendingEvents[0].text,text);
 assert.equal(JSON.parse(tight.encoded).work.progress.workingNote,workingNote);

 const assignment="Choose what is worth retaining from our discussions and store it.";
 const history=historyContext([
   {seq:1,update_id:3,role:"owner",workOpen:1,replyStatus:"confirmed",text:assignment},
   ...Array.from({length:18},(_,index)=>({seq:2+index,role:"lea",text:"Other discussion ".repeat(280)+index})),
   {seq:20,update_id:7,role:"owner",workOpen:1,replyStatus:"confirmed",text:"Decide for yourself."},
   {seq:21,role:"lea",text:"I will consider it."}
 ],events);
 const memory={id:"dream:relevant",revision:2,text:"The owner prefers direct answers that retain context."};
 const huge={id:"dream:oversized",revision:1,text:"Larger recollection. ".repeat(2800)};
 const built=buildContext({...input,history,memories:[huge,memory],system:"Fixed tool catalog. ".repeat(475)});
 const {situation,history:{pastDialogue},memory:{recollections}}=JSON.parse(built.encoded);
 assert.ok(built.inputBytes<=built.maxRequestBytes);
 assert.equal(situation.pendingEvents[0].text,text);
 assert.deepEqual(pastDialogue.filter(row=>[1,20,21].includes(row.dialogSeq)).map(row=>row.text),
   [assignment,"Decide for yourself.","I will consider it."]);
 assert.equal(pastDialogue.find(row=>row.dialogSeq===1).workOpen,true);
 assert.deepEqual(recollections.find(row=>row.id===memory.id),memory);
});

test("calibration shares exact text while retaining action and dialogue identities",()=>{
 const text="  Заметка 🌙\n".repeat(42);
 const action={action:"reply",event_id:"telegram:8",text};
 const actionId="73:1:0";
 const input={job:{sequence:73},iteration:2,events:[],
   decisions:[{iteration:1,actions:[{action:"reply",actionId,arguments:action}]}],
   receipts:[{iteration:1,index:0,action:"reply",actionId,arguments:action,state:"confirmed",
     attempted:{text},delivered:{text},result:{ok:true,sent:1}}],
   history:[{dialogSeq:19,role:"lea",text},{dialogSeq:20,role:"lea",text}],memories:[],system:"test",
   candidate:{provider:"gemini"}};
 const {encoded,fidelity,inputBytes,maxRequestBytes}=buildContext(input);
 const c=JSON.parse(encoded);
 const a=c.work.decisions[0].actions[0];
 const r=c.work.receipts[0];
 assert.ok(inputBytes<=maxRequestBytes);
 assert.ok(fidelity.duplicateBytes>1000);
 assert.equal(fidelity.argumentReferences,1);
 assert.equal(r.argumentsFrom,actionId);
 assert.equal(c.content[a.arguments.textRef],text);
 assert.equal(r.delivered.textRef,a.arguments.textRef);
 assert.deepEqual(c.history.pastDialogue.map(row=>[row.dialogSeq,c.content[row.textRef]]),[[19,text],[20,text]]);
 assert.equal(Object.values(c.content).filter(value=>value===text).length,1);
 const tight=buildContext({...input,candidate:{provider:"gemini",contextBytes:10000},
   history:Array.from({length:24},(_,index)=>({dialogSeq:index+1,role:"lea",text:index+"Distinct correspondence ".repeat(24)}))});
 assert.ok(tight.fidelity.reinvestedBytes>0);
 assert.ok(tight.inputBytes<=tight.maxRequestBytes);
 const protectedText="Unpublished synthetic prose. ".repeat(20);
 const journal={action:"journal",op:"create",text:protectedText};
 const protectedContext=JSON.parse(buildContext({...input,history:[],decisions:[
   {iteration:1,actions:[{action:"journal",actionId,arguments:journal},{action:"journal",actionId:"73:1:1",arguments:journal}]}
 ],receipts:[]}).encoded);
 assert.ok(Object.values(protectedContext.privateContent).includes(protectedText));
 assert.equal(JSON.stringify(scrub(protectedContext,{})).includes(protectedText),false);
});

test("sleep is the sole clock choice, commits after the batch and survives a lost segment",async()=>{
 for(const args of [{},{minutes:0},{minutes:3.75,allowEarlyWake:true},{allowEarlyWake:false},{minutes:7,allowEarlyWake:false}]){
   const plan={actions:[{tool:"sleep",arguments:args}]};
   const early=args.allowEarlyWake!==false;
   const delay=args.minutes===undefined?undefined:args.minutes*60000;
   let saved;
   const first=await play([plan],[],false,{...segmentChannel,checkpoint:async encoded=>{saved=JSON.parse(encoded);return true;}},[],jsonRoute,{segment:segmentFixture()});
   const replay=await play([],[],false,segmentChannel,[],jsonRoute,{segment:segmentFixture(),resume:saved});
   const staged=await play([],[],false,segmentChannel,[],jsonRoute,{segment:segmentFixture(),resume:{iteration:1,
     pendingPlan:{iteration:1,steps:[],actionCount:1,dispatched:[{id:"10:1:0",iteration:1,index:0,action:"sleep",state:"staged",intent:args}]}}});
   for(const run of [first,replay,staged]){
     assert.deepEqual([run.result.pause,run.result.listen,run.result.afterMs,run.result.scheduleActionId],[!early,early,delay,"10:1:0"]);
     assert.equal(run.result.continuation,undefined);
   }
   assert.equal(saved.receipts[0].state,"staged");
 }
});

test("in-flight uncertain effects and failed reads agree with durable receipts and invalidate cached evidence",async()=>{
 const outcomes=[],read={action:"memory",op:"search",query:"z"};
 let reads=0;
 const a=await play([{actions:[read,{action:"send",chat_id:"owner",text:"x"},read,{action:"history"}],again:true},{actions:[]}],[],false,{
   memoryAction:async()=>({matches:[{id:"updated",revision:++reads}]}),
   send:async()=>({ok:false,status:503}),contextHistory:async()=>[],history:async()=>({status:503}),
   finishAction:async(id,encoded)=>{outcomes.push(JSON.parse(encoded).state);return true;}
 });
 assert.equal(reads,2);
 assert.deepEqual(outcomes,["confirmed","uncertain","confirmed","failed"]);
 assert.deepEqual(JSON.parse(a.inputs[1].context).work.receipts.map(row=>row.state),outcomes);
 assert.equal(a.sends.length,0);
});

test("settled batches retire all projections, retaining distinct prior dispositions",async()=>{
 const id=i=>"telegram:"+i;
 const openWork=[51,52,53].map(i=>({inputId:id(i),workState:"held"}));
 const history=[51,52,53].map(i=>({seq:i,role:"owner",update_id:i,workOpen:true,workState:"held",replyStatus:"open"}));
 const a=await play([{action:"event",op:"cancel",id:id(51),relatedIds:[id(52)],again:true},{actions:[]}],
   history,false,{settleEvent:async()=>({id:id(51),status:"resolved",items:[
     {id:id(51),status:"resolved",already:true,priorOutcome:"resolved"},{id:id(52),status:"cancelled"}]})},[],jsonRoute,{openWork});
 const c=JSON.parse(a.inputs[1].context);
 assert.deepEqual(c.work.openInputs.map(row=>row.inputId),[id(53)]);
 assert.deepEqual(c.history.pastDialogue.map(row=>[row.workOpen,row.workState,row.replyStatus]),
   [[false,"resolved","closed"],[false,"cancelled","closed"],[true,"held","open"]]);
});

test("fresh live reads survive all envelopes and cannot change cache policy or mutations",()=>{
 for(const mode of ["native","structured","json"]){
   for(const [tool,op] of [["memory","read"],["memory","inspect"],["journal","read"]]){
     const plan={actions:[{tool,arguments:{op,id:"entry",fresh:true}}]};
     const raw=JSON.stringify(plan);
     const result=mode==="native"?{data:{tool_calls:[{name:"submit_decision",arguments:raw}]}}:{raw};
     assert.equal(readDecision(mode,"cloudflare",result).plan.actions[0].fresh,true);
   }
 }
 assert.equal(decode({action:"memory",op:"policy",scope:"ordinary",fresh:true}).issue.code,"fresh_requires_read");
 assert.equal(decode({action:"journal",op:"delete",id:"entry",revision:1,fresh:true}).issue.code,"fresh_requires_read");
});

test("a pressure-limited result page keeps the original cursor and never splits a surrogate pair",async()=>{
 const id="8:2:1",offset=71;
 const raw="a"+"\u{1f310}".repeat(1950);
 const a=await play([{action:"work",op:"read",id,offset,again:true},{actions:[]}],[],false,{
   executionWork:async()=>({item:{id},workExact:{json:raw,offset,nextOffset:null},privateContext:false})
 },[],[{provider:"cloudflare",decisionMode:"json",contextBytes:17000}]);
 const c=JSON.parse(a.inputs[1].context),r=c.work.receipts[0],p=r.result.workExact;
 assert.ok(p.partialPage&&p.json.isWellFormed()&&p.json.length>0&&p.json.length<raw.length);
 assert.equal(p.nextOffset,offset+p.json.length);
 assert.equal(p.json+raw.slice(p.nextOffset-offset),raw);
 assert.deepEqual(r.read,{tool:"work",op:"read",id,offset:p.nextOffset});
 assert.equal(a.events.filter(e=>e.kind==="context").at(-1).data.coverage.receipts[0].result,"partial");
});


test("oversized exact pages retain a bounded recoverable prefix through a segment checkpoint",async()=>{
 const id="9:2:1",json="\u6d77".repeat(4000);
 let saved;
 const result=await play([{action:"work",op:"read",id,again:true}],[],false,{
   ...segmentChannel,checkpoint:async encoded=>{saved=JSON.parse(encoded);return true;},
   executionWork:async()=>({item:{id},workExact:{json,offset:0,nextOffset:4000},privateContext:false})
 },[],jsonRoute,{segment:segmentFixture({models:1})});
 assert.equal(result.result.continuationReason,"model_budget");
 const restored=await play([{actions:[]}],[],false,segmentChannel,[],jsonRoute,{segment:segmentFixture(),resume:saved});
 const r=JSON.parse(restored.inputs[0].context).work.receipts[0];
 assert.equal(r.read.id,id);
 assert.equal(r.result.workExact.json,json.slice(0,r.read.offset));
 assert.ok(r.read.offset>0&&r.read.offset<4000);
});

test("subscription-only foreground uses the primary subscription RPC and parks on quota without free fallback",async()=>{
 const calls=[];
 const retryAt=Date.now()+3600000;
 const job={subscriptionOnly:true,subscriptionMode:"wake",privateInferenceRoutes:["subscription"],segment:segmentFixture()};
 const a=await play([],[],false,{...segmentChannel,subscriptionDecision:async(model,effort)=>{
   calls.push([model,effort]);return {status:429,retryAt};
 }},[],jsonRoute,job);
 assert.deepEqual(calls,[["gpt-6.3-astra","low"]]);
 assert.equal(a.result.continuationReason,"provider_budget");
 assert.equal(a.result.resumeAt,retryAt);
 assert.equal(a.inputs.length,0);
 const b=await play([],[],false,{...segmentChannel,subscriptionDecision:async(model,effort)=>({raw:'{"actions":[]}'})},[],jsonRoute,job);
 assert.equal(b.result.route,"subscription");
 assert.equal(b.result.code,"no_action");
 const c=await play([],[],false,{...segmentChannel,subscriptionDecision:async()=>{throw Error("unauthorized");}},[],jsonRoute,{...job,subscriptionMode:undefined});
 assert.equal(c.result.holdReason,"source_policy");
 assert.equal(c.inputs.length,0);
});

test("an oversized note preserves current input, pages on request and clears page bodies from the next context",async()=>{
 const note="🌙".repeat(90000)+"only the last page";
 const checkpoints=[];
 const offset=note.length-18;
 const result=await play([
   {actions:[{tool:"work",arguments:{op:"note",offset}}],again:true},
   {actions:[],workingNote:"",again:true},
   {actions:[]}
 ],[],false,{...segmentChannel,
   executionWork:async d=>({workingNote:{offset:d.offset,nextOffset:null,text:note.slice(d.offset)}}),
   checkpoint:async encoded=>{checkpoints.push(encoded);return true;}
 },[owner],jsonRoute,{workingNote:note,segment:segmentFixture()});
 assert.equal(result.inputs.length,3);
 const [first,second,third]=result.inputs.map(input=>JSON.parse(input.context));
 assert.equal(first.situation.newEvents[0].text,owner.text);
 const page=first.work.progress.workingNotePage;
 assert.ok(page.nextOffset>0&&page.nextOffset<offset);
 assert.equal(page.nextOffset%2,0);
 assert.equal(first.work.progress.workingNote,note.slice(0,page.nextOffset));
 assert.equal(second.work.receipts[0].result.workingNote.text,"only the last page");
 assert.equal(third.work.progress.workingNote,undefined);
 assert.ok(!result.inputs[2].context.includes("only the last page"));
 assert.ok(checkpoints.length&&!checkpoints.some(cp=>cp.includes("only the last page")||cp.includes("🌙")));
 assert.ok(checkpoints.some(cp=>JSON.parse(cp).receipts.some(r=>r.read?.op==="note"&&r.read.offset===offset)));
});
