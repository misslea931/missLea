import assert from "node:assert/strict";
import {createRequire} from "node:module";
import test from "node:test";
import {
 dreamMemoryStatements,memoryAction,memoryMaintenance,memoryStrength,purgeLivingExperience,searchMemory,validMemoryAction
} from "../src/living-memory.mjs";
import {migrate} from "./fixtures/migrations.mjs";
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
const now=Date.parse("2026-12-15T12:00:00Z");
const day=86400000;

test("existing memories survive and revisions, retrieval, provenance and forgetting share one store",async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:"export default {}",cf:false,
  compatibilityDate:"2026-11-16",d1Databases:{MEMORY:"living-memory-test"}}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY");
 const one=(sql,...args)=>db.prepare(sql).bind(...args).first();
 await migrate(db,["0001_living_memory.sql"]);
 await db.prepare(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
 VALUES('legacy','goal','Original self-chosen goal',.5,.9,.95,.8,.9,'2026-01-01','2026-01-01')`).run();
 await migrate(db,["0002_experience.sql","0003_living_memory_v2.sql","0004_dreaming.sql","0005_living_memory_cycles.sql"]);
 const act=(d,at=now)=>memoryAction(db,{action:"memory",...d},{now:at});
 const legacy=(await act({op:"read",id:"legacy"})).memory;
 assert.equal(legacy.text,"Original self-chosen goal");
 await act({op:"revise",id:"legacy",revision:legacy.revision,confidence:.8});
 assert.equal((await act({op:"read",id:"legacy"})).memory.strength,legacy.strength);
 await db.prepare(`INSERT INTO experience_stream(id,kind,origin,at,compact,eligible,material,detail_until,expires_at)
 VALUES('input-1','input_accepted','owner',?,'{}',1,1,?,?)`).bind(now,now+day,now+day*2).run();
 const note=await act({op:"remember",text:"\u0412\u0441\u0442\u0440\u0435\u0447\u0430 \u0432 \u043f\u043e\u043d\u0435\u0434\u0435\u043b\u044c\u043d\u0438\u043a. SensitiveOldText.",
  sourceIds:["input-1"],confidence:.9,significance:.1,halfDays:2,halfEvents:4});
 assert.equal(note.revision,1);
 const recalled=await searchMemory(db,{query:"\u043f\u043e\u043d\u0435\u0434\u0435\u043b\u044c\u043d\u0438\u043a",limit:1,scope:"minimal",now});
 assert.equal(recalled[0].id,note.id);
 assert.deepEqual(recalled[0].sources,[{id:"input-1",revision:1,role:"context"}]);
 assert.ok(!(await searchMemory(db,{query:"\u043f\u043e\u043d\u0435\u0434\u0435\u043b\u044c\u043d\u0438\u043a",scope:"minimal",now,excludeSourceIds:["input-1"]})).some(r=>r.id===note.id));

 const before=await act({op:"read",id:note.id});
 const later=await act({op:"read",id:note.id},now+day*2);
 assert.equal(later.memory.strength,before.memory.strength/2);
 assert.equal(later.memory.confidence,.9);
 assert.equal(later.memory.significance,.1);
 assert.equal(memoryStrength({strength:.5,strength_at:now,experience_anchor:1,half_days:2,half_events:4,stability:.5},
  {now,experience:5}),.25);
 const edited=await act({op:"revise",id:note.id,revision:1,text:"\u0412\u0441\u0442\u0440\u0435\u0447\u0430 \u043f\u0435\u0440\u0435\u043d\u0435\u0441\u0435\u043d\u0430. [redacted]"});
 assert.equal(edited.revision,2);
 assert.equal(await one("SELECT rowid FROM living_memory_fts WHERE living_memory_fts MATCH 'SensitiveOldText'"),null);
 assert.equal((await act({op:"revise",id:note.id,revision:1,significance:.8})).error,"conflict");
 const linked=await act({op:"link",id:note.id,revision:2,target:"legacy",type:"related"});
 assert.equal(linked.revision,3);
 assert.equal((await act({op:"inspect",id:note.id})).edges.length,1);

 const dream={id:"dream-1",content:"An attributed episode occurred",sourceIds:["input-1"],experience:1,now,
  guard:{sql:"?=1",args:[1]},purgeEpoch:0};
 await db.batch(dreamMemoryStatements(db,dream));
 const derived=(await act({op:"read",id:dream.id})).memory;
 assert.equal(derived.origin,"dream");
 assert.deepEqual(derived.sources,[{id:"input-1",revision:1,role:"evidence"}]);
 await db.batch(dreamMemoryStatements(db,{...dream,id:"stale-epoch",purgeEpoch:1}));
 await db.batch(dreamMemoryStatements(db,{...dream,id:"stale-lease",guard:{sql:"0",args:[]}}));
 assert.equal((await one("SELECT count(*) n FROM living_memory WHERE id IN ('stale-epoch','stale-lease')")).n,0);
 await db.prepare("DELETE FROM experience_stream WHERE id='input-1'").run();
 assert.equal((await act({op:"read",id:dream.id})).memory.sources[0].id,"input-1");

 const quiet=await memoryMaintenance(db,{now:now+60*day});
 assert.equal(quiet.removed,0);
 assert.equal((await act({op:"pin",id:note.id,revision:3})).error,"invalid_memory_action");
 const obsolete=await act({op:"remember",text:"Short memory",halfDays:1,significance:0});
 const pressure=await memoryMaintenance(db,{now:now+61*day,capacityBytes:4096,maxEvictions:1});
 assert.equal(pressure.removed,1);
 assert.equal((await act({op:"read",id:obsolete.id})).error,"memory_missing");
 assert.equal((await act({op:"read",id:note.id})).memory.revision,3);
 assert.equal((await act({op:"read",id:"legacy"})).memory.kind,"goal");
 const readable=await act({op:"export"});
 assert.deepEqual(readable.tombstones.map(x=>[x.id,x.reason]),[[obsolete.id,"capacity"]]);
 await assert.rejects(db.prepare(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
  VALUES(?,'experience','old backup',.5,.5,.5,.5,.5,'2026-01-01','2026-01-01')`).bind(obsolete.id).run(),/forgotten memory/);
 assert.equal(validMemoryAction({action:"memory",op:"delete",id:note.id}),false);

 // A privacy request reaches derivatives even after ordinary expiry removed the source event.
 const parented=await act({op:"remember",text:"Associated private derivative",parent:note.id});
 const linkedNote=await act({op:"remember",text:"Further private derivative"});
 await act({op:"link",id:linkedNote.id,revision:1,target:parented.id,type:"derived_from"});
 const purge=await purgeLivingExperience(db,"input-1",now+62*day);
 assert.deepEqual(purge,{purged:true,newlyMarked:true,forgotten:4,events:0,epoch:1});
 assert.equal((await purgeLivingExperience(db,"input-1",now+62*day)).epoch,1);
 assert.equal((await act({op:"read",id:"legacy"})).memory.kind,"goal");
 assert.deepEqual(await one("SELECT count(*) n FROM living_memory_fts WHERE living_memory_fts MATCH 'derivative'"),{n:0});
 await db.prepare(`INSERT INTO experience_stream(id,kind,origin,at,compact,eligible,material,detail_until,expires_at)
 VALUES('input-1','input_accepted','owner',?,'{}',1,1,?,?),('other','input_accepted','owner',?,'{}',1,1,?,?)`)
  .bind(now,now+day,now+day*2,now,now+day,now+day*2).run();
 assert.equal(await one("SELECT id FROM experience_stream WHERE id='input-1'"),null);
 assert.equal((await one("SELECT id FROM experience_stream WHERE id='other'")).id,"other");
 assert.equal((await act({op:"export"})).experienceTombstones[0].id,"input-1");

 await db.batch([
  db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<129)
   INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
   SELECT 'scope-'||i,'experience','privacy fixture',.5,.5,.5,.5,.5,'2026-01-01','2026-01-01' FROM n`),
  db.prepare(`INSERT INTO living_memory_sources(memory_id,event_id,revision,role)
   SELECT id,'other',1,'context' FROM living_memory WHERE id GLOB 'scope-*'`)
 ]);
 assert.equal((await purgeLivingExperience(db,"other",now+62*day)).error,"privacy_scope_too_large");
 assert.equal((await one("SELECT purge_epoch FROM experience_meta")).purge_epoch,1);
 assert.equal((await one("SELECT count(*) n FROM living_memory_sources WHERE event_id='other'")).n,129);
 await db.prepare("DELETE FROM living_memory WHERE id='scope-129'").run();
 assert.deepEqual(await purgeLivingExperience(db,"other",now+62*day),{purged:true,newlyMarked:true,forgotten:128,events:1,epoch:2});
});
