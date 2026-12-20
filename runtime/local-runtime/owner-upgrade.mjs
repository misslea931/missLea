import {createHash, randomUUID} from "node:crypto";
import {mkdir, readFile, readdir, realpath} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {buildRelease, lockRuntime, validateAgent, validateSettings} from "./runner.mjs";
import {digest, openRevisions, writeAtomic} from "./revisions.mjs";
import {protectWindows, verifyPrivateAcl} from "../local-astra/profile.mjs";

const hash = data => createHash("sha256").update(data).digest("hex");
const validId = value => /^[a-f0-9]{64}$/.test(value ?? "");
const validSha = value => /^[a-f0-9]{40}$/.test(value ?? "");
const validUuid = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value ?? "");
function require(condition, reason) {
  if (!condition) throw Error(reason);
}
const paths = root => ({
  encrypted:join(root,"host.machine.dpapi"),
  host:join(root,"release","host.mjs"),
  initial:join(root,"release","initial-agent.mjs"),
  revisions:join(root,"release","agent-revisions"),
  index:join(root,"release","agent-revisions","revisions.json"),
  migration:join(root,"migration.json")
});
const backupPath = (root,id) => {
  require(validUuid(id),"invalid_upgrade_id");
  return join(root,"release","owner-upgrades",id);
};
const codec = {
  async decode(bytes) {
    return JSON.parse((await protectWindows("unprotect",bytes,"LocalMachine")).toString("utf8"));
  },
  async encode(value) {
    return protectWindows("protect",Buffer.from(JSON.stringify(value)),"LocalMachine");
  }
};

async function checkPrivate(root) {
  require(process.platform==="win32","windows_machine_custody_required");
  require((await realpath(root)).toLowerCase()===resolve(root).toLowerCase(),"upgrade_path_redirected");
  await verifyPrivateAcl(root,true);
  await verifyPrivateAcl(paths(root).encrypted);
}

async function readRelease(root,crypt) {
  const p=paths(root);
  const [encrypted,host,initial,index,migration]=await Promise.all(
    [p.encrypted,p.host,p.initial,p.index,p.migration].map(name=>readFile(name)));
  const settings=validateSettings(await crypt.decode(encrypted));
  const pointer=JSON.parse(index);
  const authority=JSON.parse(migration);
  require(settings.hostSha256===hash(host)&&settings.agentSha256===hash(initial),"old_release_digest");
  require(authority.activationAuthorized===true&&!authority.handedOff&&!authority.authorityLost&&
    validUuid(authority.authorityId)&&validUuid(authority.generation),"wrong_runtime_authority");
  require(validId(pointer.active)&&pointer.history?.some(item=>item.id===pointer.active),"old_revision_index");
  await Promise.all(pointer.history.map(async item=>{
    require(validId(item.id),"old_revision_id");
    require(hash(await readFile(join(p.revisions,item.id+".mjs")))===item.id,"old_revision_digest");
  }));
  return {p,encrypted,host,initial,index,migration,settings,pointer,authority};
}

async function saveBackup(directory,old,manifest,preparePin) {
  await mkdir(resolve(directory,".."),{recursive:true});
  // An existing journal is never overwritten, including an incomplete one.
  await mkdir(directory);
  const files={"host.mjs":old.host,"host.machine.dpapi":old.encrypted,"revisions.json":old.index};
  for (const [name,bytes] of Object.entries(files))
    await writeAtomic(join(directory,name),bytes,name==="host.machine.dpapi"?preparePin:undefined);
  await writeAtomic(join(directory,"journal.json"),JSON.stringify({...manifest,
    checksums:Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,hash(bytes)]))}));
}

async function restoreFiles(root,directory,checkCurrent=true,preparePin) {
  const p=paths(root);
  const journal=JSON.parse(await readFile(join(directory,"journal.json"),"utf8"));
  const restored={};
  for (const name of ["host.mjs","host.machine.dpapi","revisions.json"]) {
    const bytes=await readFile(join(directory,name));
    require(hash(bytes)===journal.checksums?.[name],"upgrade_backup_digest");
    restored[name]=bytes;
  }
  require(hash(await readFile(p.migration))===journal.migration&&
    hash(await readFile(p.initial))===journal.initial,"upgrade_authority_changed");
  if (checkCurrent) {
    const active=JSON.parse(await readFile(p.index,"utf8")).active;
    const host=hash(await readFile(p.host)), encrypted=hash(await readFile(p.encrypted));
    require([journal.oldAgent,journal.newAgent].includes(active)&&
      [journal.oldHost,journal.newHost].includes(host)&&
      [journal.checksums["host.machine.dpapi"],journal.newCipher].includes(encrypted),"upgrade_release_changed");
  }
  // The runtime lock excludes live readers until every release file is restored.
  await writeAtomic(p.host,restored["host.mjs"]);
  await writeAtomic(p.encrypted,restored["host.machine.dpapi"],preparePin);
  await writeAtomic(p.index,restored["revisions.json"]);
  return {restored:true,source:journal.oldSource,host:journal.oldHost,agent:journal.oldAgent};
}

// The caller keeps all authoritative objects frozen until the restart and
// logical readback checks finish. The offline operation never opens state/.
export async function installUpgrade(root,{id,oldSource,oldAgent,newSource,hostSource,agentSource,
  crypt=codec,validate=validateAgent,preparePin}) {
  require(validSha(oldSource)&&validSha(newSource)&&validId(oldAgent),"upgrade_expected_release");
  const old=await readRelease(root,crypt);
  require(old.settings.bindings.DEMO_SOURCE_SHA===oldSource&&old.pointer.active===oldAgent,
    "upgrade_release_changed");
  require(typeof hostSource==="string"&&typeof agentSource==="string","upgrade_candidate");
  await validate(agentSource);
  const newHost=digest(hostSource),newAgent=digest(agentSource);
  require(newHost!==old.settings.hostSha256||newAgent!==oldAgent,"upgrade_no_change");
  const next=validateSettings({...old.settings,hostSha256:newHost,
    bindings:{...old.settings.bindings,DEMO_SOURCE_SHA:newSource}});
  const newEncrypted=await crypt.encode(next);
  require(JSON.stringify(validateSettings(await crypt.decode(newEncrypted)))===JSON.stringify(next),
    "upgrade_cipher_readback");
  const directory=backupPath(root,id);
  await saveBackup(directory,old,{id,oldSource,newSource,oldAgent,newAgent,oldHost:old.settings.hostSha256,
    newHost,newCipher:hash(newEncrypted),migration:hash(old.migration),initial:hash(old.initial),authorityId:old.authority.authorityId,
    generation:old.authority.generation},preparePin);
  let store;
  try {
    store=await openRevisions(old.p.revisions,old.initial.toString("utf8"));
    require(await store.publish(agentSource,validate)===newAgent,"upgrade_agent_readback");
    await store.close();store=undefined;
    await writeAtomic(old.p.host,hostSource);
    await writeAtomic(old.p.encrypted,newEncrypted,preparePin);
    const installed=await readRelease(root,crypt);
    require(JSON.stringify(installed.settings)===JSON.stringify(next)&&installed.pointer.active===newAgent&&
      installed.pointer.previous===(newAgent===oldAgent?old.pointer.previous:oldAgent)&&
      hash(installed.initial)===hash(old.initial)&&hash(installed.migration)===hash(old.migration)&&
      old.pointer.history.every(item=>installed.pointer.history.some(next=>next.id===item.id&&next.at===item.at)),
      "upgrade_readback");
    return {installed:true,source:newSource,host:newHost,agent:newAgent,previous:installed.pointer.previous,
      authorityId:old.authority.authorityId,generation:old.authority.generation,id};
  } catch(error) {
    await store?.close();
    await restoreFiles(root,directory,false,preparePin);
    throw error;
  }
}

export async function rollbackUpgrade(root,id,preparePin) {
  return restoreFiles(root,backupPath(root,id),true,preparePin);
}

// The standalone CLI can be invoked from any operator working directory.
// esbuild writes relative source paths into its bundles, so anchor the build
// at the tested application runtime rather than the caller's directory.
export async function buildUpgradeRelease() {
  const previous=process.cwd();
  try {
    process.chdir(fileURLToPath(new URL("../",import.meta.url)));
    return await buildRelease();
  } finally {process.chdir(previous);}
}

function typedJson(value) {
  return JSON.stringify(value,(_key,item)=>typeof item==="bigint"?{integer:item.toString()}:
    item instanceof Uint8Array?{bytes:Buffer.from(item).toString("hex")}:item);
}
const quote = name => '"'+name.replaceAll('"','""')+'"';
// Hash rows without printing them or relying on physical SQLite page layouts.
export function logicalDatabase(path) {
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    const schema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name").all();
    const tables=schema.filter(item=>item.type==="table"&&(!item.name.startsWith("sqlite_")||item.name==="sqlite_sequence"));
    const result={};
    for (const {name,sql} of tables) {
      const stmt=db.prepare("SELECT * FROM "+quote(name));
      stmt.setReadBigInts(true);
      const rows=Array.from(stmt.iterate(),row=>hash(typedJson(row))).sort();
      result[name]={rows:rows.length,sha256:hash(typedJson([sql,rows]))};
    }
    return {tables:result,schema:hash(typedJson(schema)),sha256:hash(typedJson([schema,result]))};
  } finally {db.close();}
}
async function memoryDatabase(root) {
  const directory=join(root,"state","d1","miniflare-D1DatabaseObject");
  const entries=(await readdir(directory,{withFileTypes:true})).filter(entry=>
    entry.isFile()&&/^[a-f0-9]{64}\.sqlite$/.test(entry.name));
  require(entries.length===1,"upgrade_d1_database");
  return logicalDatabase(join(directory,entries[0].name));
}
async function admin(root) {
  const settings=validateSettings(await codec.decode(await readFile(paths(root).encrypted)));
  return async(path,body) => {
    const headers={authorization:"Bearer "+settings.bindings.DEMO_ADMIN_TOKEN};
    const response=await fetch("http://127.0.0.1:"+settings.port+path,{signal:AbortSignal.timeout(90_000),
      ...(body===undefined?{headers}:{method:"POST",headers:{...headers,"content-type":"application/json"},body:JSON.stringify(body)})});
    const result=await response.json();
    require(response.ok,"upgrade_management_denied");
    return result;
  };
}
export async function frozenSnapshot(root,request,id) {
  const migration=await request("/migration/status");
  require(migration.frozen&&migration.id===id&&!migration.committed,"upgrade_not_frozen");
  const snapshot=await request("/migration/export",{id});
  require(snapshot.freezeId===id&&snapshot.authorityId===migration.authorityId&&snapshot.generation===migration.generation,
    "upgrade_snapshot_authority");
  const objects=Object.fromEntries(Object.entries(snapshot.objects).map(([name,object])=>[
    name,{sha256:hash(typedJson(object)),alarm:object.alarm,keys:object.kv.length,
      tables:Object.fromEntries(object.sql.map(table=>[table.name,table.rows.length]))}
  ]));
  return {id,authorityId:snapshot.authorityId,generation:snapshot.generation,source:snapshot.sourceSha,
    objects,d1:await memoryDatabase(root)};
}

async function main() {
  const [command,location,...args]=process.argv.slice(2);
  require(location,"upgrade_root_required");
  const root=resolve(location);
  await checkPrivate(root);
  if (command==="freeze"||command==="snapshot"||command==="thaw") {
    const request=await admin(root);
    const id=command==="freeze"?randomUUID():args[0];
    require(validUuid(id),"invalid_upgrade_id");
    const current=await request("/migration/status");
    if (command==="freeze") {
      require(current.active&&!current.frozen,"upgrade_not_active");
      try {
        require((await request("/migration/freeze",{id})).ready,"upgrade_freeze_failed");
        return await frozenSnapshot(root,request,id);
      } catch(error) {
        // If a later readback fails, return the existing runtime to service.
        const status=await request("/migration/status").catch(()=>null);
        if (status?.frozen&&status.id===id&&!status.committed)
          await request("/migration/activate",{id});
        throw error;
      }
    }
    require(current.frozen&&current.id===id&&!current.committed,"upgrade_not_frozen");
    if (command==="snapshot")return frozenSnapshot(root,request,id);
    return request("/migration/activate",{id});
  }
  const unlock=await lockRuntime(root);
  try {
    // Machine DPAPI ciphertext must be owned by the account or SYSTEM. The
    // temporary file's ACL is verified before it replaces the previous pin.
    const preparePin=path=>verifyPrivateAcl(path,false,true);
    if (command==="install") {
      const [id,oldSource,oldAgent,newSource]=args;
      const {hostSource,initialAgent:agentSource}=await buildUpgradeRelease();
      const result=await installUpgrade(root,{id,oldSource,oldAgent,newSource,hostSource,agentSource,preparePin});
      await verifyPrivateAcl(paths(root).encrypted);
      return result;
    }
    if (command==="rollback") {
      const result=await rollbackUpgrade(root,args[0],preparePin);
      await verifyPrivateAcl(paths(root).encrypted);
      return result;
    }
    throw Error("upgrade_command");
  } finally {await unlock();}
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {process.stdout.write(JSON.stringify(await main())+"\n");}
  catch(error) {
    process.stderr.write(JSON.stringify({error:/^[a-z0-9_]+$/.test(error?.message)?error.message:"owner_upgrade_failed"})+"\n");
    process.exitCode=1;
  }
}
