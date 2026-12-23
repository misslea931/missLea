import {createHash,generateKeyPairSync,sign} from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {maintainExperience} from "../src/experience.mjs";
import {migrate} from "./fixtures/migrations.mjs";
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
const token="a".repeat(40);
const common={modules:true,compatibilityDate:"2026-11-16",cf:false};
const bundle=async path=>(await build({entryPoints:[fileURLToPath(new URL(path,import.meta.url))],
  bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
test("SQLite migration, RPC, uncapped actions, plain Telegram, native rearm and memory",async t=>{
 let listen=false,mailCursor="10";
 const outbound=[],profiles=[],commits=[];
 let sha="1".repeat(40),attempts=0;
 const broker=async req=>{
   const d=await req.json();
   if(d.action==="gmail"&&d.op==="changes")return Response.json({value:{cursor:mailCursor,items:d.cursor?[{id:"mail-id",sender:"test@example.test"}]:[]}});
   assert.equal(d.action,"github");
   assert.equal(d.api,true);
   const path="/repos/misslea931/misslea931.github.io/contents/latest.json";
   if(d.method==="GET"){
     assert.equal(d.path,path+"?ref=observatory");
     return Response.json({value:{status:200,data:sha}});
   }
   assert.equal(d.path,path);
   assert.equal(d.body.branch,"observatory");
   assert.equal(d.body.sha,sha);
   if(++attempts===1)return Response.json({value:{status:503}});
   const text=Buffer.from(d.body.content,"base64").toString();
   sha=createHash("sha1").update("blob "+Buffer.byteLength(text)+"\0"+text).digest("hex");
   commits.push(JSON.parse(text));
   // Wake 27 is accepted by GitHub but the client loses the acknowledgement.
   if(attempts===3)return Response.json({error:"unavailable"});
   return Response.json({value:{status:200,data:sha}});
 };
 const {privateKey,publicKey}=generateKeyPairSync("ed25519");
 const TRACE_READER=Buffer.from(publicKey.export({format:"jwk"}).x,"base64url").toString("base64");
 const id="37076c53-8440-40bb-a773-c67ffe988ee3";
 const [hostScript,agentScript]=await Promise.all([bundle("fixtures/free.mjs"),bundle("fixtures/traced-agent.mjs")]);
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {...common,name:"host",script:hostScript,
    d1Databases:{MEMORY_DB:id},serviceBindings:{AGENT:"agent",BROKER:broker},durableObjects:{FirstDemo:{className:"Fixture",useSQLite:true}},
    bindings:{TRACE_READER,DEMO_ADMIN_TOKEN:token,TELEGRAM_OWNER_ID:"42",TELEGRAM_WEBHOOK_SECRET:token,TELEGRAM_BOT_TOKEN:"fixture"},
    outboundService:async r=>{
      const {hostname,pathname}=new URL(r.url);
      assert.equal(hostname,"api.telegram.org");
      if(pathname.endsWith("/getMe"))return Response.json({ok:true,result:{username:"missleademobot"}});
      if(pathname.endsWith("/getWebhookInfo"))return Response.json({ok:true,result:{url:"https://misslea-first-demo.misslea931.workers.dev/telegram"}});
      if(pathname.endsWith("/getChat"))return Response.json({ok:true,result:{id:42,type:"private"}});
      const body=await r.json();
      if(body.allow_paid_broadcast)return new Response("",{status:403});
      outbound.push(body.text);return Response.json({ok:true,result:{chat:{id:42},message_id:7}});
    }},
  {...common,name:"agent",script:agentScript,
    serviceBindings:{BROKER:async req=>{
     const d=await req.json();
     if(d.action==="config"&&d.id==="wake")return Response.json({value:null});
     if(d.action==="config")return Response.json({value:[{profile:"any-model",model:"chosen"},{provider:"cloudflare",decisionMode:"json"}]});
     if(d.action==="api"&&listen)return Response.json({value:{data:{actions:[{tool:"sleep",arguments:{}}]}}});
     if(d.action==="api"){
       profiles.push(d.body.model);
       return Response.json({value:{status:429}});
     }
     return Response.json({value:{}});
    }}}
 ]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY_DB","host");
 await migrate(db);
 const ns=await mf.getDurableObjectNamespace("FirstDemo","host");
 const object=ns.get(ns.idFromName("first-goal-free-v1"));
 const probe=await object.channels();
 assert.deepEqual({blocked:probe.blocked,media:probe.media,other:probe.other,model:probe.model},{blocked:403,media:"owner",other:"telegram",model:"@cf/other/model"});
 await object.seed();
 const setup=await mf.dispatchFetch("https://local/setup-observatory",{method:"POST",headers:{authorization:"Bearer "+token}});
 assert.equal((await setup.json()).ready,true);
 const status=async()=>await object.status();
 const post=async(from,id=5)=>mf.dispatchFetch("https://local/telegram",{method:"POST",
   headers:{"x-telegram-bot-api-secret-token":token},
   body:JSON.stringify({update_id:id,message:{text:"Hello",from:{id:from,is_bot:false},
     chat:from===42?{id:from,type:"private"}:{id:-17,type:"group"}}})});
 const scheduled=(await status()).nextAt;
 const defaults=await object.runtime(null,{op:"status"});
 assert.equal(defaults.fallbackMs,7200000);
 assert.equal(defaults.mail.interval,120000);
 assert.equal((await object.runtime(0,{op:"set",retryMs:12})).error,"expired");
 assert.equal((await status()).nextAt,scheduled);
 assert.equal((await status()).physicalAlarm,scheduled);
 assert.equal((await status()).wakes,25);
 assert.equal((await (await post(42)).json()).accepted,true);
 assert.equal((await (await post(42)).json()).accepted,false);
 for(let i=0;i<80&&((await status()).recentWakes??[]).length<2;i++)await new Promise(r=>setTimeout(r,100));
 const s=await status();
 assert.ok(s.wakes>=27,JSON.stringify(s));
 assert.deepEqual((await object.history()).slice(0,2).map(m=>m.role),["owner","lea"]);
 assert.equal(s.lastOutcome,"no_action");
 assert.equal(s.memoryWrites,514);
 assert.deepEqual(profiles,Array(s.wakes-25).fill("chosen"));
 assert.deepEqual(outbound.map(x=>x.length),[4095,2,2]);
 assert.equal(s.nextAt,s.physicalAlarm);
 assert.equal((await db.prepare("SELECT length(content) n FROM living_memory").first()).n,16500);
 const v=await object.observe();
 const old=await mf.dispatchFetch("https://local/observatory",{redirect:"manual"});
 assert.equal(old.status,302);
 assert.equal(old.headers.get("location"),"https://raw.githubusercontent.com/misslea931/misslea931.github.io/observatory/latest.json");
 assert.equal((await mf.dispatchFetch("https://local/publish-observatory",{method:"POST"})).status,401);
 assert.equal((await mf.dispatchFetch("https://local/memory-status")).status,401);
 for(let i=0;i<80&&commits.length<2;i++)await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(commits.map(c=>c.total),[26,27]);
 assert.equal(commits[0].wakes.at(-1).wake,26);
 assert.equal(commits[0].wakes.at(-1).trigger,"telegram_reactive");
 assert.equal(commits[0].wakeRouting.reactive,1);
 assert.equal(commits[0].wakeRouting.deferred,0);
 assert.equal(commits[0].social[0].outgoing,3);
 assert.equal(commits[1].wakes.at(-1).wake,27);
 assert.equal(commits[1].next,s.nextAt);
 assert.equal(commits[1].clock,true);
 assert.equal(commits[1].active,false);
 assert.equal(commits[1].wakes.at(-2).actions.remember,1);
 for(const privateText of ["Hello","XXXX","chosen","any-model",token,"fixture","payload","chat_id","update_id"])assert.ok(!JSON.stringify(commits).includes(privateText));
 const experienceIds=(await db.prepare("SELECT id FROM experience_stream WHERE kind='input_accepted'").all()).results;
 assert.equal(experienceIds.length,1);
 for(const {id} of experienceIds)assert.ok(!JSON.stringify(commits).includes(id));
 assert.ok(commits[1].memory.experience.recorded>=2);
 assert.equal(commits[1].memory.dreaming.retained,0);
 // The trace is read from its own object. Neither the admin bearer nor a
 // valid signature for a different path provides access.
 const trace=(path,signedPath=path,time=Date.now())=>mf.dispatchFetch("https://local"+path,{headers:{
   "x-trace-time":String(time),"x-trace-signature":sign(null,Buffer.from("misslea-trace-v1\n"+signedPath+"\n"+time),privateKey).toString("base64")}});
 const path="/runtime-trace/26";
 assert.equal((await mf.dispatchFetch("https://local"+path,{headers:{authorization:"Bearer "+token}})).status,401);
 assert.equal((await trace(path,path+"0")).status,401);
 assert.equal((await trace(path,path,Date.now()-40000)).status,401);
 const page=await trace("/runtime-trace");assert.equal(page.status,200);const list=await page.json();
 assert.ok(list.items.some(row=>row.wake===26));
 assert.equal(list.ttl,259200000);
 assert.ok(list.cleanup>s.nextAt);
 const record=await (await trace(path)).json();
 assert.equal(record.complete,true);
 const events=record.events;
 assert.equal(events.find(e=>e.kind==="wake_routing").data.trigger.cause,"telegram_reactive");
 const types=events.map(e=>e.kind==="agent"?e.data.kind:e.kind);
 assert.deepEqual(types.filter(x=>["request","response","accepted","repeat","reject","stop"].includes(x)),
   ["reject","request","response","accepted","repeat","request","response","accepted","stop"]);
 assert.equal(events.at(-1).data.code,"acted");
 const inputs=events.filter(e=>e.kind==="request").map(e=>e.data.body.messages);
 const firstContext=JSON.parse(inputs[0][1].content);
 const repeatedContext=JSON.parse(inputs[1][1].content);
 assert.equal(firstContext.currentInput.newEvents.length,1);
 assert.equal(firstContext.history.pastDialogue.length,0);
 assert.equal(repeatedContext.work.receipts.length,3);
 assert.equal(repeatedContext.currentInput.newEvents.find(event=>event.role==="owner").reply.state,"served");
 assert.equal(repeatedContext.work.receipts.find(receipt=>receipt.action==="reply").result.sent,2);
 assert.ok(events.some(e=>e.data?.kind==="context"&&e.data.data.inputBytes<=e.data.data.maxRequestBytes));
 assert.equal(events.filter(e=>e.data?.kind==="tool_result").length,3);
 assert.equal(events.find(e=>e.data?.kind==="repeat").data.data.reason,"again");
 assert.equal(events.find(e=>e.data?.kind==="reject").data.data.status,429);
 assert.ok(!JSON.stringify(record).includes(token));
 assert.equal((await trace("/runtime-trace/25")).status,404);
 const second=await (await trace("/runtime-trace/27")).json();
 assert.ok(second.events.some(e=>e.kind==="trace_read"&&e.data.wake===26));
 assert.equal(second.events.find(e=>e.kind==="request").data.body.messages[1].content.includes("trace_read"),false);
 assert.equal((await status()).nextAt,s.nextAt);
 const recovered=await object.exportReading();
 assert.equal(recovered.ok,true);
 assert.equal(attempts,3);
 const after=await status();
 for(const k of ["wakes","nextAt","physicalAlarm","replies","memoryWrites","status","hasInFlight"])assert.equal(after[k],s[k]);
 assert.equal((await object.exportReading()).ok,true);
 assert.equal(attempts,3);
 assert.equal(v.memory.n,1);
 assert.equal(v.memory.days[0][1],1);
 assert.equal(v.people,1);
 assert.equal(v.social[0].outgoing,3);
 assert.equal(v.wakes.at(-2).actions.remember,1);
 assert.equal(v.wakes.at(-2).calls.gemma,2);
 for(const privateText of ["Hello","XXXX","chosen","any-model",token,"fixture"])assert.ok(!JSON.stringify(v).includes(privateText));
 assert.ok((await object.transport()).delivered);assert.ok((await object.transport()).delivered);
 assert.equal(outbound.length,4);assert.equal((await status()).replies,3);
 const p=await object.probe();assert.ok(p.db && p.rpc && p.vault && p.decisionContract);
 const projected=await (await mf.dispatchFetch("https://local/probe",{
   method:"POST",headers:{authorization:"Bearer "+token}})).json();
 assert.equal(projected.executionVersion,9);
 assert.match(projected.promptDigest,/^[a-f0-9]{64}$/);
 assert.equal(projected.identityOpening,true);
 assert.equal(projected.localSubscriptionBinding,false);
 assert.equal(projected.contextFidelity,true);
 listen=true;
 await post(42,101);
 for(let i=0;i<100&&(await status()).mode!=="listening";i++)await new Promise(r=>setTimeout(r,50));
 const waiting=await status();
 assert.equal(waiting.mode,"listening");
 assert.equal(waiting.physicalAlarm,waiting.nextAt);
 assert.ok(waiting.nextAt>Date.now());
 await object.enqueue({id:"external",source:"external",data:{sender:10},kind:"example",role:"external"});
 await post(31,102);
 assert.equal((await status()).queuedEvents,waiting.queuedEvents+2);
 assert.equal((await status()).physicalAlarm,waiting.nextAt);
 await post(42,103);
 let completed=await status();
 for(let i=0;i<100&&(completed.wakes===waiting.wakes||completed.hasInFlight);i++){
   await new Promise(r=>setTimeout(r,50));
   completed=await status();
 }
 assert.equal(completed.wakes,waiting.wakes+1);
 assert.equal(completed.hasInFlight,false);
 assert.equal(completed.queuedEvents,waiting.queuedEvents+2);
 assert.equal(completed.lifecycle.held,waiting.lifecycle.held+1);
 await object.control("pause");
 await post(42,104);
 assert.equal((await status()).physicalAlarm,null);
 assert.equal((await status()).mode,"paused");
 const help=await object.help({op:"request",text:"Manual test",url:"https://service.test/start"});
 assert.equal(help.status,"pending");assert.equal(help.notified,true);
 assert.equal((await object.help({op:"status",id:help.id})).status,"pending");
 assert.equal((await status()).physicalAlarm,null);
 const complete=()=>mf.dispatchFetch("https://local/telegram",{method:"POST",
   headers:{"x-telegram-bot-api-secret-token":token},
   body:JSON.stringify({update_id:107,message:{text:"/help_done "+help.id,from:{id:42,is_bot:false},chat:{id:42,type:"private"}}})});
 assert.equal((await (await complete()).json()).accepted,true);
 assert.equal((await (await complete()).json()).accepted,false);
 assert.equal((await object.help({op:"status",id:help.id})).status,"done");
 const command=async(text,from,id)=>{
   const response=await mf.dispatchFetch("https://local/telegram",{method:"POST",
     headers:{"x-telegram-bot-api-secret-token":token},
     body:JSON.stringify({update_id:id,message:{text,from:{id:from,is_bot:false},chat:{id:from,type:"private"}}})});
   return response.json();
 };
 const flags=async()=>{const {active,done,saved}=await object.githubStatus();return {active,done,saved};};
 await command("/help_github",32,110);
 assert.deepEqual(await flags(),{active:false,done:false,saved:false});
 assert.equal((await command("/help_github",42,111)).accepted,true);
 assert.deepEqual(await flags(),{active:true,done:false,saved:false});
 const ticket={id:outbound.at(-1).match(/help_done ([a-f0-9-]+)/)[1]};
 await command("/help_done "+ticket.id,32,112);
 assert.equal((await object.githubStatus()).saved,false);
 await command("/help_done "+ticket.id,42,113);
 assert.deepEqual(await flags(),{active:false,done:true,saved:true});
 const beforeMail=(await status()).queuedEvents;
 const watcher=ns.get(ns.idFromName("gmail-watch-v1"));
 assert.equal((await watcher.watch(true)).enabled,true);
 await watcher.setPolling(null);
 assert.equal((await watcher.watchStatus()).alarm,null);
 assert.equal((await watcher.watchStatus()).enabled,false);
 await watcher.setPolling(240000);
 assert.equal((await watcher.watchStatus()).interval,240000);
 mailCursor="11";
 assert.equal((await watcher.watch()).ok,true);
 assert.equal((await watcher.watch()).ok,true);
 assert.equal((await status()).queuedEvents,beforeMail+1);
 assert.equal((await status()).physicalAlarm,null);

 // Time-compress a retention cycle in the isolated database.
 const now=Date.now();
 const [expired]=experienceIds;
 const compacted=await db.prepare("SELECT id FROM experience_stream WHERE kind='input_accepted' AND id<>? LIMIT 1").bind(expired.id).first();
 const beforeRetention=await db.prepare("SELECT material_count,compacted,expired FROM experience_meta WHERE id=1").first();
 await db.batch([
   db.prepare("UPDATE experience_stream SET expires_at=?,detail_until=? WHERE id=?").bind(now-1,now-1,expired.id),
   db.prepare("UPDATE experience_stream SET detail_until=? WHERE id=?").bind(now-1,compacted.id)
 ]);
 assert.equal((await object.dreamMaintain("invalid")).ok,false);
 assert.ok(await db.prepare("SELECT id FROM experience_stream WHERE id=?").bind(expired.id).first());
 assert.equal((await object.dreamMaintain(token)).ok,true);
 assert.ok(await db.prepare("SELECT id FROM experience_stream WHERE id=?").bind(expired.id).first());
 await maintainExperience(db,now,true);
 assert.equal(await db.prepare("SELECT id FROM experience_stream WHERE id=?").bind(expired.id).first(),null);
 const afterCompaction=await db.prepare("SELECT detail,source_ref,compact FROM experience_stream WHERE id=?").bind(compacted.id).first();
 assert.equal(afterCompaction.detail,null);
 assert.equal(afterCompaction.source_ref,null);
 assert.equal(typeof afterCompaction.compact,"string");
 const afterRetention=await db.prepare("SELECT material_count,compacted,expired FROM experience_meta WHERE id=1").first();
 assert.equal(afterRetention.material_count,beforeRetention.material_count);
 assert.equal(afterRetention.compacted,beforeRetention.compacted+2);
 assert.equal(afterRetention.expired,beforeRetention.expired+1);
});

test("cryptography uses the protected broker binding and returns public results",async()=>{
 const source=(await build({stdin:{contents:'import {execute} from "../src/agent.mjs"; export default {async fetch(req,env){return Response.json(await execute(env,{},await req.json()));}}',
   resolveDir:fileURLToPath(new URL(".",import.meta.url))},bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
 const commands=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{...common,name:"crypto-fixture",script:source,serviceBindings:{
   TOOLS:()=>{throw Error("mutable tool path");},
   BROKER:async req=>{commands.push(await req.json());return Response.json({value:{algorithm:"Ed25519",publicKey:"ab".repeat(32),signature:"cd".repeat(64)}});}
 }}]}));
 try{
   const action={action:"crypto",op:"sign",id:"openagentforum",text:"test"};
   const result=await mf.dispatchFetch("https://local/",{method:"POST",body:JSON.stringify(action)});
   assert.equal((await result.json()).value.signature,"cd".repeat(64));
   assert.deepEqual(commands,[action]);
 }finally{await mf.dispose();}
});
