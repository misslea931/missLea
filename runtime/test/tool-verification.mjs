import assert from "node:assert/strict";
import test from "node:test";
import {registerHooks} from "node:module";
import {createRequire} from "node:module";
import {fields,operations} from "../src/tool-catalog.mjs";
import {readDecision} from "../src/decision-protocol.mjs";
import {memoryAction} from "../src/living-memory.mjs";
import {migrate} from "./fixtures/migrations.mjs";

const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==="cloudflare:workers")return {shortCircuit:true,url:"data:text/javascript,export class WorkerEntrypoint{}"};
 return next(specifier,context);
}});
const {execute,think}=await import("../src/agent.mjs");
hook.deregister();
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");

const id="fixture-id",text="Synthetic content",origin="https://example.test";
const single={sleep:{minutes:1,allowEarlyWake:false},history:{limit:2},observe:{},inventory:{},
 reply:{text,event_id:"telegram:123"},send:{text,chat_id:"owner"},remember:{text},revise:{id,revision:1,text},
 sql:{sql:"SELECT 1"},experience:{limit:2,material:true},telegram:{method:"getMe"},fetch:{url:origin},
 patch:{find:"fixture",replacement:"new"},github:{path:"/contents/README.md"},cloudflare:{path:"/queues"},
 api:{origin,path:"/"},model:{provider:"cloudflare",context:text}};
const byOperation={
 world:{sources:{},list:{view:"common"},read:{id:"art:01234567890123456789"},history:{id:"art:01234567890123456789"},
   follow:{id:"art:01234567890123456789"},unfollow:{id:"art:01234567890123456789"},set:{personal:1},reset:{}},
 event:{read:{id:"telegram:123"},resolve:{id:"telegram:123"},defer:{id:"telegram:123",afterMs:1},cancel:{id:"telegram:123",relatedIds:["telegram:124"]},resume:{id:"telegram:123"},list:{},archive:{}},
 work:{list:{},read:{id:"1:2:0"},close:{id:"1:2:0"},note:{offset:0}},
 journal:{list:{},read:{id},create:{id:"fixture-new",title:text,text},edit:{id,revision:1,text},delete:{id,revision:1}},
 memory:{search:{query:text},read:{id},inspect:{id},remember:{text},revise:{id,revision:1,text},redact:{id,revision:1,text},pin:{id,revision:1},unpin:{id,revision:1},link:{id,revision:1,target:"fixture-other",type:"related"},unlink:{id,revision:1,target:"fixture-other",type:"related"},policy:{scope:"ordinary"},quota:{},export:{limit:2}},
 runtime:{status:{},set:{fallbackMs:60000}},help:{request:{text},list:{},status:{id},cancel:{id}},
 config:{list:{},get:{id},set:{id,value:{text}},delete:{id}},session:{open:{},verify:{},rotate:{},revoke:{}},
 worker:{account:{path:"/queues"},list:{},source:{},active:{},versions:{},compatible:{version:id},stage:{name:"test-service",source:"export default {}"},deploy:{source:"export default {}"},restore:{version:id},remove:{name:id},visibility:{name:id,public:false},api:{path:"/settings"}},
 browser:{list:{},open:{id,url:origin},go:{id,url:origin},read:{id},tabs:{id},closeTab:{id},back:{id},forward:{id},reload:{id},scroll:{id,selector:"main"},focus:{id,selector:"input"},hover:{id,selector:"a"},select:{id,selector:"select",text},newTab:{id,url:origin},click:{id,selector:"#fixture"},fill:{id,selector:"#fixture",text},press:{id,key:"Enter"},save:{id},restore:{id},handoff:{id},status:{id},close:{id},forgetProfile:{id},githubIdentity:{id}},
 gmail:{grant:{},fileRead:{file:id,format:"text"},fileDelete:{file:id},proof:{message:id,origin,kind:"link"},parts:{message:id},attachment:{message:id,part:"1"},mime:{message:id},draft:{to:"self@example.test",text},send:{to:"self@example.test",text},changes:{cursor:"1"},insert:{mimeFile:id},import:{mimeFile:id}},
 storage:{inspect:{service:"drive"},grant:{service:"drive"},api:{service:"drive",path:"files?fields=id"},save:{service:"b2",name:id,data:{text}},list:{service:"b2"},read:{service:"b2",name:id},delete:{service:"b2",name:id,fileId:id}},
 backup:{create:{id,keys:["key:fixture"]},list:{},inspect:{id},restore:{id,keys:["key:fixture"]},delete:{id},export:{id},import:{id,archive:"fixture.json"}},
 secret:{list:{},generate:{id,origin},describe:{id},promote:{id,candidate:"fixture-new"},acquire:{id,path:"/token",field:"token"},rotate:{id},use:{id,path:"/"},revoke:{id,path:"/"},forget:{id}},
 infisical:{create:{id,name:id},update:{id,name:id},list:{},describe:{name:id},restore:{id,name:id},delete:{name:id}},
 ackuna:{start:{},verify:{},use:{}}
};
const cases=[];
for(const name of Object.keys(fields)){
 if(operations[name]){
   const ops=operations[name].split(" ");
   assert.deepEqual(Object.keys(byOperation[name]).sort(),ops.slice().sort(),name);
   for(const op of ops)cases.push({action:name,op,...byOperation[name][op]});
 }else{assert.ok(Object.hasOwn(single,name),name);cases.push({action:name,...single[name]});}
}
cases.push({action:"gmail",path:"messages?maxResults=1"},...[
 {provider:"gemini",context:text},{provider:"groq",model:"openai/gpt-oss-120b",context:text},{origin,context:text},
 {provider:"subscription",model:"list"},{provider:"subscription",model:"gpt-6-luna",effort:"medium",system:"Return JSON",context:text},
 {provider:"subscription",model:"gpt-6-luna",effort:"medium",sourceIds:["telegram:123"],path:"runtime/src/agent.mjs",offset:0}
].map(x=>({action:"model",...x})),{action:"storage",service:"drive",op:"save",data:{text}},{action:"storage",service:"b2",op:"api",path:"b2_list_file_names"});

function parse(action,mode){
 const {action:tool,...args}=action,plan={actions:[{tool,arguments:args}]};
 const result=mode==="native"?{data:{tool_calls:[{name:"submit_decision",arguments:JSON.stringify(plan)}]}}:{raw:JSON.stringify(plan)};
 const parsed=readDecision(mode,"cloudflare",result);
 assert.ok(parsed.plan,JSON.stringify({action,mode,issue:parsed.issue,reason:parsed.reason}));
 return parsed.plan.actions[0];
}

test("each advertised operation traverses the actual Decision Protocol and executor dispatch boundary",async t=>{
 const control=new Set(["sleep"]);
 const local=new Set(["world","reply","send","history","experience","memory","remember","revise","sql","event","work","observe","runtime","help","telegram","model"]);
 let calls=[];
 const request=async (binding,init)=>{
   const d=JSON.parse(init.body);calls.push({binding,action:d.action,op:d.op});
   if(d.action==="worker"&&d.op==="source")return Response.json({value:"fixture"});
   if(d.action==="github"&&d.path.includes("entries.json")){
     if(d.method==="GET")return Response.json({value:{status:200,data:{encoding:"base64",sha:"a".repeat(40),content:btoa(JSON.stringify({version:1,entries:[{id,title:text,text:"Old",revision:1,createdAt:"2026-01-01",updatedAt:"2026-01-01"}]}))}}});
     return Response.json({value:{status:200,data:"b".repeat(40)}});
   }
   return Response.json({value:{status:200,data:{}}});
 };
 const env={BROKER:{fetch:(_url,init)=>request("BROKER",init)},TOOLS:{fetch:(_url,init)=>request("TOOLS",init)}};
 const io=new Proxy({}, {get:(_target,method)=>method==="then"?undefined:async()=>{calls.push({binding:"Host",method});return {ok:true,raw:"{}"};}});
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>{calls.push({binding:"Internet"});return new Response(text);};
 try{
   for(const action of cases){
     for(const mode of ["json","structured","native"])assert.deepEqual(parse(action,mode),parse(action,"json"));
     if(control.has(action.action))continue;
     calls=[];
     const parsed=parse(action,"json");
     await execute(env,io,parsed);
     const a=action.action;
     const expected=a==="fetch"?"Internet":a==="model"&&action.origin?"TOOLS":local.has(a)?"Host":["worker","backup","patch"].includes(a)?"BROKER":"TOOLS";
     assert.ok(calls.some(call=>call.binding===expected),JSON.stringify({action,calls,expected}));
   }
 }finally{globalThis.fetch=originalFetch;}
 t.diagnostic(JSON.stringify({operations:cases.length,protocolEnvelopes:cases.length*3,controls:control.size,dispatches:cases.length-control.size}));
});

test("complete Living Memory operation sequence through Decision Protocol and regular executor on isolated SQLite D1",async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:"export default {}",cf:false,compatibilityDate:"2026-11-16",d1Databases:{MEMORY:"verification"}}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY");await migrate(db);
 const io={memoryAction:(action,options)=>memoryAction(db,action,{...options,now:Date.now()})};
 const call=(op,args={})=>execute({},io,parse({action:"memory",op,...args},"json"));
 const first=await call("remember",{text:"A synthetic observation"});const second=await call("remember",{text:"A synthetic related observation"});
 assert.equal(first.revision,1);assert.equal(second.revision,1);
 assert.equal((await call("read",{id:first.id})).memory.text,"A synthetic observation");
 assert.ok((await call("search",{query:"synthetic"})).matches.some(row=>row.id===first.id));
 let r=await call("revise",{id:first.id,revision:1,text:"Revised synthetic observation"});assert.equal(r.revision,2);
 r=await call("pin",{id:first.id,revision:r.revision});assert.equal(r.revision,3);
 assert.equal((await call("read",{id:first.id})).memory.pinned,true);
 r=await call("unpin",{id:first.id,revision:r.revision});assert.equal(r.revision,4);
 r=await call("link",{id:first.id,revision:r.revision,target:second.id,type:"related"});assert.equal(r.revision,5);
 assert.equal((await call("inspect",{id:first.id})).edges.length,1);
 r=await call("unlink",{id:first.id,revision:r.revision,target:second.id,type:"related"});assert.equal(r.revision,6);
 assert.equal((await call("inspect",{id:first.id})).edges.length,0);
 r=await call("redact",{id:first.id,revision:r.revision,text:"Redacted synthetic observation"});assert.equal(r.revision,7);
 assert.ok(!(await call("policy")).error);assert.ok(!(await call("policy",{scope:"deep",dreaming:false})).error);
 assert.ok(!(await call("quota")).error);const exported=await call("export",{limit:20});assert.ok(!exported.error);
 assert.ok(Array.isArray(exported.memories)&&exported.memories.some(row=>row.id===first.id));
});

test("incomplete navigation and GET request bodies are rejected before dispatch",()=>{
 const invalid=[{action:"browser",op:"newTab",id},{action:"browser",op:"go",id,url:"http://example.test"},
   {action:"fetch",url:origin,body:"fixture"},{action:"gmail",path:"messages",method:"GET",body:{fixture:true}},
   {action:"github",path:"/contents",body:{fixture:true}},{action:"cloudflare",path:"/queues",method:"HEAD",text},
   {action:"worker",op:"api",path:"/settings",body:{fixture:true}},{action:"api",origin,path:"/",body:{fixture:true}},
   {action:"secret",op:"use",id,path:"/",body:{fixture:true}}];
 for(const action of invalid){
   const {action:tool,...args}=action;
   assert.equal(readDecision("json","cloudflare",{raw:JSON.stringify({actions:[{tool,arguments:args}]})}).plan,undefined);
 }
});

test("Agent dispatch preserves ordinary mixed context and sends only a source reference after a restricted result",async()=>{
 const calls=[],model="gpt-6-luna",effort="medium";
 const ref={tool:"model",arguments:{provider:"subscription",model,effort,sourceIds:["telegram:123"]}};
 const raw={tool:"model",arguments:{provider:"subscription",model,effort,system:"Analyze",context:"Protected derivative"}};
 const mixed={tool:"model",arguments:{...ref.arguments,system:"Analyze",context:"Protected derivative"}};
 assert.equal(readDecision("json","cloudflare",{raw:JSON.stringify({actions:[mixed]})}).plan,undefined);
 const plan={actions:[{tool:"memory",arguments:{op:"read",id:"protected"}},raw,ref,{tool:"model",arguments:{provider:"subscription",model:"list"}}]};
 let ordinary;
 const io={history:async()=>[{seq:1,role:"telegram",text:"Historical peer context"}],
   model:async(_provider,_system,context)=>{ordinary=JSON.parse(context);return {raw:JSON.stringify(plan)};},
   memoryAction:async()=>({memory:{id:"protected",providerRestricted:true,text:"Protected evidence"}}),
   subscriptionModel:async(...args)=>{calls.push(args);return {raw:"{}"};}};
 const env={BROKER:{fetch:async()=>Response.json({value:[{provider:"cloudflare",decisionMode:"json"}]})}};
 await think(env,io,{sequence:1,now:Date.now(),messages:[],wake:"scheduled",
   subscriptionMode:"wake",privateInferenceRoutes:["cloudflare","subscription"]});
 assert.equal(ordinary.history.pastDialogue[0].text,"Historical peer context");
 assert.deepEqual(calls.map(([chosen])=>chosen),[model,"list"]);
 assert.deepEqual(calls[0].slice(2),["","",{sourceIds:["telegram:123"],path:undefined,offset:undefined}]);
});

test("the decision context refreshes only on a new iteration, and observe honors an explicit refresh",async()=>{
 const seen=[],reads=[];
 let snapshots=0;
 const io={
   history:async()=>[],
   cognitiveSnapshot:async()=>{
     const asOf=100+snapshots++;
     const id="runtime:"+asOf;
     return {asOf,scope:"runtime",revision:1,readRevision:1,heads:{"present/sample":[id]},
       rows:[{id,facet:"present",key:"sample",value:String(asOf),source:"host",at:asOf,seen:asOf,scope:"runtime"}]};
   },
   observe:async fresh=>{reads.push(fresh);return {asOf:100,total:1};},
   model:async(_provider,system,encoded)=>{
     seen.push({system,context:JSON.parse(encoded)});
     return {raw:JSON.stringify(seen.length===1?{actions:[{tool:"observe",arguments:{fresh:true}}],again:true}:{actions:[]})};
   }
 };
 const env={BROKER:{fetch:async()=>Response.json({value:[{provider:"cloudflare",decisionMode:"json"}]})}};
 const result=await think(env,io,{sequence:1,now:100,messages:[],wake:"scheduled",privateInferenceRoutes:["cloudflare"]});
 assert.equal(result.code,"acted");
 assert.deepEqual(reads,[true]);
 assert.deepEqual(seen.map(x=>x.context.observations.asOf),[100,101]);
 assert.ok(seen.every(x=>x.system.startsWith("You are Miss Lea. Decisions about your goals and actions are yours.")));
 assert.ok(seen.every(x=>!x.system.includes("The situation contains active work.")));
 assert.ok(seen.every(x=>x.context.situation.newEvents.length===0&&x.context.situation.pendingEvents.length===0));
 assert.equal(seen[1].context.work.receipts[0].state,"confirmed");
});
