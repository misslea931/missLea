import assert from "node:assert/strict";
import test from "node:test";
import {runtimeCognitiveSnapshot} from "../src/cognitive-sources.mjs";
import {projectCognitiveView,resolveCognitiveField} from "../src/cognitive-view.mjs";

const asOf=1700000010000;
const fixture=()=>({
 env:{MIGRATION_LOCAL_IMPORT:"yes",LOCAL_RUNTIME_PLATFORM:"win32",DEMO_SOURCE_SHA:"1".repeat(40),
   LOCAL_HOST_REVISION:"2".repeat(64),LOCAL_AGENT_REVISION:"3".repeat(64),MEMORY_DB:{},AGENT:{},BROKER:{},TOOLS:{},
   AI:{},FREE_CLOUDFLARE_VERIFIED:"yes",GEMINI_PRIVATE_FREE_VERIFIED:"yes",GEMINI_FREE_MODEL:"gemini-fixture",
   GEMINI_FREE_KEY:"never-emit-gemini-secret",GROQ:{},GROQ_MODELS:["openai/gpt-oss-120b","never-emit-unknown-model"],GROQ_PRIVATE_VERIFIED:"yes",
   LOCAL_ASTRA_CONTEXT:"owner-local",LOCAL_ASTRA:{},TELEGRAM_OWNER_ID:"987654321",TELEGRAM_BOT_TOKEN:"never-emit-telegram-secret"},
 state:{mode:"active",segmentGeneration:12,pending:{sequence:6,index:1,running:true,
   token:"never-emit-lease-token",scope:"never-emit-scope",scopeIds:["never-emit-input-id"],
   logicalTrigger:{cause:"scheduled"}},lastExecution:{wake:5,at:asOf-1000,outcome:"no_action"},
   lastRoute:"groq",workingNote:"never-emit-working-note",queue:[{text:"never-emit-private-content"}]},
 options:{asOf,instance:"first-goal-free-v1",subscriptionMode:"wake",
   retained:{at:asOf-50,memories:12,experience:3938},
   mail:{at:asOf-30,enabled:true,ok:false,checked:asOf-5000},
   earlierWakes:[{sequence:4,at:asOf-5000,wallMs:1000,outcome:"acted",route:"gemini"},
     {sequence:3,at:asOf-10000,wallMs:500,outcome:"no_action",route:"groq"}]}
});
const row=(snapshot,key)=>snapshot.rows.find(r=>r.key===key);
const datum=(snapshot,key)=>JSON.parse(row(snapshot,key).value);
const table=packet=>packet.records.map(values=>Object.fromEntries(packet.columns.map((column,index)=>[column,values[index]])));

test("owner-local observations show grounded identity, actual loaded revision, scoped capability and independent observation times",()=>{
 const {env,state,options}=fixture();
 const snapshot=runtimeCognitiveSnapshot(env,state,options);
 assert.ok(snapshot);
 assert.equal(row(snapshot,"identity").value,"Miss Lea");
 assert.equal(row(snapshot,"loadedAgent").value,env.LOCAL_AGENT_REVISION);
 assert.equal(row(snapshot,"placement").value,"Owner-local portable runtime (win32)");
 assert.equal(row(snapshot,"installedRelease").value,env.DEMO_SOURCE_SHA);
 assert.equal(datum(snapshot,"execution").wake,state.pending.sequence);
 assert.equal(datum(snapshot,"retainedRecords").experience,3938);
 assert.equal(row(snapshot,"retainedRecords").at,asOf-50);
 assert.equal(datum(snapshot,"mailWatcher").lastSuccessfulPollStartedAt,asOf-5000);
 assert.equal(datum(snapshot,"mailWatcher").lastCheckStatus,"unverified_or_failed");
 assert.equal(row(snapshot,"mailWatcher").at,asOf-30);
 assert.match(row(snapshot,"subscription").value,/Host scope admitted for wake/);
 assert.match(row(snapshot,"ownAgent").value,/Local Host recovery is owner-managed/);
 const projected=projectCognitiveView(snapshot,{budget:3900});
 assert.ok(projected);
 assert.ok(Buffer.byteLength(JSON.stringify(projected))<=3900);
 const visible=table(projected);
 assert.ok(visible.some(r=>r.key==="identity"));
 assert.ok(visible.some(r=>r.key==="lastCompletedWake"&&r.status==="latest"));
 assert.ok(visible.some(r=>r.key==="subscription"));
 assert.ok(visible.some(r=>r.key==="lastCompletedWake"&&r.status==="historical"));
 for(const field of ["loadedHost","loadedAgent","retainedRecords","mailWatcher","freeInference"]){
   assert.ok(visible.some(r=>r.key===field&&r.status==="latest"),field);
 }
 const encoded=JSON.stringify(snapshot);
 assert.doesNotMatch(encoded,/never-emit|987654321|gemini-fixture/);
});

test("historical completed wakes cannot substitute for a missing current completion",()=>{
 const {env,state,options}=fixture();
 const snapshot=runtimeCognitiveSnapshot(env,state,options);
 assert.equal(snapshot.rows.filter(r=>r.key==="lastCompletedWake").length,3);
 const head=snapshot.rows.find(r=>r.key==="lastCompletedWake");
 assert.deepEqual(snapshot.heads["past/lastCompletedWake"],[head.id]);
 assert.equal(datum(snapshot,"lastCompletedWake").sequence,5);
 const period=resolveCognitiveField(snapshot,{facet:"past",key:"lastCompletedWake",tick:asOf-3000});
 assert.equal(JSON.parse(table(period).find(r=>r.status==="latest").value).sequence,4);
 snapshot.rows=snapshot.rows.filter(r=>r.id!==head.id);
 assert.equal(table(projectCognitiveView(snapshot)).some(r=>r.key==="lastCompletedWake"),false);
 delete state.lastExecution;
 assert.equal(runtimeCognitiveSnapshot(env,state,options).rows.some(r=>r.key==="lastCompletedWake"),false);
});

test("scope and missing bindings distinguish local grant admission from provider availability",()=>{
 const {env,state,options}=fixture();
 options.subscriptionMode=null;
 options.retained=null;
 options.mail=null;
 let snapshot=runtimeCognitiveSnapshot(env,state,options);
 assert.match(row(snapshot,"subscription").value,/not admitted/);
 assert.match(row(snapshot,"retainedRecords").value,/not sampled/);
 assert.match(row(snapshot,"mailWatcher").value,/not sampled/);
 options.subscriptionMode="foreground";
 options.restrictedContext=true;
 snapshot=runtimeCognitiveSnapshot(env,state,options);
 assert.match(row(snapshot,"subscription").value,/Host scope admitted for foreground/);
 assert.match(row(snapshot,"subscription").value,/only eligible reference sources/);
 assert.equal(datum(snapshot,"freeInference").groq,"excluded by source policy");
 options.workspace=true;
 snapshot=runtimeCognitiveSnapshot(env,state,options);
 assert.match(row(snapshot,"subscription").value,/not admitted/);
 assert.equal(datum(snapshot,"freeInference").groq,"excluded by source policy");
 assert.equal(datum(snapshot,"freeInference").gemini,"excluded by source policy");
 delete env.LOCAL_ASTRA;
 delete env.MIGRATION_LOCAL_IMPORT;
 snapshot=runtimeCognitiveSnapshot(env,state,options);
 assert.match(row(snapshot,"subscription").value,/binding unavailable/);
 assert.equal(row(snapshot,"loadedAgent").value,"Active revision not attested in this snapshot");
 assert.equal(row(snapshot,"loadedHost"),undefined);
 state.pending.running=false;
 assert.equal(runtimeCognitiveSnapshot(env,state,options),undefined);
});
