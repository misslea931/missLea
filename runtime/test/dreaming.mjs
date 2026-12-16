import assert from "node:assert/strict";
import {migrate} from "./fixtures/migrations.mjs";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {build} from "esbuild";
import {adaptiveBatch,addWakeStats,collectEvidence,gateFixture,groundedContent,parseSelection,scoreSelection,wakeWindow} from "../src/dream-policy.mjs";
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

test("separate Workerd scheduler gates live rows, checkpoints a grounded note, and prioritizes foreground",async t=>{
 const worker=await build({entryPoints:[fileURLToPath(new URL("fixtures/dreaming.mjs",import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
   name:"dreams",modules:true,script:worker.outputFiles[0].text,compatibilityDate:"2026-11-16",cf:false,
   d1Databases:{MEMORY_DB:"dreams"},bindings:{DEMO_ADMIN_TOKEN:"fixture-only"},
   durableObjects:{DreamFixture:{className:"DreamFixture",useSQLite:true},FirstDemo:{className:"HostFixture",useSQLite:true}},
   serviceBindings:{AI:{name:"dreams",entrypoint:"ModelFixture"}}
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
