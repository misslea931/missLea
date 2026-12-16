import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {build} from "esbuild";
import {migrate} from "./fixtures/migrations.mjs";
import {
 coalesceMs,evaluateWakePolicy,finishWakeSchedule,probeWakePolicy,resolveWakeRoute,routeAcceptedWake,
 saveWakeIngress,scheduleWake,setupWakeIngress,takeWakeTrigger,wakeIngress
} from "../src/wake-policy.mjs";

const owner={id:1,source:"telegram",role:"owner",text:"A direct message",
 update:{message:{from:{id:42,is_bot:false},chat:{id:42,type:"private"}}}};
const external={id:"mail:1",source:"external",kind:"gmail",role:"external"};
const hour=3600000;
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");

test("direct owner defaults, delegation and policy failures are distinguishable",async()=>{
 assert.equal(probeWakePolicy(),true);
 assert.deepEqual(evaluateWakePolicy(owner,null),{wake:true,reason:"trusted_direct"});
 assert.deepEqual(evaluateWakePolicy({...owner,role:"telegram"},{rules:[]}),{wake:false,reason:"default_defer"});
 assert.deepEqual(evaluateWakePolicy({...owner,update:{message:{...owner.update.message,chat:{id:42,type:"group"}}}},null),
   {wake:false,reason:"default_defer"});
 assert.deepEqual(evaluateWakePolicy(owner,{default:false}),{wake:false,reason:"configured_default"});
 const policy={rules:[{source:"telegram",contains:"direct",wake:false},{source:"telegram",wake:true},
   {source:"external",kind:"gmail",wake:true}]};
 assert.deepEqual(evaluateWakePolicy(owner,policy),{wake:false,reason:"rule",rule:0});
 assert.deepEqual(evaluateWakePolicy(external,policy),{wake:true,reason:"rule",rule:2});
 assert.deepEqual(evaluateWakePolicy(owner,{rules:false}),{wake:false,reason:"policy_unavailable"});
 assert.deepEqual(await resolveWakeRoute(async()=>{throw Error();}),{wake:false,reason:"hook_unavailable"});
 assert.deepEqual(await resolveWakeRoute(async()=>({wake:"true"})),{wake:false,reason:"hook_invalid"});
 assert.deepEqual(await resolveWakeRoute(async()=>true),{wake:true,reason:"custom_hook"});
});

test("nearby arrivals share one anchored alarm and retain physical trigger provenance",()=>{
 const state={mode:"active",nextAt:2*hour};
 const positive=evaluateWakePolicy(owner,null),negative=evaluateWakePolicy(external,null);
 assert.deepEqual(routeAcceptedWake(state,negative,"external",100),{disposition:"deferred",dueAt:2*hour});
 assert.deepEqual(routeAcceptedWake(state,positive,"telegram",200),{disposition:"armed",dueAt:200+coalesceMs});
 assert.deepEqual(routeAcceptedWake(state,positive,"telegram",900),{disposition:"coalesced",dueAt:200+coalesceMs});
 assert.deepEqual(takeWakeTrigger(state),{cause:"telegram_reactive",dueAt:200+coalesceMs,coalesced:1});
 const earlier={mode:"active",nextAt:500};
 assert.equal(routeAcceptedWake(earlier,positive,"telegram",300).disposition,"earlier_alarm");
 assert.deepEqual(takeWakeTrigger(earlier),{cause:"scheduled",dueAt:500,coalesced:0});
 assert.deepEqual(state.wakeRouting,{accepted:3,reactive:2,deferred:1,coalesced:1,errors:0,suppressed:0});
 const listening={mode:"listening",nextAt:null};
 routeAcceptedWake(listening,positive,"telegram",100);
 assert.equal(listening.mode,"active");
 assert.equal(listening.nextAt,100+coalesceMs);
});

test("a wake in flight keeps its watchdog and explicit pause wins over reaction and recovery",()=>{
 const t=1000,state={mode:"active",pending:{sequence:42,expires:t+hour},nextAt:t+hour};
 const positive=evaluateWakePolicy(owner,null);
 assert.equal(routeAcceptedWake(state,positive,"telegram",t).disposition,"after_active");
 routeAcceptedWake(state,positive,"telegram",t+50);
 assert.equal(takeWakeTrigger(state).cause,"retry");
 assert.equal(state.nextAt,t+hour);
 delete state.pending;
 finishWakeSchedule(state,t+100,{listen:true},2*hour);
 assert.equal(state.mode,"active");
 assert.deepEqual(takeWakeTrigger(state),{cause:"telegram_reactive",dueAt:t+coalesceMs,coalesced:1});
 finishWakeSchedule(state,t+300,{},2*hour,0,30000);
 assert.equal(state.nextAt,t+30300);
 assert.equal(state.alarmCause,"recovery");
 finishWakeSchedule(state,t+300,{afterMs:60000},2*hour,2,30000);
 assert.equal(state.nextAt,t+60300);
 assert.equal(state.alarmCause,"agent_schedule");
 state.interruptWake={cause:"telegram_reactive",dueAt:t+500,coalesced:0};
 finishWakeSchedule(state,t+600,{pause:true},2*hour,2,30000);
 assert.equal(state.mode,"agent_paused");
 assert.equal(state.nextAt,null);
 assert.equal(routeAcceptedWake(state,positive,"telegram",t+700).disposition,"inactive");
 assert.equal(state.nextAt,null);
 scheduleWake(state,t+1000,"operator");
 assert.equal(takeWakeTrigger(state).cause,"operator");
});

test("private ingress receipts are bounded and carry no content",()=>{
 const db=new DatabaseSync(":memory:");
 const sql={exec(statement,...args){
   const stmt=db.prepare(statement);
   return statement.startsWith("SELECT")?{toArray:()=>stmt.all(...args)}:stmt.run(...args);
 }};
 setupWakeIngress(sql);
 const route={receivedAt:35,acceptedAt:50,disposition:"armed",dueAt:1550,policy:{wake:true,reason:"trusted_direct"}};
 saveWakeIngress(sql,owner,route,50);
 const result=wakeIngress(sql,[external,owner],60);
 assert.deepEqual(result,[{source:"telegram",id:1,...route}]);
 assert.equal(JSON.stringify(result).includes(owner.text),false);
 assert.deepEqual(wakeIngress(sql,[owner],73*hour),[]);
 saveWakeIngress(sql,external,{disposition:"deferred"},73*hour);
 assert.equal(db.prepare("SELECT count(*) n FROM wake_ingress").get().n,1);
 db.close();
});

test("Workerd coalesces real ingress into one native wake and honors explicit deferral",async t=>{
 const bundled=await build({entryPoints:[fileURLToPath(new URL("fixtures/wake.mjs",import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"});
 const token="test-token";
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
   name:"wake",modules:true,script:bundled.outputFiles[0].text,compatibilityDate:"2026-11-16",cf:false,
   d1Databases:{MEMORY_DB:"wake"},
   bindings:{DEMO_ADMIN_TOKEN:token,TELEGRAM_OWNER_ID:"42",TELEGRAM_WEBHOOK_SECRET:token},
   durableObjects:{FirstDemo:{className:"WakeFixture",useSQLite:true}}
 }]}));
 t.after(()=>mf.dispose());
 await migrate(await mf.getD1Database("MEMORY_DB"));
 const space=await mf.getDurableObjectNamespace("FirstDemo");
 const host=space.getByName("first-goal-free-v1");
 await host.seed();
 const natural=(await host.status()).physicalAlarm;
 const post=id=>mf.dispatchFetch("https://local/telegram",{method:"POST",
   headers:{"x-telegram-bot-api-secret-token":token},
   body:JSON.stringify({update_id:id,message:{...owner.update.message,text:"Fixture input"}})});
 assert.equal((await (await post(1)).json()).accepted,true);
 const first=(await host.status()).physicalAlarm;
 assert.ok(first<natural);
 assert.equal((await (await post(2)).json()).accepted,true);
 assert.equal((await host.status()).physicalAlarm,first);
 for(let i=0;i<60&&!(await host.status()).recentWakes?.length;i++)await delay(80);
 const finished=await host.status();
 const job=await host.lastFixtureWake();
 assert.equal(finished.wakes,26);
 assert.deepEqual(job.ids,[1,2]);
 assert.deepEqual(job.trigger,{cause:"telegram_reactive",dueAt:first,coalesced:1});
 await host.setPolicy({default:false});
 assert.equal((await (await post(3)).json()).accepted,true);
 const deferred=await host.status();
 assert.equal(deferred.physicalAlarm,finished.physicalAlarm);
 assert.equal(deferred.wakeRouting.coalesced,1);
 assert.equal(deferred.wakeRouting.deferred,1);
});
