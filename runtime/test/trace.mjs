import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {setupArchive,readArchive,append,purge,ttl,scrub,recorder} from "../src/trace.mjs";
const src=readFileSync(new URL("../src/agent.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n");
const {think,decode,success}=await import("data:text/javascript;base64,"+Buffer.from(src.replace(
 'import {WorkerEntrypoint} from "cloudflare:workers";',"class WorkerEntrypoint{}")).toString("base64"));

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

async function play(raws,history=[],down=false,overrides={}){
 const events=[],sends=[],inputs=[];
 const io={history:async()=>history,traceEvent:async(kind,data)=>{if(down)throw Error();events.push({kind,data});},
  model:async(provider,system,context)=>{
    inputs.push({provider,system,context});
    if(!raws.length)throw Error();
    return {raw:raws.shift()};
  },
  send:async text=>{sends.push(text);return {ok:true,sent:1};}};
 const env={MEMORY_DB:{prepare(){return {all:async()=>({results:[]})};}},
 BROKER:{fetch:async()=>Response.json({value:[{provider:"cloudflare"}]})}};
 Object.assign(io,overrides);
 const result=await think(env,io,{sequence:10,now:8,messages:[],wake:"scheduled"});
 return {result,inputs,sends,events};
}
test("shorthand, canonical actions, exact instruction and no implicit replay",async()=>{
 const a=await play(['{"reply":"hi","again":true}','{"actions":[]}']);
 assert.deepEqual(a.sends,["hi"]);
 assert.equal(a.result.code,"acted");
 assert.equal(JSON.parse(a.inputs[1].context).results[0].result.ok,true);
 assert.equal(a.events.find(e=>e.kind==="accepted").data.dispatch,"shorthand");
 assert.equal(scrub(a.inputs[0].system,{}).data,a.inputs[0].system);
 assert.equal(createHash("sha256").update(a.inputs[0].system).digest("hex"),"03985209f350c6c3138eca63058c41616734c4a986100bde5ed1f89cb5f4543b");
 assert.deepEqual((await play([{action:"send",text:"hello"}],[],true)).sends,["hello"]);
 assert.deepEqual(decode({remember:"idea"}).plan.actions,[{action:"remember",text:"idea"}]);
 for(const x of [{},{actions:[]},{action:"none"}])assert.equal((await play([x])).result.code,"no_action");
});
test("reject ambiguous or malformed batches before any side effects",async()=>{
 const send={action:"reply",text:"hello"};
 for(const x of ['{','[]','{"reply":"first","repl\\u0079":"second"}',{"reply":"hi",remember:"idea"},
   {message:"hello"},{reply:"hi",chat_id:42},{reply:" "},{actions:[],action:"send",text:"hello"},
   {...send,chatId:42},{actions:[send,null]},{actions:[send,{reply:"hi"}]},
   {actions:[send,{action:"remember"}]},{actions:[send,{action:"bogus"}]},
   {actions:[send,{action:"sleep",minutes:1}],afterMs:0},{...send,again:"false"}]){
   const a=await play([x,{reply:"fallback"}],[1,2]);
   assert.equal(a.result.code,"unrecognized",JSON.stringify(x));
   assert.deepEqual(a.sends,[]);
   assert.equal(a.inputs.length,1);
 }
});
test("failed, partial, uncertain and unavailable outcomes",async()=>{
 const a={action:"send",text:"ok"};
 for(const send of [async()=>({ok:false,status:403}),async()=>{throw Error();}]){
   assert.equal((await play([a],[],false,{send})).result.code,"execution_error");
   assert.equal((await play([{actions:[{action:"history"},a]}],[],false,{send})).result.code,"partial_failure");
 }
 assert.equal((await play([a],[],false,{send:async()=>({ok:false,sent:1})})).result.code,"partial_failure");
 assert.equal((await play([{reply:"ok",again:true},"{"])).result.code,"partial_failure");
 assert.equal((await play([])).result.code,"routes_unavailable");
 assert.equal(success({action:"revise"},{error:"conflict"}),false);
 assert.equal(success({action:"revise"},{id:"x",revision:2}),true);
 assert.equal(success({action:"github"},{value:{status:403}}),false);
 assert.equal(success({action:"config",op:"get"},{value:false}),true);
});
test("all dispatch families have explicit schemas and reject error receipts",()=>{
 const samples={none:{},listen:{},pause:{},sleep:{minutes:1},reply:{text:"test"},send:{text:"test"},
   remember:{text:"note"},revise:{text:"note",id:"id",revision:1},history:{},observe:{},sql:{sql:"select 1"},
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
     const env={MEMORY_DB:{prepare:()=>({all:async()=>({results:[]}),bind:()=>({run:async()=>{
       writes++;return {success:true,meta:{changes}};
     }})})},BROKER:{fetch:async()=>Response.json({value:null})}};
     const r=await think(env,{history:async()=>[],model:async()=>({raw:plan})},{messages:[]});
     assert.equal(writes,1);
     assert.equal(r.writes,changes?1:0);
     assert.equal(r.code,changes?"acted":"execution_error");
   }
 }
});
