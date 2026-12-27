import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {mkdtemp, mkdir, readFile, realpath, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {build} from "esbuild";
import {installUpgrade, logicalDatabase, rollbackUpgrade, frozenSnapshot, buildUpgradeRelease} from "../local-runtime/owner-upgrade.mjs";
import {buildRelease, lockRuntime, startRuntime, validateAgent} from "../local-runtime/runner.mjs";
import {digest, openRevisions, writeAtomic} from "../local-runtime/revisions.mjs";
import {controlRequest, controlServer} from "../local-runtime/control.mjs";
import {verifyPrivateAcl} from "../local-astra/profile.mjs";
import {prepareArchive} from "./fixtures/archive.mjs";

const initial="fixture agent base";
const acquired="fixture agent revision";
const candidate="fixture new agent";
const oldHost="fixture host";
const newHost="fixture host updated";
const oldSha="1".repeat(40);
const newSha="2".repeat(40);
const authority="11111111-1111-1111-1111-111111111111";
const id="22222222-2222-2222-2222-222222222222";
const crypt={
  encode:async data=>Buffer.from(JSON.stringify(data)),
  decode:async bytes=>JSON.parse(bytes)
};
async function prepare(t) {
  const root=await mkdtemp(join(tmpdir(),"misslea-upgrade-test-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const release=join(root,"release"),revisions=join(release,"agent-revisions");
  await mkdir(release);
  const settings={version:1,hostSha256:digest(oldHost),agentSha256:digest(initial),
    memoryId:"sample",bridgeToken:"g".repeat(32),bridgeUrl:"https://example.test/local-runtime/bridge",
    port:8765,bindings:{DEMO_ADMIN_TOKEN:"token",DEMO_SOURCE_SHA:oldSha,TELEGRAM_OWNER_ID:"1",
      TELEGRAM_BOT_TOKEN:"sample",TELEGRAM_WEBHOOK_SECRET:"sample",GROQ_MODELS:["fixture"],
      GROQ_PRIVATE_VERIFIED:"yes"}};
  await writeFile(join(release,"host.mjs"),oldHost);
  await writeFile(join(release,"initial-agent.mjs"),initial);
  await writeFile(join(root,"host.machine.dpapi"),await crypt.encode(settings));
  await writeFile(join(root,"migration.json"),JSON.stringify({
    activationAuthorized:true,authorityId:authority,generation:authority
  }));
  const store=await openRevisions(revisions,initial);
  await store.publish(acquired,async()=>{});
  await store.close();
  await mkdir(join(root,"state"));
  await writeFile(join(root,"state","state.bin"),"persistent state");
  const read=path=>readFile(join(root,path),"utf8");
  const originalIndex=await read("release/agent-revisions/revisions.json");
  const options={id,oldSource:oldSha,oldAgent:digest(acquired),newSource:newSha,hostSource:newHost,
    agentSource:candidate,crypt,validate:async()=>{}};
  return {root,settings,read,originalIndex,options};
}

test("owner upgrade retains source history, exact authority and initial agent and state",async t=>{
  const {root,settings,read,options,originalIndex}=await prepare(t);
  const migration=await read("migration.json");
  const prepared=[];
  const preparePin=async path=>{
    assert.match(path,/host\.machine\.dpapi\.[a-f0-9-]+\.tmp$/);
    prepared.push(JSON.parse(await readFile(path,"utf8")));
  };
  const installed=await installUpgrade(root,{...options,preparePin});
  assert.equal(installed.agent,digest(candidate));
  assert.equal(installed.previous,digest(acquired));
  assert.equal(installed.authorityId,authority);
  assert.equal(await read("release/initial-agent.mjs"),initial);
  assert.equal(await read("release/host.mjs"),newHost);
  assert.equal(await read("migration.json"),migration);
  assert.equal(await read("state/state.bin"),"persistent state");
  const pointer=JSON.parse(await read("release/agent-revisions/revisions.json"));
  assert.deepEqual(pointer.history.slice(0,-1),JSON.parse(originalIndex).history);
  assert.equal(pointer.history.at(-1).id,digest(candidate));
  assert.deepEqual(JSON.parse(await read("host.machine.dpapi")),{...settings,hostSha256:digest(newHost),
    bindings:{...settings.bindings,DEMO_SOURCE_SHA:newSha}});
  await rollbackUpgrade(root,id,preparePin);
  assert.equal(await read("release/host.mjs"),oldHost);
  assert.equal(await read("release/agent-revisions/revisions.json"),originalIndex);
  assert.deepEqual(JSON.parse(await read("host.machine.dpapi")),settings);
  assert.equal(await read("migration.json"),migration);
  assert.equal(await read("state/state.bin"),"persistent state");
  assert.equal(prepared.length,3);
  assert.deepEqual(prepared[0],settings);
  assert.equal(prepared[1].bindings.DEMO_SOURCE_SHA,newSha);
  assert.deepEqual(prepared[2],settings);
});

test("the owner utility builds the same release from different caller directories",async t=>{
  const {root}=await prepare(t);
  const original=process.cwd();
  const expected=await buildUpgradeRelease();
  const url=new URL("../local-runtime/owner-upgrade.mjs",import.meta.url).href;
  const code=`import {buildUpgradeRelease} from ${JSON.stringify(url)};
    import {createHash} from "node:crypto";
    const {hostSource,initialAgent}=await buildUpgradeRelease();
    console.log(JSON.stringify([hostSource,initialAgent].map(source=>createHash("sha256").update(source).digest("hex"))));`;
  const child=execFileSync(process.execPath,["--input-type=module","-e",code],{cwd:root,encoding:"utf8",windowsHide:true});
  assert.deepEqual(JSON.parse(child),[digest(expected.hostSource),digest(expected.initialAgent)]);
  try{
    process.chdir(root);
    const observed=await buildUpgradeRelease();
    assert.equal(process.cwd(),root);
    assert.equal(digest(observed.hostSource),digest(expected.hostSource));
    assert.equal(digest(observed.initialAgent),digest(expected.initialAgent));
  }finally{process.chdir(original);}
});

test("Windows atomic pin replacement verifies the machine-custody owner before rename",{skip:process.platform!=="win32"},async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),"misslea-pin-acl-")));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const script=String.raw`
$ErrorActionPreference='Stop'
$directory=$env:MISSLEA_TEST_PRIVATE_ROOT
$user=[Security.Principal.WindowsIdentity]::GetCurrent().User
$system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$acl=[Security.AccessControl.DirectorySecurity]::new()
$acl.SetOwner($user)
$acl.SetAccessRuleProtection($true,$false)
foreach ($sid in @($user,$system)){
 $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
 $acl.AddAccessRule($rule)
}
Set-Acl -LiteralPath $directory -AclObject $acl
`;
  execFileSync(join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe"),
    ["-NoProfile","-NonInteractive","-Command",script],
    {env:{...process.env,PSModulePath:join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","Modules"),
      MISSLEA_TEST_PRIVATE_ROOT:root},windowsHide:true,stdio:"pipe"});
  await verifyPrivateAcl(root,true);
  const pin=join(root,"host.machine.dpapi");
  const preparePin=path=>verifyPrivateAcl(path,false,true);
  for(const synthetic of ["previous encrypted fixture","next encrypted fixture"]){
    await writeAtomic(pin,synthetic,preparePin);
    await verifyPrivateAcl(pin);
    assert.equal(await readFile(pin,"utf8"),synthetic);
  }
});

test("wrong installed revision and failed validation leave original release intact",async t=>{
  const {root,read,options,originalIndex}=await prepare(t);
  await assert.rejects(installUpgrade(root,{...options,oldAgent:digest(initial)}),/upgrade_release_changed/);
  await assert.rejects(installUpgrade(root,{...options,validate:async()=>{throw Error("candidate rejected");}}),/candidate rejected/);
  assert.equal(await read("release/host.mjs"),oldHost);
  assert.equal(await read("release/agent-revisions/revisions.json"),originalIndex);
});

test("a failure during revision publication restores all release pointers from the journal",async t=>{
  const {root,settings,read,options,originalIndex}=await prepare(t);
  let checks=0;
  await assert.rejects(installUpgrade(root,{...options,validate:async()=>{
    if(++checks===2)throw Error("publication rejected");
  }}),/publication rejected/);
  assert.equal(await read("release/host.mjs"),oldHost);
  assert.equal(await read("release/agent-revisions/revisions.json"),originalIndex);
  assert.deepEqual(JSON.parse(await read("host.machine.dpapi")),settings);
  assert.equal(await read("state/state.bin"),"persistent state");
});

test("rollback is refused when the authority or release changed",async t=>{
  const {root,read,options}=await prepare(t);
  await installUpgrade(root,options);
  await writeFile(join(root,"migration.json"),JSON.stringify({generation:"changed"}));
  await assert.rejects(rollbackUpgrade(root,id),/upgrade_authority_changed/);
  assert.equal(await read("release/host.mjs"),newHost);
});

test("logical SQLite digest covers row values, BLOBs, schema, duplicates and large integers",async t=>{
  const {root}=await prepare(t);
  const path=join(root,"test.sqlite");
  const db=new DatabaseSync(path);
  try {
    db.exec("CREATE TABLE sample(id INTEGER,b BLOB);INSERT INTO sample VALUES(9223372036854775807,x'ABCD'),(2,x'0001')");
    const first=logicalDatabase(path);
    db.exec("DELETE FROM sample;INSERT INTO sample VALUES(2,x'0001'),(9223372036854775807,x'ABCD')");
    assert.deepEqual(logicalDatabase(path),first);
    db.exec("INSERT INTO sample VALUES(2,x'0001')");
    assert.notEqual(logicalDatabase(path).sha256,first.sha256);
  }finally{db.close();}
});

test("frozen local Workerd state survives a same-authority release upgrade and thaw",async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),"misslea-owner-swap-")));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const require=createRequire(import.meta.url);
  const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
  const source=await buildRelease();
  const oldHost=source.hostSource+"\n// prior Host fixture";
  const oldAgent=source.initialAgent+"\n// prior Agent fixture";
  const fixture=(await build({stdin:{contents:`import {Fixture} from './test/fixtures/free.mjs';
    export {Dreaming} from './src/dreaming.mjs';export {default} from './test/fixtures/free.mjs';
    export class FirstDemo extends Fixture{}`,resolveDir:fileURLToPath(new URL("../",import.meta.url))},
    bundle:true,external:["cloudflare:workers"],format:"esm",write:false})).outputFiles[0].text;
  const token="a".repeat(40),bridge="b".repeat(40);
  const bindings={DEMO_ADMIN_TOKEN:token,DEMO_SOURCE_SHA:oldSha,TELEGRAM_OWNER_ID:"42",TELEGRAM_BOT_TOKEN:"fixture",
    TELEGRAM_WEBHOOK_SECRET:token,FREE_CLOUDFLARE_VERIFIED:"yes"};
  const cloud=new Miniflare(convertV4MiniflareOptions({workers:[{name:"cloud",modules:true,script:fixture,compatibilityDate:"2026-11-16",
    durableObjects:{FirstDemo:{className:"FirstDemo",useSQLite:true},DREAMING:{className:"Dreaming",useSQLite:true}},
    bindings:{...bindings,LOCAL_RUNTIME_BRIDGE_TOKEN:bridge}}]}));
  t.after(()=>cloud.dispose());
  const post=async(path,body)=>{
    const response=await cloud.dispatchFetch("http://localhost"+path,{method:"POST",
      headers:{authorization:"Bearer "+token},body:JSON.stringify(body)});
    assert(response.ok);return response.json();
  };
  const call=async(operation,args,generation)=>{
    const response=await cloud.dispatchFetch("http://localhost/local-runtime/bridge",{method:"POST",
      headers:{authorization:"Bearer "+bridge,...(generation?{"x-misslea-generation":generation}:{})},
      body:JSON.stringify({operation,args})});
    return response.json();
  };
  const ns=await cloud.getDurableObjectNamespace("FirstDemo","cloud");
  await ns.get(ns.idFromName("first-goal-free-v1")).seed();
  await post("/migration/freeze",{id:authority});
  const snapshot=await post("/migration/export",{id:authority});
  prepareArchive(root,snapshot,25);
  await post("/migration/commit",{id:authority});
  const settings={version:1,port:8765,bridgeToken:bridge,bridgeUrl:"https://example.test/local-runtime/bridge",
    memoryId:authority,hostSha256:digest(oldHost),agentSha256:digest(oldAgent),bindings};
  await mkdir(join(root,"release"));
  await writeFile(join(root,"release","host.mjs"),oldHost);
  await writeFile(join(root,"release","initial-agent.mjs"),oldAgent);
  await writeFile(join(root,"host.machine.dpapi"),await crypt.encode(settings));
  const launch=(opts,hostSource,subscription=null)=>startRuntime({root,settings:opts,hostSource,initialAgent:oldAgent,call,
    subscription,maintenance:false,port:0,outbound:()=>new Response(null,{status:403})});
  let runtime;
  try{
    runtime=await launch(settings,oldHost);
    assert.equal(runtime.subscriptionBound,false);
    await runtime.importState({snapshot,d1SQL:"CREATE TABLE living_memory(seq INTEGER PRIMARY KEY,content TEXT);INSERT INTO living_memory VALUES(1,'fixture');"});
    await runtime.activate();
    await runtime.manage("/migration/freeze",{id});
    const before=await frozenSnapshot(root,runtime.manage,id);
    await runtime.close();runtime=undefined;
    const unlock=await lockRuntime(root);
    let installed;
    try {installed=await installUpgrade(root,{id,oldSource:oldSha,oldAgent:digest(oldAgent),newSource:newSha,
      hostSource:source.hostSource,agentSource:source.initialAgent,crypt,validate:validateAgent});}
    finally{await unlock();}
    const updated=await crypt.decode(await readFile(join(root,"host.machine.dpapi")));
    const subscription={binding:()=>Response.json({error:"fixture_only"}),close:async()=>{}};
    runtime=await launch(updated,source.hostSource,subscription);
    const after=await frozenSnapshot(root,runtime.manage,id);
    assert.equal(after.source,newSha);
    assert.deepEqual({...after,source:oldSha},before);
    assert.equal(runtime.loadedRevision,installed.agent);
    const closeControl=await controlServer(root,token,runtime);
    try {
      const state=await controlRequest(root,token,{op:"status"});
      assert.equal(state.subscriptionBound,true);
      assert.equal(state.loadedRevision,installed.agent);
      assert.equal(state.migration.frozen,true);
    } finally {await closeControl();}
    await runtime.manage("/migration/activate",{id});
    const status=await runtime.manage("/migration/status");
    assert.equal(status.frozen,false);
    assert.equal(status.authorityId,before.authorityId);
    assert.equal(status.generation,before.generation);
  }finally{await runtime?.close();}
});
