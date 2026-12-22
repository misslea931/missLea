import {setupNoteParts,setupCheckpointParts} from "./lifecycle.mjs";

const markerKey="portable-migration-v1";
const authorityKey="portable-authority-v1";
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const identifier=/^[a-z][a-z0-9_]*$/i;
const objectNames=["mail","foreground","dreaming","trace"];
const names={foreground:"first-goal-free-v1",mail:"gmail-watch-v1",trace:"private-runtime-trace-v1"};
const hostBindingNames=["DEMO_ADMIN_TOKEN","TELEGRAM_WEBHOOK_SECRET","TELEGRAM_BOT_TOKEN","TELEGRAM_OWNER_ID",
  "OWNER_CONTACT_EMAIL","GEMINI_FREE_KEY","GEMINI_FREE_MODEL","FREE_CLOUDFLARE_VERIFIED","FREE_GEMINI_VERIFIED",
  "GEMINI_PRIVATE_FREE_VERIFIED","GROQ_PRIVATE_VERIFIED","GROQ_MODELS","TRACE_READER","DEMO_SOURCE_SHA","LOCAL_RUNTIME_BRIDGE_TOKEN"];

export const validTransferId=id=>typeof id==="string"&&idPattern.test(id);
function quote(name){if(!identifier.test(name))throw Error("migration_identifier");return '"'+name+'"';}
function encodeBytes(value){
  let text="";
  const bytes=new Uint8Array(value instanceof ArrayBuffer?value:value.buffer,value.byteOffset??0,value.byteLength);
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
}
export function encodePortable(value){
  if(value===undefined)return {$missleaType:"undefined"};
  if(value===null||typeof value==="boolean"||typeof value==="string")return value;
  if(typeof value==="number"&&Number.isFinite(value))return value;
  if(value instanceof ArrayBuffer||ArrayBuffer.isView(value))return {$missleaType:"bytes",base64:encodeBytes(value)};
  if(Array.isArray(value))return value.map(encodePortable);
  if(value instanceof Date)return {$missleaType:"date",value:value.toISOString()};
  if(typeof value==="object"&&Object.getPrototypeOf(value)===Object.prototype)
    return {$missleaType:"object",entries:Object.entries(value).map(([key,data])=>[key,encodePortable(data)])};
  throw Error("migration_unsupported_value");
}
export function decodePortable(value){
  if(value===null||typeof value==="boolean"||typeof value==="string"||typeof value==="number"&&Number.isFinite(value))return value;
  if(Array.isArray(value))return value.map(decodePortable);
  if(value?.$missleaType==="undefined")return undefined;
  if(value?.$missleaType==="bytes")return Uint8Array.from(atob(value.base64),c=>c.charCodeAt(0)).buffer;
  if(value?.$missleaType==="date")return new Date(value.value);
  if(value?.$missleaType==="object")return Object.fromEntries(value.entries.map(([key,data])=>[key,decodePortable(data)]));
  throw Error("migration_invalid_value");
}

export async function migrationStatus(object){return await object.ctx.storage.get(markerKey)??null;}
export async function migrationAuthority(object){return await object.ctx.storage.get(authorityKey)??null;}
export async function migrationRecordAuthority(object,id,generation){
  if(object.env.MIGRATION_LOCAL_IMPORT!=="yes"||!validTransferId(id)||!validTransferId(generation))throw Error("migration_authority");
  const existing=await migrationAuthority(object);
  if(existing&&existing.id!==id)throw Error("migration_authority_mismatch");
  await object.ctx.storage.put(authorityKey,{id,generation});
}
export async function migrationWork(object,run,blocked=()=>undefined){
  object.migrationBusy=(object.migrationBusy??0)+1;
  try{
    if(await migrationStatus(object))return blocked();
    return await run();
  }finally{object.migrationBusy--;}
}
export async function migrationFreeze(object,id,check=async()=>true){
  if(!validTransferId(id))throw Error("migration_id");
  return object.ctx.blockConcurrencyWhile(async()=>{
    const storage=object.ctx.storage,prior=await storage.get(markerKey);
    if(prior?.id===id)return prior;
    if(prior||object.migrationBusy||!await check())return null;
    return storage.transaction(async t=>{
      const saved={id,alarm:await t.getAlarm()};
      await t.put(markerKey,saved);
      await t.deleteAlarm();
      return saved;
    });
  });
}
export async function migrationThaw(object,id,restoreClock){
  return object.ctx.blockConcurrencyWhile(()=>object.ctx.storage.transaction(async t=>{
    const marker=await t.get(markerKey);
    if(!marker)return true;
    if(marker.id!==id||marker.committed)return false;
    await t.delete(markerKey);
    const alarm=restoreClock?await restoreClock(t,marker.alarm):marker.alarm;
    if(alarm!==null)await t.setAlarm(Math.max(Date.now()+1,alarm));
    return true;
  }));
}
export async function migrationCommit(object,id){
  return object.ctx.storage.transaction(async t=>{
    const marker=await t.get(markerKey);
    if(marker?.id!==id)return false;
    await t.put(markerKey,{...marker,committed:true,generation:marker.generation??id});
    return true;
  });
}
export async function migrationHandoff(object,id,previous){
  return object.ctx.storage.transaction(async t=>{
    const marker=await t.get(markerKey);
    if(!marker?.committed||marker.generation!==previous)return false;
    await t.put(markerKey,{...marker,generation:id});
    return true;
  });
}
async function signature(env,message){
  if(typeof env.LOCAL_RUNTIME_BRIDGE_TOKEN!=="string"||env.LOCAL_RUNTIME_BRIDGE_TOKEN.length<32)throw Error("migration_bridge_missing");
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(env.LOCAL_RUNTIME_BRIDGE_TOKEN),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(message))))
    .map(x=>x.toString(16).padStart(2,"0")).join("");
}
export const commitment=(env,id,generation=id)=>signature(env,"misslea-commit-v2/"+id+"/"+generation);
const sourceCommitment=(env,id,previous,next)=>signature(env,"misslea-source-commit-v1/"+id+"/"+previous+"/"+next);
function tables(sql){
  return sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY rowid").toArray()
    .map(row=>row.name);
}
function columns(sql,name){return sql.exec("PRAGMA table_info("+quote(name)+")").toArray().map(row=>row.name);}
function sequences(sql){
  if(!sql.exec("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").toArray().length)return [];
  const known=new Set(tables(sql));
  return sql.exec("SELECT name,seq FROM sqlite_sequence ORDER BY name").toArray().filter(row=>known.has(row.name));
}
export async function migrationSnapshot(object,id){
  const marker=await migrationStatus(object);
  if(marker?.id!==id||object.migrationBusy)throw Error("migration_not_frozen");
  const {storage}=object.ctx,kv=[];
  let startAfter;
  for(;;){
    const page=await storage.list({limit:128,...(startAfter?{startAfter}:{})});
    for(const [key,value] of page)if(key!==markerKey)kv.push([key,encodePortable(value)]);
    if(page.size<128)break;
    startAfter=[...page.keys()].at(-1);
  }
  const sql=tables(storage.sql).sort().map(name=>{
    const fields=columns(storage.sql,name);
    return {name,columns:fields,rows:storage.sql.exec("SELECT "+fields.map(quote).join(",")+" FROM "+quote(name)).toArray()
      .map(row=>fields.map(field=>encodePortable(row[field])))};
  });
  return {version:1,alarm:marker.alarm,kv,sql,sequences:sequences(storage.sql)};
}
export async function migrationRestore(object,id,snapshot,local){
  if(local!=="yes"||!validTransferId(id)||snapshot?.version!==1||
    snapshot.alarm!==null&&!Number.isSafeInteger(snapshot.alarm)||!Array.isArray(snapshot.kv)||!Array.isArray(snapshot.sql)||!Array.isArray(snapshot.sequences))
    throw Error("migration_import_denied");
  const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(data)))))
    .map(x=>x.toString(16).padStart(2,"0")).join("");
  const hash=await digest(snapshot);
  return object.ctx.blockConcurrencyWhile(async()=>{
    const storage=object.ctx.storage,prior=await storage.get(markerKey),sql=storage.sql;
    if(prior)return prior.id===id&&prior.hash===hash;
    if((await storage.list({limit:1})).size||object.migrationBusy||await storage.getAlarm()!==null)throw Error("migration_target_not_empty");
    return storage.transaction(async t=>{
      if(snapshot.sql.some(table=>table.name==="experience_bootstrap")&&!tables(sql).includes("experience_bootstrap"))
        sql.exec("CREATE TABLE experience_bootstrap (name TEXT PRIMARY KEY)");
      if(snapshot.sql.some(table=>table.name==="execution_note_parts")&&tables(sql).includes("execution_note"))
        setupNoteParts(sql);
      if(snapshot.sql.some(table=>table.name==="execution_checkpoint_parts")&&tables(sql).includes("execution_continuations"))
        setupCheckpointParts(sql);
      const current=tables(sql);
      if(current.length!==snapshot.sql.length||current.some(name=>!snapshot.sql.some(table=>table.name===name)))throw Error("migration_table_mismatch");
      for(const name of current){
        const n=sql.exec("SELECT count(*) n FROM "+quote(name)).one().n;
        if(n&&(name!=="experience_local"||n!==1||sql.exec("SELECT dropped,rejected FROM experience_local WHERE id=1").one().dropped!==0||
          sql.exec("SELECT rejected FROM experience_local WHERE id=1").one().rejected!==0))throw Error("migration_target_not_empty");
      }
      for(const name of [...current].reverse())sql.exec("DELETE FROM "+quote(name));
      for(const name of current){
        const data=snapshot.sql.find(table=>table.name===name),fields=columns(sql,name);
        if(JSON.stringify(data.columns)!==JSON.stringify(fields)||!Array.isArray(data.rows))throw Error("migration_column_mismatch");
        const statement="INSERT INTO "+quote(name)+" ("+fields.map(quote).join(",")+") VALUES ("+fields.map(()=>"?").join(",")+")";
        for(const row of data.rows){
          if(!Array.isArray(row)||row.length!==fields.length)throw Error("migration_row_mismatch");
          sql.exec(statement,...row.map(decodePortable));
        }
      }
      const sourceSequence=snapshot.sequences;
      const installed=sequences(sql);
      if(sourceSequence.length||installed.length){
        const auto=new Set(sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND upper(sql) LIKE '%AUTOINCREMENT%'").toArray().map(row=>row.name));
        for(const row of sourceSequence)if(!auto.has(row.name)||!Number.isSafeInteger(row.seq)||row.seq<0)throw Error("migration_sequence");
        for(const name of auto)sql.exec("DELETE FROM sqlite_sequence WHERE name=?",name);
        for(const {name,seq} of sourceSequence)sql.exec("INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)",name,seq);
      }
      for(const [key,value] of snapshot.kv){
        if(typeof key!=="string"||key===markerKey)throw Error("migration_key");
        await t.put(key,decodePortable(value));
      }
      await t.put(markerKey,{id,alarm:snapshot.alarm,hash});
      return true;
    });
  }).then(async restored=>{
    if(restored&&await digest(await migrationSnapshot(object,id))!==hash)throw Error("migration_readback_mismatch");
    return restored;
  });
}
function objects(env){return {...Object.fromEntries(Object.entries(names).map(([key,name])=>[key,env.FirstDemo.getByName(name)])),
  dreaming:env.DREAMING.getByName("memory-v1")};}
export async function portableControl(env,operation,body){
  const {id}=body??{},stubs=objects(env),local=env.MIGRATION_LOCAL_IMPORT==="yes";
  if(operation==="status"){
    const frozen=await stubs.foreground.migrationStatus();
    const actor=await stubs.foreground.status().catch(()=>null);
    const authority=local?await stubs.foreground.migrationAuthority():frozen?.committed?{id:frozen.id,generation:frozen.generation}:null;
    return {active:!!actor&&!frozen,frozen:!!frozen,id:frozen?.id??null,committed:frozen?.committed===true,
      authorityId:authority?.id??null,generation:authority?.generation??null};
  }
  if(!validTransferId(id))throw Error("migration_id");
  if(operation==="freeze"){
    const frozen=[];
    try{
      for(const name of objectNames){
        if(!await stubs[name].migrationFreeze(id))throw Error("migration_busy");
        frozen.push(name);
      }
      return {ready:true,id};
    }catch(error){
      for(const name of frozen.reverse())await stubs[name].migrationThaw(id);
      if(!local&&frozen.includes("foreground"))await env.FirstDemo.getByName("migration-ingress-v1").migrationDrain();
      throw error;
    }
  }
  if(operation==="export"){
    const snapshots={};
    for(const name of objectNames)snapshots[name]=await stubs[name].migrationSnapshot(id);
    const hostBindings=Object.fromEntries(hostBindingNames.filter(name=>env[name]!==undefined).map(name=>[name,env[name]]));
    const authority=local?await stubs.foreground.migrationAuthority():{id,generation:id};
    return {version:1,freezeId:id,sourceSha:env.DEMO_SOURCE_SHA,hostBindings,objects:snapshots,
      authorityId:authority?.id??null,generation:authority?.generation??null};
  }
  if(operation==="import"&&local){
    if(body.snapshot?.freezeId!==id||body.snapshot.version!==1)throw Error("migration_snapshot");
    for(const name of objectNames)if(!await stubs[name].migrationRestore(id,body.snapshot.objects[name]))throw Error("migration_restore_mismatch");
    return {ready:true,id};
  }
  if(operation==="commit"&&!local){
    for(const name of objectNames)if((await stubs[name].migrationStatus())?.id!==id)throw Error("migration_id_mismatch");
    const proof=await commitment(env,id,id);
    if(!await stubs.foreground.migrationCommit(id))throw Error("migration_commit");
    return {ready:true,id,generation:id,proof};
  }
  if(operation==="commit"&&local){
    const authority=await stubs.foreground.migrationAuthority(),head=await stubs.foreground.migrationStatus();
    if(!authority||head?.hash||body.authorityId!==authority.id||body.generation!==authority.generation||
      body.proof!==await commitment(env,authority.id,authority.generation))throw Error("migration_source_authority");
    for(const name of objectNames)if((await stubs[name].migrationStatus())?.id!==id)throw Error("migration_id_mismatch");
    if(!await stubs.foreground.migrationCommit(id))throw Error("migration_commit");
    return {ready:true,id,authorityId:authority.id,previousGeneration:authority.generation,
      sourceProof:await sourceCommitment(env,authority.id,authority.generation,id)};
  }
  if(operation==="handoff"&&!local){
    const head=await stubs.foreground.migrationStatus();
    if(!head?.committed||head.generation!==body.previousGeneration||head.generation===id)throw Error("migration_generation_mismatch");
    if(body.recoveryConfirmed!==true&&body.sourceProof!==await sourceCommitment(env,head.id,head.generation,id))throw Error("migration_source_commit_required");
    if(!await stubs.foreground.migrationHandoff(id,head.generation))throw Error("migration_generation_conflict");
    return {ready:true,id,authorityId:head.id,generation:id};
  }
  if(operation==="activate"&&local||operation==="rollback"&&!local){
    const head=await stubs.foreground.migrationStatus();
    if(head===null&&local)return {ready:true,id,alreadyActive:true};
    if(head?.committed)throw Error("migration_committed");
    // Imported state can be armed only when the cloud owner has committed handoff.
    if(local&&head?.hash){
      const authority=await stubs.foreground.migrationAuthority(),authorityId=authority?.id??id;
      if(body.authorityId!==authorityId||body.generation!==id||body.proof!==await commitment(env,authorityId,id))throw Error("migration_commit_required");
      await stubs.foreground.migrationRecordAuthority(authorityId,id);
    }
    for(const name of objectNames)if((await stubs[name].migrationStatus())?.id!==id)throw Error("migration_id_mismatch");
    // Keep the foreground stopped until all other objects are restored.
    for(const name of ["trace","mail","dreaming","foreground"]){
      if(!await stubs[name].migrationThaw(id))throw Error("migration_thaw");
    }
    if(!local)await env.FirstDemo.getByName("migration-ingress-v1").migrationDrain();
    return {ready:true,id};
  }
  throw Error("migration_operation");
}
