import assert from "node:assert/strict";
import test from "node:test";
import {mkdtemp,rm,realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {build} from "esbuild";
import {buildRelease,remoteBridge,startRuntime,validateAgent} from "../local-runtime/runner.mjs";
import {digest,openRevisions,ownWorker} from "../local-runtime/revisions.mjs";
import {statements} from "../local-runtime/d1-transfer.mjs";
import {protectWindows} from "../local-astra/profile.mjs";
import {publicAddress} from "../local-runtime/public-outbound.mjs";
import {prepareArchive} from "./fixtures/archive.mjs";
import {attachArchive,openArchive} from "../local-runtime/uam/service/archive.mjs";

const root=async()=>realpath(await mkdtemp(join(tmpdir(),"misslea-portable-test-")));
const failure={ok:false,error:{code:"fixture"}};
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");

test("archive service refuses a missing archive",async t=>{
 const directory=await root();
 t.after(()=>rm(directory,{recursive:true,force:true}));
 await assert.rejects(openArchive(directory),/archive_required/);
});

test("SQL boundaries preserve FTS triggers, CASE syntax and multiline data",()=>{
 const sql="-- comment;\nCREATE TABLE t(s TEXT);\nCREATE TRIGGER tr AFTER INSERT ON t BEGIN\nUPDATE t SET s=CASE WHEN s='a;\\\'b' THEN 'c' ELSE 'd' END;\nDELETE FROM t WHERE s='--x';\nEND;\nINSERT INTO t VALUES('multi\nline; text');";
 const quoted=sql.replace("a;\\'b","a;''b");
 const parsed=statements(quoted);
 assert.equal(parsed.length,3);
 assert.match(parsed[1].statement,/DELETE FROM t/);
 assert.match(parsed[2].statement,/multi\nline; text/);
});

test("agent revision storage verifies digests and keeps independent rollback",async t=>{
 const directory=await root();
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const revisions=await openRevisions(directory,"previous");
 const old=revisions.active;
 const result=await ownWorker({action:"worker",op:"deploy",source:"candidate"},revisions,async()=>{},()=>old);
 assert.equal(result.value.status,"published");
 assert.equal(revisions.previous,old);
 assert.equal((await ownWorker({action:"worker",op:"deploy",source:"bad"},revisions,async()=>{throw Error();},()=>old)).error,"local_agent_revision_failed");
 assert.equal(revisions.active,digest("candidate"));
 await revisions.restore(old);
 assert.equal(await revisions.source(revisions.active),"previous");
 await revisions.close();
});

test("machine DPAPI and user DPAPI can independently protect synthetic bytes",{skip:process.platform!=="win32"},async()=>{
 const original=Buffer.from("synthetic test material");
 for(const scope of ["CurrentUser","LocalMachine"]){
   const blob=await protectWindows("protect",original,scope);
   assert.notDeepEqual(blob,original);
   assert.deepEqual(await protectWindows("unprotect",blob,scope),original);
 }
});

test("portable Workerd boots original host and agent, preserves D1 across restart, and uses private tool RPC",async t=>{
 const directory=await root(),other=await root();
 t.after(async()=>{for(const path of [directory,other])await rm(path,{recursive:true,force:true});});
 prepareArchive(directory);
 prepareArchive(other);
 const source=await buildRelease();
 await validateAgent(source.initialAgent);
 const settings={version:1,port:0,bridgeToken:"fixture".repeat(6),memoryId:"360c7691-cf1c-4c9f-b8ef-876338d1559e",hostSha256:digest(source.hostSource),agentSha256:digest(source.initialAgent),bindings:{
   DEMO_ADMIN_TOKEN:"fixture".repeat(6),DEMO_SOURCE_SHA:"a".repeat(40),TELEGRAM_OWNER_ID:"42",TELEGRAM_BOT_TOKEN:"fixture",
   TELEGRAM_WEBHOOK_SECRET:"fixture".repeat(6),FREE_CLOUDFLARE_VERIFIED:"yes"}};
 const calls=[];
 const call=async(op,args)=>{calls.push({op,args});return ["broker","tools"].includes(op)?{ok:true,value:{value:null}}:failure;};
 const start=path=>startRuntime({root:path,settings,...source,call,subscription:null,maintenance:false,
   outbound:()=>new Response(null,{status:403})});
 let first=await start(directory);
 try{
   assert.equal((await first.manage("/migration/status")).active,false);
   const {controlRequest,controlServer}=await import('../local-runtime/control.mjs');
   const original=digest(source.initialAgent);
   const inventory=first.inventory;
   assert.equal(inventory.components.host.loaded,digest(source.hostSource));
   assert.equal(inventory.components.host.packagedVsLoaded,'match');
   assert.equal(inventory.components.agent.loaded,original);
   assert.equal(inventory.components.agent.selectedVsLoaded,'match');
   assert.equal(inventory.components.agent.behavior,'unknown');
   assert.equal(inventory.components.subscriptionAdapter.loaded,null);
   assert.equal(inventory.components.apiAdapter.loaded,null);
   assert.equal(inventory.archiveCompatibility,'unknown');
   const candidate=await first.revisions.publish(source.initialAgent+'\n// Pending fixture revision\n',validateAgent);
   assert.notEqual(candidate,original);
   const closeControl=await controlServer(directory,settings.bindings.DEMO_ADMIN_TOKEN,first);
   try{
     await assert.rejects(controlRequest(directory,'incorrect',{op:'status'}),/control_authorization/);
     const status=await controlRequest(directory,settings.bindings.DEMO_ADMIN_TOKEN,{op:'status'});
     assert.deepEqual(status.inventory,first.inventory);
     assert.equal(status.inventory.components.agent.selected,candidate);
     assert.equal(status.inventory.components.agent.loaded,original);
     assert.equal(status.inventory.components.agent.packaged,original);
     assert.equal(status.inventory.components.agent.selectedVsLoaded,'different');
     assert.equal(status.inventory.components.agent.packagedVsLoaded,'match');
     assert.equal(status.inventory.components.agent.behavior,'unknown');
     assert.equal(status.inventory.archiveCompatibility,'unknown');
   }finally{await closeControl();}
   // Restart loads the persisted selection without changing the packaged Agent.
   await first.close();first=null;
   first=await start(directory);
   const activated=first.inventory.components.agent;
   assert.equal(activated.selected,candidate);
   assert.equal(activated.loaded,candidate);
   assert.equal(activated.packaged,original);
   assert.equal(activated.selectedVsLoaded,'match');
   assert.equal(activated.packagedVsLoaded,'different');
   assert.equal(activated.behavior,'unknown');
   assert.equal(first.inventory.components.host.loaded,digest(source.hostSource));
   await first.revisions.restore(original);
   const pendingRollback=first.inventory.components.agent;
   assert.equal(pendingRollback.selected,original);
   assert.equal(pendingRollback.loaded,candidate);
   assert.equal(pendingRollback.selectedVsLoaded,'different');
   await first.close();first=null;
   first=await start(directory);
   assert.deepEqual(first.inventory,inventory);
   assert.equal((await first.manage("/core-wake-preview",{})).ready,true);
   assert.equal(calls.at(-1).op,"tools");
   await first.importMemory("CREATE TABLE living_memory(seq INTEGER PRIMARY KEY AUTOINCREMENT,content TEXT);\n"+
     "CREATE VIRTUAL TABLE living_memory_fts USING fts5(content,content='living_memory',content_rowid='seq');\n"+
     "CREATE TRIGGER living_memory_fts_ai AFTER INSERT ON living_memory BEGIN INSERT INTO living_memory_fts(rowid,content) VALUES(new.seq,new.content); END;\n"+
     "INSERT INTO living_memory(content) VALUES(CAST(X'410042' AS TEXT));\n"+
     "CREATE TABLE experience_stream(seq INTEGER PRIMARY KEY,content TEXT);\n"+
     "INSERT INTO experience_stream WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<4000) SELECT i,'synthetic experience' FROM n;\n"+
     "INSERT INTO living_memory_fts(living_memory_fts,rank) VALUES('secure-delete',1);\n");
   const dump=await first.exportMemory();
   await first.close();first=null;
   first=await start(directory);
   assert.equal(await first.exportMemory(),dump);
   const second=await start(other);
   try{await second.importMemory(dump);assert.equal(await second.exportMemory(),dump);}finally{await second.close();}
 }finally{await first?.close();}
});

test("native free-model RPC shim forwards only the explicit service operation and generation",async t=>{
 const directory=await root();
 t.after(()=>rm(directory,{recursive:true,force:true}));
 prepareArchive(directory);
 const initialAgent=(await buildRelease()).initialAgent;
 const hostSource=`import {DurableObject} from "cloudflare:workers";
 export class FirstDemo extends DurableObject{};export class Dreaming extends DurableObject{};
 export default {async fetch(req,env){const path=new URL(req.url).pathname;
  if(path==="/private")return fetch("https://127.0.0.1/");
  if(path==="/private-dns")return fetch("https://localhost/");
  return Response.json(await env.AI.run("@cf/google/gemma-4-26b-a4b-it",{messages:[]}))}}`;
 const settings={version:1,port:0,bridgeToken:"fixture".repeat(6),bridgeUrl:"https://fixture.example/local-runtime/bridge",
   memoryId:randomUUID(),hostSha256:digest(hostSource),agentSha256:digest(initialAgent),bindings:{DEMO_ADMIN_TOKEN:"fixture".repeat(6)}};
 let request;
 const call=remoteBridge(settings,async(url,init)=>{
   request={url,headers:init.headers,body:JSON.parse(init.body)};
   return Response.json({ok:true,value:{response:"fixture"}});
 });
 const generation=randomUUID();
 assert.deepEqual(await call("ai",["model",{}],generation),{ok:true,value:{response:"fixture"}});
 assert.equal(request.headers["x-misslea-generation"],generation);
 const runner=await startRuntime({root:directory,settings,hostSource,initialAgent,call,subscription:null,maintenance:false});
 try{
   for(const address of ["127.0.0.1","10.0.0.1","169.254.169.254","192.168.0.1","100.64.0.1","::1","::ffff:127.0.0.1","fc00::1","fe80::1","2001:db8::1"])
     assert.equal(publicAddress(address),false,address);
   for(const address of ["1.1.1.1","8.8.8.8","2606:4700:4700::1111"])assert.equal(publicAddress(address),true,address);
   assert.equal((await runner.runtime.dispatchFetch("http://localhost/private")).status,403);
   assert.ok([403,502].includes((await runner.runtime.dispatchFetch("http://localhost/private-dns")).status));
   const result=await runner.runtime.dispatchFetch("http://localhost/ai");
   assert.deepEqual(await result.json(),{response:"fixture"});
   assert.deepEqual(request.body,{operation:"ai",args:["@cf/google/gemma-4-26b-a4b-it",{messages:[]}]});
 }finally{await runner.close();}
});

test("runner reimports a committed checkpoint only after authority rotation and fences its old startup",async t=>{
 const left=await root(),right=await root();
 t.after(async()=>{for(const path of [left,right])await rm(path,{recursive:true,force:true});});
 const source=await buildRelease(),token="a".repeat(40),bridge="b".repeat(40),id=randomUUID();
 const bindings={DEMO_ADMIN_TOKEN:token,DEMO_SOURCE_SHA:"a".repeat(40),TELEGRAM_OWNER_ID:"42",TELEGRAM_BOT_TOKEN:"fixture",
   TELEGRAM_WEBHOOK_SECRET:token,FREE_CLOUDFLARE_VERIFIED:"yes"};
 const fixture=(await build({stdin:{contents:`import {Fixture} from './test/fixtures/free.mjs';export {Dreaming} from './src/dreaming.mjs';
   export {default} from './test/fixtures/free.mjs';export class FirstDemo extends Fixture{}`,resolveDir:new URL("../",import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i,"")},
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false})).outputFiles[0].text;
 const cloud=new Miniflare(convertV4MiniflareOptions({workers:[{name:"cloud",modules:true,script:fixture,compatibilityDate:"2026-11-16",
   durableObjects:{FirstDemo:{className:"FirstDemo",useSQLite:true},DREAMING:{className:"Dreaming",useSQLite:true}},
   bindings:{...bindings,LOCAL_RUNTIME_BRIDGE_TOKEN:bridge}}]}));
 t.after(()=>cloud.dispose());
 const cloudCall=async(path,body)=>{
   const result=await cloud.dispatchFetch("http://localhost"+path,{method:"POST",headers:{authorization:"Bearer "+token},body:JSON.stringify(body)});
   if(!result.ok)throw Error(`cloud fixture ${result.status}`);return result.json();
 };
 const remote=async(operation,args,generation)=>{
   const response=await cloud.dispatchFetch("http://localhost/local-runtime/bridge",{method:"POST",headers:{authorization:"Bearer "+bridge,
     ...(generation?{"x-misslea-generation":generation}:{})},body:JSON.stringify({operation,args})});
   return response.json();
 };
 const ns=await cloud.getDurableObjectNamespace("FirstDemo","cloud");
 await ns.get(ns.idFromName("first-goal-free-v1")).seed();
 await cloudCall("/migration/freeze",{id});
 const snapshot=await cloudCall("/migration/export",{id});
 prepareArchive(left,snapshot,25);
 const settings={version:1,port:0,bridgeToken:bridge,memoryId:randomUUID(),hostSha256:digest(source.hostSource),agentSha256:digest(source.initialAgent),bindings};
 const launch=path=>startRuntime({root:path,settings,...source,call:remote,maintenance:false,subscription:null,outbound:()=>new Response(null,{status:403})});
 let a,b;
 try{
   a=await launch(left);
   await a.importState({snapshot,d1SQL:"CREATE TABLE living_memory(seq INTEGER PRIMARY KEY,content TEXT);INSERT INTO living_memory VALUES(1,'fixture');"});
   await assert.rejects(a.activate(),/cloud_authority_unverified/);
   await cloudCall("/migration/commit",{id});
   await a.activate();
   const before=await a.manage("/status");
   let recoveryCandidate;
   const checkpoint=await a.checkpoint({handoff:true,beforeCommit:async data=>{recoveryCandidate=data;}});
   assert.equal(recoveryCandidate.generation,checkpoint.generation);
   assert.equal((await a.manage("/migration/status")).committed,true);
   await a.close();a=null;
   await assert.rejects(launch(left),/local_handoff_complete/);
   attachArchive(right,checkpoint.snapshot);
   b=await launch(right);
   await b.importState(checkpoint);
   await assert.rejects(b.activate(),/cloud_authority_unverified/);
   await cloudCall("/migration/handoff",{id:checkpoint.generation,previousGeneration:id,sourceProof:checkpoint.sourceReceipt.sourceProof});
   await b.activate();
   const after=await b.manage("/status");
   assert.equal(after.nextAt,before.nextAt);
   assert.equal(after.wakes,before.wakes);
   assert.equal(await b.exportMemory(),checkpoint.d1SQL);
 }finally{await a?.close();await b?.close();}
});
