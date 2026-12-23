import assert from "node:assert/strict";
import {migrate} from "./fixtures/migrations.mjs";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {build} from "esbuild";
import {adaptiveBatch,addWakeStats,collectEvidence,gateFixture,groundedContent,parseDream,parseSelection,scoreSelection,wakeWindow} from "../src/dream-policy.mjs";
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
const now=Date.now(),minute=60_000;

test("Dream proposals have strict provenance, attribution, and bounded admission",()=>{
 assert.ok(scoreSelection(JSON.stringify({keep:gateFixture.keep}),gateFixture).passed);
 assert.ok(scoreSelection(JSON.stringify({keep:gateFixture.keep.filter(id=>id!=="e5")}),gateFixture).passed);
 assert.equal(scoreSelection(JSON.stringify({keep:gateFixture.keep.filter(id=>id!=="e4")}),gateFixture).passed,false);
 for(const malformed of [null,'{"keep":["e1","e1"]}','{"keep":["forged"]}','{"keep":["e7"]}','{"keep":[],"content":"free text"}']){
   assert.equal(parseSelection(malformed,gateFixture.rows),null);
 }
 const rows=[
   {sequence:1,id:"attempt",kind:"telegram_delivery",at:now,detail:JSON.stringify({status:"uncertain",messageId:1})},
   {sequence:2,id:"private",kind:"input_accepted",origin:"owner",at:now,source_ref:"private"},
   {sequence:3,id:"direct",kind:"input_accepted",origin:"owner",at:now,source_ref:"direct"},
   {sequence:4,id:"dup",kind:"input_accepted",origin:"owner",at:now,source_ref:"duplicate"},
   {sequence:5,id:"claimed",kind:"input_accepted",origin:"telegram",at:now,source_ref:"direct"}
 ];
 const evidence=collectEvidence(rows,{
   private:{role:"owner",text:"Remember my password: synthetic"},
   direct:{role:"owner",text:"\u042f \u043f\u0440\u0435\u0434\u043f\u043e\u0447\u0438\u0442\u0430\u044e \u043e\u0431\u044b\u0447\u043d\u044b\u0439 \u0442\u0435\u043a\u0441\u0442."},
   duplicate:{role:"owner",text:"\u042f \u043f\u0440\u0435\u0434\u043f\u043e\u0447\u0438\u0442\u0430\u044e \u043e\u0431\u044b\u0447\u043d\u044b\u0439 \u0442\u0435\u043a\u0441\u0442."}
 });
 assert.equal(evidence.rows.length,1);
 assert.equal(evidence.sources.get("e0").id,"direct");
 assert.match(groundedContent(evidence.rows[0]),/the owner wrote: "\u042f \u043f\u0440\u0435\u0434\u043f\u043e\u0447\u0438\u0442\u0430\u044e \u043e\u0431\u044b\u0447\u043d\u044b\u0439 \u0442\u0435\u043a\u0441\u0442\."/u);
 assert.equal(evidence.through,5);
 let stats={};
 for(let wake=1;wake<20;wake++)stats=addWakeStats(stats,{wake,now,durationMs:120_000});
 const window=wakeWindow(stats,{allowed:true,nextAt:now+8*minute},now);
 assert.equal(window.canStart,true);
 assert.equal(window.busyHour,true);
 assert.equal(window.margin,5*minute);
 assert.ok(adaptiveBatch(stats,window,0)>adaptiveBatch({},wakeWindow({},{allowed:true},now),1));
 assert.equal(wakeWindow(stats,{allowed:true,nextAt:now+minute},now).canStart,false);
 assert.equal(wakeWindow(stats,{allowed:false,nextAt:now+60*minute,queued:1},now).canStart,false);
});

async function serveDreams(t,{bindings={},outboundService,routes}={}){
 const worker=await build({entryPoints:[fileURLToPath(new URL("fixtures/dreaming.mjs",import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
   name:"dreams",modules:true,script:worker.outputFiles[0].text,compatibilityDate:"2026-11-16",cf:false,
   d1Databases:{MEMORY_DB:"dreams"},bindings:{DEMO_ADMIN_TOKEN:"fixture-only",...bindings},
   ...(outboundService?{outboundService}:{}),
   durableObjects:{DreamFixture:{className:"DreamFixture",useSQLite:true},FirstDemo:{className:"HostFixture",useSQLite:true}},
   serviceBindings:{AI:{name:"dreams",entrypoint:"ModelFixture"},GROQ:{name:"dreams",entrypoint:"GroqFixture"},
     ...(routes?{BROKER:async()=>Response.json({value:routes})}:{})}
 }]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY_DB","dreams");
 await migrate(db);
 const dreams=await mf.getDurableObjectNamespace("DreamFixture","dreams");
 const hosts=await mf.getDurableObjectNamespace("FirstDemo","dreams");
 const dream=dreams.get(dreams.idFromName("memory-v1"));
 const host=hosts.get(hosts.idFromName("first-goal-free-v1"));
 const add=(id)=>db.prepare(`INSERT INTO experience_stream(id,kind,origin,at,compact,eligible,material,detail_until,expires_at,source_ref)
   VALUES(?,'input_accepted','owner',?,'{}',1,1,?,?,'dialog:1')`).bind(id,now-90*minute,now+minute,now+60*minute).run();
 return {db,dreams,dream,host,add};
}

test("separate Workerd scheduler gates live rows, checkpoints a grounded note, and prioritizes foreground",async t=>{
 const {db,dreams,dream,host,add}=await serveDreams(t);
 await add("source-one");
 const rejected=dreams.get(dreams.idFromName("failed-gate"));
 await host.update({wrongGate:true});
 const gated=await rejected.tick();
 assert.equal(gated.code,"quality_gate_semantic_reject",JSON.stringify(gated));
 assert.equal(gated.budget.attempts,1);
 assert.equal(gated.checkpoint.cursor,0);
 assert.equal(gated.checkpoint.retained,0);
 await host.update({wrongGate:false});
 assert.equal((await dream.nudge({wake:1,now,durationMs:2400})).scheduled,true);
 const report=await dream.tick();
 assert.equal(report.code,"consolidated",JSON.stringify(report));
 assert.equal(report.gates.cloudflare.passed,true);
 assert.equal(report.budget.attempts,2);
 assert.deepEqual(report.cycleLog.recent.map(({code,calls,retained})=>({code,calls,retained})),
   [{code:"consolidated",calls:2,retained:1}]);
 assert.equal(report.checkpoint.cursor,1);
 assert.equal(report.checkpoint.retained,1);
 assert.equal((await db.prepare("SELECT content FROM living_memory WHERE id='dream:source-one'").first()).content,
   "On "+new Date(now-90*minute).toISOString()+', the owner wrote: "I always prefer plain text updates."');
 assert.equal((await db.prepare("SELECT event_id FROM living_memory_sources WHERE memory_id='dream:source-one'").first()).event_id,"source-one");
 await add("source-two");
 await host.update({generation:2});
 const deferred=await dream.tick();
 assert.equal(deferred.code,"commit_deferred",JSON.stringify(deferred));
 assert.equal(deferred.checkpoint.cursor,1);
 assert.equal(await db.prepare("SELECT id FROM living_memory WHERE id='dream:source-two'").first(),null);
 const foreground=await dream.tick();
 assert.equal(foreground.code,"foreground");
 assert.equal(foreground.budget.attempts,3);
 assert.equal(foreground.cycleLog.total,3);
 assert.equal(foreground.cycleLog.calls,3);
 assert.deepEqual(foreground.cycleLog.recent.map(row=>row.code),["foreground","commit_deferred","consolidated"]);
 assert.ok(!JSON.stringify(foreground.cycleLog).includes("plain text updates"));
 const maintenance=dreams.get(dreams.idFromName("deferred-input"));
 const maintained=await host.passes();
 await host.update({generation:3,busy:false,queued:1});
 const paused=await maintenance.tick();
 assert.equal(paused.code,"foreground");
 assert.equal(paused.budget,undefined);
 assert.equal(paused.checkpoint.cursor,1);
 assert.equal(await host.passes(),maintained+1);
});

test("unapproved Gemini can pass the synthetic gate and never receive private evidence",async t=>{
 const external=[];
 const {db,dream,host,add}=await serveDreams(t,{
   bindings:{GEMINI_FREE_MODEL:"gemini-3.5-flash-lite",GEMINI_FREE_KEY:"fixture"},
   routes:[{provider:"gemini"},{provider:"cloudflare"}],
   outboundService:async request=>{
     const body=await request.json();
     const rows=JSON.parse(body.contents[0].parts[0].text).evidence;
     external.push(rows);
     return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({keep:gateFixture.keep})}]}}]});
   }
 });
 assert.equal((await dream.evaluate()).gemini.passed,true);
 await add("private-source");
 await host.update({generation:1,outage:true});
 const failed=await dream.tick();
 assert.equal(failed.code,"provider");
 assert.deepEqual(failed.routing.map(row=>[row.route,row.code]),[["gemini","private_policy"],["cloudflare","provider"]]);
 assert.equal(failed.checkpoint.cursor,0);
 assert.equal(failed.checkpoint.retained,0);
 const deferred=await dream.tick();
 assert.equal(deferred.code,"provider_cooldown");
 assert.equal(deferred.budget.attempts,3);
 assert.equal((await db.prepare("SELECT count(*) n FROM living_memory").first()).n,0);
 assert.deepEqual(external,[gateFixture.rows]);
});

test("an independently approved Gemini route can consolidate after a primary failure without duplicates",async t=>{
 const external=[];
 const {db,dreams,dream,host,add}=await serveDreams(t,{
   bindings:{GEMINI_FREE_MODEL:"gemini-3.5-flash-lite",GEMINI_FREE_KEY:"fixture",GEMINI_PRIVATE_FREE_VERIFIED:"yes"},
   outboundService:async request=>{
     assert.equal(new URL(request.url).pathname,"/v1beta/models/gemini-3.5-flash-lite:generateContent");
     const body=await request.json();
     assert.deepEqual(body.generationConfig,{responseMimeType:"application/json",maxOutputTokens:256,thinkingConfig:{thinkingLevel:"MINIMAL"}});
     const rows=JSON.parse(body.contents[0].parts[0].text).evidence;
     external.push(rows);
     return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({keep:rows.length===gateFixture.rows.length?gateFixture.keep:[rows[0].id]})}]}}],
       usageMetadata:{totalTokenCount:200}});
   }
 });
 await add("routed-source");
 await host.update({generation:1,outage:true});
 const completed=await dream.tick();
 assert.equal(completed.code,"consolidated",JSON.stringify(completed));
 assert.equal(completed.route,"gemini");
 assert.deepEqual(completed.routing.map(row=>[row.route,row.code]),[["cloudflare","provider"],["gemini","selected"]]);
 assert.equal(completed.checkpoint.cursor,1);
 assert.equal(completed.checkpoint.retained,1);
 assert.equal(completed.budget.attempts,4);
 assert.equal(external[1][0].text,"I always prefer plain text updates.");
 assert.equal((await dream.tick()).code,"idle");
 assert.equal((await db.prepare("SELECT count(*) n FROM living_memory WHERE id='dream:routed-source'").first()).n,1);
 assert.equal(external.length,2);
 await add("future-source");
 await host.update({generation:2,busy:false,wakeOnFailure:true});
 const alternate=dreams.get(dreams.idFromName("foreground-between-routes"));
 const interrupted=await alternate.tick();
 assert.equal(interrupted.code,"foreground");
 assert.equal(interrupted.checkpoint.cursor,1);
 assert.deepEqual(interrupted.routing.map(row=>[row.route,row.code]),[["cloudflare","provider"]]);
 assert.equal(external.length,2);
});

test("Dreaming admits only the pinned Groq model and preserves source attribution on fallback",async t=>{
 const model="openai/gpt-oss-120b";
 const {db,dream,host,add}=await serveDreams(t,{
   bindings:{GROQ_PRIVATE_VERIFIED:"yes",GROQ_MODELS:[model]},
   routes:[{provider:"cloudflare"},{provider:"groq",model:"openai/gpt-oss-20b"}]
 });
 await add("groq-source");
 await host.update({generation:1,outage:true});
 const result=await dream.tick();
 assert.equal(result.code,"consolidated",JSON.stringify(result));
 assert.equal(result.route,"groq");
 assert.equal(result.gates.groq.model,model);
 assert.equal(result.gates.groq.passed,true);
 assert.equal((await db.prepare("SELECT event_id FROM living_memory_sources WHERE memory_id='dream:groq-source'").first()).event_id,"groq-source");
});

test("reconstruction admits empty and memory-only reflection and rejects forged or executable output",()=>{
 const m=[{id:"m0"}],parse=data=>parseDream(JSON.stringify(data),[],m);
 assert.deepEqual(parse({}),{keep:[],notes:[]});
 assert.ok(parse({memories:[{text:"I reconsider",basis:["m0"]}]}));
 for(const note of [{basis:[]},{basis:["e77"]},{links:[{to:"m1",type:"related"}]},
   {links:[{to:"m0",type:"related",weight:2}]},{stability:-1},{action:"send"},{text:""}])
   assert.equal(parse({memories:[{text:"An interpretation",basis:["m0"],...note}]}),null);
});

test("Dreaming reinterprets recall atomically, fences revisions and leaves the original unchanged",async t=>{
 const {db,dream,host,add}=await serveDreams(t);
 await add("source");
 const iso=new Date(now).toISOString();
 const entry=(id,text,sensitivity)=>db.prepare(`INSERT INTO living_memory
   (id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at,sensitivity)
   VALUES(?,'belief',?,.8,.8,.8,.8,.8,?,?,?)`).bind(id,text,iso,iso,sensitivity);
 await db.batch([entry("earlier","My earlier impression","private"),entry("private","Restricted context","restricted"),
   db.prepare("INSERT INTO living_memory_sources VALUES('earlier','source',1,'context')"),
   db.prepare("UPDATE dreaming_checkpoint SET cursor=1"),
   db.prepare(`INSERT INTO experience_stream(id,kind,at,origin,compact,eligible,material,detail_until,expires_at)
     VALUES('recall','recall',?,'agent_action','{"memoryId":"earlier","revision":1,"mode":"read"}',1,0,?,?)`)
     .bind(now-90*minute,now+minute,now+60*minute)]);
 await host.update({scenario:"race"});
 const conflict=await dream.tick();
 assert.equal(conflict.code,"commit_deferred",JSON.stringify(conflict));
 assert.equal(conflict.checkpoint.cursor,1);
 assert.equal((await db.prepare("SELECT count(*) n FROM living_memory").first()).n,2);
 await db.prepare("UPDATE experience_stream SET compact=json_set(compact,'$.revision',2) WHERE id='recall'").run();
 const original=()=>db.prepare("SELECT * FROM living_memory WHERE id='earlier'").first();
 const before=await original();
 await host.update({scenario:"reconstruct"});
 const result=await dream.tick();
 assert.equal(result.code,"consolidated",JSON.stringify(result));
 assert.equal(result.checkpoint.cursor,2);
 assert.equal(result.checkpoint.retained,2);
 assert.equal(result.checkpoint.unstored,0);
 assert.deepEqual(await original(),before);
 const notes=await db.prepare("SELECT * FROM living_memory WHERE origin='dream' ORDER BY seq").all();
 assert.deepEqual(notes.results.map(r=>r.kind),["interpretation","interpretation"]);
 assert.equal(notes.results[0].gist,"An exception");
 const edge=await db.prepare("SELECT source,target,type,weight FROM living_memory_edges").first();
 assert.deepEqual(edge,{source:notes.results[0].id,target:"earlier",type:"contradicts",weight:.7});
 await db.prepare("DELETE FROM living_memory WHERE id='earlier'").run();
 assert.equal((await db.prepare("SELECT count(*) n FROM living_memory_sources WHERE event_id='source'").first()).n,2);
 assert.equal((await dream.tick()).code,"idle");
 await add("no-result");
 await host.update({scenario:"empty"});
 const empty=await dream.tick();
 assert.equal(empty.checkpoint.cursor,3);
 assert.equal(empty.checkpoint.retained,2);
 assert.equal(empty.lastYield,0);
});

test("twelve simulated years of independent reconstructions outlive originals and stale links",async t=>{
 const {db,dream,host}=await serveDreams(t);
 await host.update({scenario:"evolve"});
 const iso=new Date(now).toISOString(),halfYear=182.625*86400000;
 await db.prepare(`INSERT INTO living_memory
   (id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at,strength_at)
   VALUES('origin','belief','An initial impression',.7,.6,.7,.5,.75,?,?,?)`).bind(iso,iso,now).run();
 let id="origin";
 for(let i=1;i<=24;i++){
   // Move every decay clock back together. The workerd alarm still runs on wall time.
   await db.batch([
     db.prepare("UPDATE living_memory SET strength_at=strength_at-?").bind(halfYear),
     db.prepare("UPDATE living_memory_edges SET born_at=born_at-?").bind(halfYear),
     db.prepare("UPDATE experience_stream SET expires_at=expires_at-?,detail_until=detail_until-?,at=at-?").bind(halfYear,halfYear,halfYear),
     db.prepare(`INSERT INTO experience_stream(id,kind,at,origin,compact,eligible,material,detail_until,expires_at)
       VALUES(?,'recall',?,'agent_action',?,1,0,?,?)`)
       .bind("recall-"+i,now-90*minute+i,JSON.stringify({memoryId:id,revision:1,mode:"read"}),now+10*minute,now+60*minute)
   ]);
   const reply=await dream.tick();
   assert.equal(reply.code,"consolidated",JSON.stringify(reply));
   assert.equal(reply.checkpoint.cursor,i);
   assert.equal(reply.checkpoint.retained,i);
   id="reflection:"+i+":0";
 }
 const {memoryAction}=await import("../src/living-memory.mjs");
 const read=id=>memoryAction(db,{action:"memory",op:"read",id});
 assert.equal((await read("origin")).error,"memory_missing");
 const last=(await read(id)).memory;
 assert.equal(last.sources.length,24);
 assert.equal(last.revision,1);
 assert.equal((await db.prepare("SELECT count(*) n FROM living_memory WHERE revision=1").first()).n,25);
 assert.equal((await db.prepare("SELECT count(*) n FROM living_memory_edges").first()).n,24);
 assert.equal((await db.prepare("SELECT material_count FROM experience_meta").first()).material_count,0);
 assert.equal((await dream.tick()).code,"idle");
});


test("passive perceptions and recollections accompany only an admitted dream and share its commit fence",async t=>{
 const {db,dream,host,add}=await serveDreams(t);
 const iso=new Date(now).toISOString();
 const passive=(id,kind,fields)=>db.prepare(`INSERT INTO experience_stream(id,kind,at,origin,compact,detail,eligible,material,detail_until,expires_at)
 VALUES(?,?,?,'host',?,?,0,0,?,?)`).bind(id,kind,now-120*minute,JSON.stringify(fields),JSON.stringify(fields),now+60*minute,now+120*minute);
 const card={id:"space:00000000000000000001",lane:"common",revision:1,source:"space",title:"Faint stars"};
 const recall={memoryId:"old",mode:"context",form:"full",revision:1,via:"spontaneous",characters:12};
 await db.batch([db.prepare(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
  VALUES('old','experience','River lights',.8,.7,.5,.5,.5,?,?)`).bind(iso,iso),
  passive("duplicate","perception",card),passive("view","perception",card),passive("shown","recall",recall),
  passive("stale","recall",{...recall,revision:2}),passive("self","perception",{...card,lane:"self",title:"Ignored"})]);
 const idle=await dream.tick();
 assert.equal(idle.code,"idle");
 assert.equal(idle.checkpoint.cursor,0);
 assert.equal(idle.cycleLog.recent[0].calls,0);
 await add("source");
 await host.update({scenario:"withdraw"});
 const stale=await dream.tick();
 assert.equal(stale.code,"commit_deferred",JSON.stringify(stale));
 assert.equal(stale.checkpoint.cursor,0);
 assert.equal(await db.prepare("SELECT count(*) n FROM living_memory WHERE origin='dream'").first("n"),0);
 await db.prepare("UPDATE experience_stream SET detail_until=? WHERE id='view'").bind(now+60*minute).run();
 await host.update({scenario:"impressions"});
 const ok=await dream.tick();
 assert.equal(ok.code,"consolidated",JSON.stringify(ok));
 assert.equal(ok.cycleLog.recent[0].impressions,2);
 assert.equal(ok.cycleLog.recent[0].calls,1);
 assert.equal(ok.checkpoint.cursor,6);
 assert.equal(ok.checkpoint.unstored,0);
 assert.equal(ok.checkpoint.retained,1);
 assert.deepEqual((await db.prepare("SELECT event_id,role FROM living_memory_sources ORDER BY event_id").all()).results,
   [{event_id:"shown",role:"context"},{event_id:"source",role:"evidence"},{event_id:"view",role:"context"}]);
 assert.equal(await db.prepare("SELECT material_count FROM experience_meta").first("material_count"),1);
 assert.equal((await dream.tick()).code,"idle");
});
