import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {build} from "esbuild";
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
const script=(await build({stdin:{contents:`import {Fixture} from './test/fixtures/free.mjs';
import {derivePrivateKey} from './src/trace.mjs';import {sealIntents,persistDecision,readSealedIntent,openIntentJson,sealWorkingNote,readWorkingNote} from './src/lifecycle.mjs';
export {Dreaming} from './src/dreaming.mjs';export {default} from './test/fixtures/free.mjs';
export class FirstDemo extends Fixture {
 async highWater(){this.sql.exec("INSERT INTO experience_outbox(priority,envelope) VALUES(1,'{}')");this.sql.exec('DELETE FROM experience_outbox');}
 async park(){const state=await this.ctx.storage.get('demo-v1-state');state.sequence=25;state.pending={sequence:25,index:1,running:false,opted:true};
   await this.ctx.storage.put('demo-v1-state',state);const action={action:'remember',text:'unexecuted intent'};
   const key=await derivePrivateKey(this.env.DEMO_ADMIN_TOKEN,'misslea-execution-intents-v1','ledger/aes-v1');
   const note=await sealWorkingNote(key,'Future thoughts. '.repeat(19000),true);
   const sealed=await sealIntents(key,25,1,[action]);persistDecision(this.sql,this.env,25,1,'cloudflare',[action],[],Date.now(),[],sealed,{again:true},note);}
 async noteMatches(){
   const key=await derivePrivateKey(this.env.DEMO_ADMIN_TOKEN,'misslea-execution-intents-v1','ledger/aes-v1');
   const note=await readWorkingNote(this.sql,key);
   return note.private&&note.text==='Future thoughts. '.repeat(19000);
 }
 async intent(){const key=await derivePrivateKey(this.env.DEMO_ADMIN_TOKEN,'misslea-execution-intents-v1','ledger/aes-v1');
   const blob=readSealedIntent(this.sql,25,'25:1:0');return await openIntentJson(key,'25:1:0',blob);}
}`,
  resolveDir:new URL("../",import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/i,"")},bundle:true,format:"esm",external:["cloudflare:workers"],write:false})).outputFiles[0].text;
const token="a".repeat(40),bridge="b".repeat(40);
const create=local=>new Miniflare(convertV4MiniflareOptions({workers:[{name:"host",modules:true,script,compatibilityDate:"2026-11-16",
 durableObjects:{FirstDemo:{className:"FirstDemo",useSQLite:true},DREAMING:{className:"Dreaming",useSQLite:true}},
 bindings:{DEMO_ADMIN_TOKEN:token,TELEGRAM_WEBHOOK_SECRET:token,TELEGRAM_OWNER_ID:"42",LOCAL_RUNTIME_BRIDGE_TOKEN:bridge,
   ...(local?{MIGRATION_LOCAL_IMPORT:"yes"}:{} )}}]}));
const call=async(mf,path,body)=>{
 const response=await mf.dispatchFetch("https://local"+path,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token},
   ...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:response.status,data:await response.json()};
};
const relay=async(mf,operation,args,secret=bridge,generation)=>{
 const response=await mf.dispatchFetch("https://local/local-runtime/bridge",{method:"POST",headers:{authorization:"Bearer "+secret,...(generation?{"x-misslea-generation":generation}:{})},
   body:JSON.stringify({operation,args})});
 return {status:response.status,data:await response.json()};
};
test("portable state preserves SQLite high-water marks and defers activation until cloud commitment",async t=>{
 const cloud=create(false),local=create(true),replacement=create(true);t.after(()=>Promise.all([cloud.dispose(),local.dispose(),replacement.dispose()]));
 const ns=await cloud.getDurableObjectNamespace("FirstDemo","host"),object=ns.get(ns.idFromName("first-goal-free-v1"));
 await object.seed();await object.highWater();await object.park();
 const before=await object.status(),id=randomUUID();
 assert.deepEqual((await call(cloud,"/migration/freeze",{id})).data,{ready:true,id});
 const frozen=await call(cloud,"/migration/status");assert.equal(frozen.data.frozen,true);
 assert.equal((await relay(cloud,"ingressClaim",[])).status,409);
 const snapshot=await call(cloud,"/migration/export",{id});assert.equal(snapshot.status,200,JSON.stringify(snapshot.data));
 assert.ok(snapshot.data.objects.foreground.sequences.some(row=>row.name==="experience_outbox"&&row.seq===1));
 assert.deepEqual((await call(local,"/migration/import",{id,snapshot:snapshot.data})).data,{ready:true,id});
 assert.equal((await call(local,"/migration/activate",{id})).status,409);
 const commit=await call(cloud,"/migration/commit",{id});assert.equal(commit.status,200);
 const authority=await relay(cloud,"authority",[]);assert.deepEqual(authority.data.value,{id,generation:id,committed:true,proof:commit.data.proof});
 assert.equal((await relay(cloud,"authority",[],token)).status,401);
 const update={update_id:99,message:{from:{id:42},chat:{id:42,type:"private"},text:"held during transfer"}};
 const send=()=>cloud.dispatchFetch("https://local/telegram",{method:"POST",headers:{"x-telegram-bot-api-secret-token":token},body:JSON.stringify(update)});
 assert.equal((await send()).status,200);assert.equal((await send()).status,200);
 const claimed=(await relay(cloud,"ingressClaim",[],bridge,id)).data.value;assert.equal(claimed.length,1);assert.deepEqual(claimed[0].payload,update);
 assert.deepEqual((await relay(cloud,"ingressClaim",[],bridge,id)).data.value,claimed);
 assert.deepEqual((await relay(cloud,"ingressAck",[[claimed[0].id]],bridge,id)).data.value,{removed:1});
 assert.deepEqual((await relay(cloud,"ingressClaim",[],bridge,id)).data.value,[]);
 assert.deepEqual((await relay(cloud,"broker",[{action:"worker",op:"restore",name:"misslea-first-demo"}],bridge,id)).data.value,{error:"retired_cloud_host"});
 assert.equal((await call(cloud,"/migration/rollback",{id})).status,409);
 assert.equal((await call(cloud,"/resume",{})).status,409);
 assert.equal((await call(local,"/migration/activate",{id,authorityId:id,generation:id,proof:commit.data.proof})).status,200);
 const after=(await call(local,"/status")).data;
 assert.equal(after.nextAt,before.nextAt);assert.equal(after.physicalAlarm,before.physicalAlarm);assert.equal(after.wakes,before.wakes);
 assert.equal(after.hasInFlight,true);assert.equal(after.execution.running,false);
 const localNamespace=await local.getDurableObjectNamespace("FirstDemo","host"),localObject=localNamespace.get(localNamespace.idFromName("first-goal-free-v1"));
 assert.deepEqual(JSON.parse(await localObject.intent()),{action:"remember",text:"unexecuted intent"});
 assert.equal(await localObject.noteMatches(),true);
 const next=randomUUID();
 assert.equal((await call(local,"/migration/freeze",{id:next})).status,200);
 const checkpoint=await call(local,"/migration/export",{id:next});
 assert.equal((await call(replacement,"/migration/import",{id:next,snapshot:checkpoint.data})).status,200);
 const source=await call(local,"/migration/commit",{id:next,authorityId:id,generation:id,proof:commit.data.proof});
 assert.equal(source.status,200);
 assert.equal((await call(local,"/migration/activate",{id:next})).status,409);
 assert.equal((await call(cloud,"/migration/handoff",{id:next,previousGeneration:id})).status,409);
 assert.equal((await call(cloud,"/migration/handoff",{id:next,previousGeneration:id,sourceProof:source.data.sourceProof})).status,200);
 assert.equal((await relay(cloud,"ingressClaim",[],bridge,id)).status,409);
 const newAuthority=(await relay(cloud,"authority",[])).data.value;
 assert.equal(newAuthority.generation,next);
 assert.equal((await call(replacement,"/migration/activate",{id:next,authorityId:id,generation:next,proof:newAuthority.proof})).status,200);
 const afterRepeat=(await call(replacement,"/status")).data;
 assert.equal(await (await replacement.getDurableObjectNamespace("FirstDemo","host")).getByName("first-goal-free-v1").noteMatches(),true);
 assert.equal(afterRepeat.nextAt,before.nextAt);assert.equal(afterRepeat.physicalAlarm,before.physicalAlarm);assert.equal(afterRepeat.wakes,before.wakes);
 assert.equal(afterRepeat.hasInFlight,true);assert.equal(afterRepeat.execution.running,false);
 const replacementNamespace=await replacement.getDurableObjectNamespace("FirstDemo","host");
 assert.deepEqual(JSON.parse(await replacementNamespace.get(replacementNamespace.idFromName("first-goal-free-v1")).intent()),{action:"remember",text:"unexecuted intent"});
});
