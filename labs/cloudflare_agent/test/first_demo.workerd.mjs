import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
// Use the workerd implementation coupled to the pinned Wrangler version.
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
const token="a".repeat(40);
const auth={authorization:"Bearer "+token};
const repository=fileURLToPath(new URL("../../../",import.meta.url));
const modules=[
  "fixtures/demo-fixture.mjs",
  "../src/first_demo.mjs","../src/demo_policy.mjs","../src/demo_operator.mjs","../src/demo_routes.mjs","../src/demo_memory_check.mjs",
  "../../living_memory/src/manager.mjs","../../living_memory/src/d1.mjs"
].map(path=>({type:"ESModule",path:fileURLToPath(new URL(path,import.meta.url))}));
const migration=new URL("../../living_memory/migrations/0001_living_memory.sql",import.meta.url);

test("workerd commits and executes a real SQLite DO alarm, then safely rearms it",async t=>{
  const entered=Promise.withResolvers();
  const release=Promise.withResolvers();
  let requests=0;
  const outboundService=async request=>{
    assert.equal(new URL(request.url).hostname,"generativelanguage.googleapis.com");
    requests++;
    entered.resolve();
    await release.promise;
    return Response.json({candidates:[{content:{parts:[{text:'{"action":"sleep","minutes":15}'}]}}]});
  };
  const options=convertV4MiniflareOptions({
    outboundService,
    modules,modulesRoot:repository,compatibilityDate:"2026-11-16",
    cf:false,durableObjects:{FirstDemo:{className:"DemoFixture",useSQLite:true}},
    d1Databases:{MEMORY_DB:"37076c53-8440-40bb-a773-c67ffe988ee3"},
    bindings:{FREE_CLOUDFLARE_VERIFIED:"yes",FREE_GEMINI_VERIFIED:"yes",
      DEMO_ADMIN_TOKEN:token,GEMINI_FREE_MODEL:"gemini-3.5-flash-lite",GEMINI_FREE_KEY:"g".repeat(36),
      TELEGRAM_BOT_TOKEN:"123456789:"+"X".repeat(35),TELEGRAM_WEBHOOK_SECRET:"b".repeat(40),
      TELEGRAM_OWNER_ID:"42"}
  });
  const mf=new Miniflare(options);
  t.after(()=>mf.dispose());
  const sql=await readFile(migration,"utf8");
  const db=await mf.getD1Database("MEMORY_DB");
  // D1 exec treats lines as separate statements; emulated D1 batch accepts each
  // complete SQL statement, including the semicolons within trigger bodies.
  const logical=sql.replace(/^--.*$/mg,"").split(/;\n(?=CREATE |$)/)
    .map(s=>s.trim()).filter(Boolean);
  await db.batch(logical.map(statement=>db.prepare(statement)));
  const req=(path,method="GET")=>mf.dispatchFetch("http://demo.test"+path,{method,headers:auth});
  const status=async()=>{const r=await req("/status");assert.equal(r.status,200);return r.json();};
  const namespace=await mf.getDurableObjectNamespace("FirstDemo");
  const object=namespace.get(namespace.idFromName("first-goal-free-v1"));
  await object.seedPreFixProbeForFixture();
  const passed=(await status()).routeProbes.cloudflare;
  assert.equal((await req("/probe/cloudflare","POST")).status,409);
  const retry=req("/probe/gemini","POST");
  try {
    await Promise.race([entered.promise,retry.then(async response=>{
      throw Error("Probe did not dispatch: "+await response.clone().text());
    })]);
    assert.equal((await status()).routeProbes.gemini.result,"in_flight");
    assert.equal((await req("/probe/gemini","POST")).status,409);
    assert.equal((await req("/start","POST")).status,409);
  } finally {release.resolve();}
  const receipt=await retry;
  assert.equal(receipt.status,200);
  assert.equal((await receipt.json()).result,"pass");
  assert.equal((await req("/probe/gemini","POST")).status,409);
  assert.equal(requests,1);
  assert.deepEqual((await status()).routeProbes.cloudflare,passed);
  assert.equal((await status()).physicalAlarm,null);

  assert.equal((await req("/start-check","POST")).status,409);
  assert.equal((await req("/check-memory","POST")).status,200);
  assert.equal((await req("/check-memory","POST")).status,409);
  assert.equal((await req("/start","POST")).status,409);
  let checked;
  let priorStep;
  for(let attempt=0;attempt<120;attempt++){
    checked=await status();
    if(["passed","failed"].includes(checked.memoryCheck.step)) break;
    if(checked.memoryCheck.step!==priorStep) await object.expediteMemoryForFixture();
    priorStep=checked.memoryCheck.step;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(checked.memoryCheck.step,"passed");
  assert.equal(checked.memoryCheck.alarms,4);
  assert.equal(checked.physicalAlarm,null);
  assert.equal(checked.wakes,0);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM living_memory").first()).n,0);
  const started=await req("/start-check","POST");
  assert.equal(started.status,200,await started.clone().text());
  assert.equal((await req("/probe/gemini","POST")).status,409);
  assert.ok((await status()).physicalAlarm>Date.now());
  assert.deepEqual(JSON.parse(await object.transportForFixture()),{oldModeRejected:true,code:200,text:"fixture-ok"});
  await object.expediteForFixture();
  let sawWake=false;
  for(let attempt=0;attempt<50;attempt++){
    const observed=await status();
    if(observed.lastOutcome==="no_action"){sawWake=true;break;}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(sawWake,true,"native workerd alarm didn't complete");
  await object.expediteForFixture();
  for(let attempt=0;attempt<50 && (await status()).recentWakes.length<2;attempt++)
    await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal((await status()).recentWakes.length,2);
  assert.equal((await status()).commissioning,true);
  await object.expediteForFixture();
  for(let attempt=0;attempt<50 && (await status()).recentWakes.length<3;attempt++)
    await new Promise(resolve=>setTimeout(resolve,100));
  const steady=await status();
  assert.equal(steady.recentWakes.length,3);
  assert.equal(steady.commissioning,false);
  assert.ok(steady.nextAt-Date.now()>110*60_000);
  await object.removeAlarmForFixture();
  assert.equal((await status()).issue,"alarm_missing_or_stale");
  assert.equal((await req("/resume","POST")).status,200);
  assert.equal((await status()).wakes,3);
  assert.ok((await status()).physicalAlarm>Date.now());
  assert.equal((await req("/pause","POST")).status,200);
  assert.equal((await status()).physicalAlarm,null);
});

