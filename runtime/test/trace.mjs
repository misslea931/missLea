import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {setupArchive,readArchive,append,purge,ttl,scrub,recorder} from "../src/trace.mjs";
const src=readFileSync(new URL("../src/agent.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n");
const {think}=await import("data:text/javascript;base64,"+Buffer.from(src.replace(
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

async function play(raws,history=[],down=false){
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
 const result=await think(env,io,{sequence:10,now:8,messages:[],wake:"scheduled"});
 return {result,inputs,sends,events};
}
test("existing decision semantics including ignored intentions and retry reasons",async()=>{
 const lost=await play(['{"reply":"hi","remember":"idea","message":"text"}']);
 assert.equal(lost.result.code,"no_action");
 assert.equal(lost.sends.length,0);
 assert.deepEqual(lost.events.find(e=>e.kind==="accepted").data.ignored,["reply","remember","message"]);
 const cases=['{','[]','{"actions":[{"action":"reply","text":"ok"}],"again":true}','{"actions":[]}'];
 const a=await play([...cases],[1,2,3]),b=await play([...cases],[1,2,3],true);
 assert.deepEqual(a.inputs,b.inputs);
 assert.deepEqual(a.result,b.result);
 assert.deepEqual(a.sends,["ok"]);
 assert.deepEqual(a.events.filter(e=>e.kind==="reject").map(e=>e.data.reason),["json","shape"]);
 assert.deepEqual(a.events.filter(e=>e.kind==="repeat").map(e=>e.data.reason),["shrink_history_and_memory","shrink_history_and_memory","again"]);
 assert.equal(JSON.parse(a.inputs.at(-1).context).results[0].result.ok,true);
 assert.equal(scrub(a.inputs[0].system,{}).data,a.inputs[0].system);
 assert.equal(createHash("sha256").update(a.inputs[0].system).digest("hex"),"03985209f350c6c3138eca63058c41616734c4a986100bde5ed1f89cb5f4543b");
 const bad=await play(['{"actions":[{"reply":"hi"},{"action":"remember"}]}']);
 assert.equal(bad.result.code,"acted");
 assert.equal(bad.result.writes,0);
 assert.equal(bad.events.filter(e=>e.kind==="tool_result")[1].data.receipt.result.error,"content");
 const failure=await play(["invalid"]);
 assert.equal(failure.result.code,"routes_unavailable");
});
