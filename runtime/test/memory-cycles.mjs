import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import test from "node:test";
import {experienceEvent,readExperience} from "../src/experience.mjs";
import {memoryAction,memoryMaintenance,purgeLivingExperience,contextRecall,recallOpportunity} from "../src/living-memory.mjs";
import {day,lifetime} from "../src/memory-view.mjs";
import {selectPage} from "../src/read-interface.mjs";

const base=Date.UTC(2026,0,1);
function store(t,before){
 const raw=new DatabaseSync(":memory:");
 t.after(()=>raw.close());
 const path=new URL("../migrations/",import.meta.url);
 for(const name of readdirSync(path).filter(x=>x.endsWith(".sql")).sort()){
   if(name.startsWith("0005"))before?.(raw);
   raw.exec(readFileSync(new URL(name,path),"utf8"));
 }
 const size=()=>raw.prepare("SELECT page_size*page_count n FROM pragma_page_size,pragma_page_count").get().n;
 const db={prepare(sql){
   const stmt=raw.prepare(sql);
   let values=[];
   return {bind(...args){values=args;return this;},
     first(key){const row=stmt.get(...values);return Promise.resolve(key?row?.[key]:row??null);},
     all(){const results=stmt.all(...values);return Promise.resolve({results,meta:{size_after:size(),
       changes:raw.prepare("SELECT changes() n").get().n}});},
     run(){return this.all();}};
 },async batch(list){
   raw.exec("BEGIN");
   try{const results=await Promise.all(list.map(s=>s.all()));raw.exec("COMMIT");return results;}
   catch(e){raw.exec("ROLLBACK");throw e;}
 }};
 const act=(op,fields={},days=0,experience)=>memoryAction(db,{action:"memory",op,...fields},{now:base+days*day,experience});
 return {raw,db,act,size};
}

test("unlimited local experience and a pinned note migrate without changing content or the checkpoint",async t=>{
 const {db,act,raw}=store(t,r=>{
   r.exec(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at,pinned)
    VALUES('prior','value','meaning',.7,.5,.5,.5,.5,'2026-01-01','2026-01-01',1);
    INSERT INTO experience_stream(id,kind,at,origin,detail,compact,eligible,material,detail_until,expires_at)
    VALUES('past','input_accepted',${base},'owner','{"full":true}','{}',1,1,9007199254740991,9007199254740991);
    UPDATE dreaming_checkpoint SET cursor=1,generation=7;`);
 });
 assert.equal((await act("read",{id:"prior"})).memory.text,"meaning");
 assert.equal((await act("read",{id:"prior"},421)).error,"memory_missing");
 const e=raw.prepare("SELECT * FROM experience_stream").get();
 assert.equal(e.detail_until,base+21*day);
 assert.equal(e.expires_at,base+90*day);
 assert.equal(e.detail,'{"full":true}');
 assert.equal(raw.prepare("SELECT generation FROM dreaming_checkpoint WHERE cursor=1").get().generation,7);
 assert.equal((await memoryMaintenance(db,{now:base+1000*day,local:true})).measurement,"capacity_unknown");
 assert.equal(raw.prepare("SELECT count(*) n FROM living_memory").get().n,1);
});

test("direct strength, detail, association and graph reachability age independently",async t=>{
 const {act,raw,db}=store(t);
 const a=await act("remember",{text:"Bright voyage",halfDays:100});
 const b=await act("remember",{text:"Harbor day. Forgotten coordinates",gist:"Harbor",halfDays:1});
 const c=await act("remember",{text:"Old photograph",halfDays:1});
 const link=(from,to,n)=>act("link",{id:from.id,target:to.id,type:"related",revision:1,halfDays:n,weight:.8});
 await link(a,b,10);await link(b,c,30);await link(c,b,30);
 const frozen=JSON.stringify(raw.prepare("SELECT * FROM living_memory ORDER BY seq").all());
 assert.equal((await act("read",{id:b.id},1)).memory.fidelity,"fragment");
 assert.equal((await act("read",{id:b.id},2)).memory.text,"Harbor");
 assert.equal((await act("search",{query:"coordinates",before:100},2)).matches.length,0);
 const edge=(await act("inspect",{id:a.id},10)).edges[0];
 assert.equal(edge.weight,.4);
 const via=await act("associate",{id:a.id},10);
 assert.equal(via.matches[0].strength,0);
 assert.equal(via.matches[0].id,b.id);
 assert.equal((await act("associate",{id:b.id},10)).matches.find(x=>x.id===c.id).strength,0);
 assert.equal((await act("spontaneous",{limit:5},10)).matches.length,1);
 assert.equal((await act("read",{id:c.id},10)).memory.strength,0);
 assert.equal((await act("read",{id:c.id},60)).error,"memory_missing");
 assert.equal((await act("export",{},60)).memories.length,1);
 assert.equal((await act("inspect",{id:a.id},60)).edges.length,0);
 assert.equal((await act("read",{id:a.id},0,6144)).error,"memory_missing");
 assert.equal(JSON.stringify(raw.prepare("SELECT * FROM living_memory ORDER BY seq").all()),frozen);
 assert.equal((await memoryMaintenance(db,{now:base+800*day,local:true,capacityBytes:1e9})).removed,0);
 assert.equal(raw.prepare("SELECT count(*) n FROM living_memory_edges").get().n,3);
});

test("SQL and experience reads never expose faded payloads, and only pressure reclaims them",async t=>{
 const {act,raw,db}=store(t);
 const now=Date.now();
 const item=await act("remember",{text:"Old secret portion",gist:"Old",halfDays:1});
 raw.prepare("UPDATE living_memory SET strength_at=?").run(now-3*day);
 let envelope;
 experienceEvent({exec:(_sql,_rank,json)=>{envelope=JSON.parse(json);}},"action_result",
   {action:"reply",status:"confirmed",actionId:"receipt-1"},now-10*day,false,true);
 raw.prepare(`INSERT INTO experience_stream(${Object.keys(envelope).join(",")}) VALUES(${Object.keys(envelope).map(()=>"?")})`).run(...Object.values(envelope));
 const page=sql=>selectPage(db,sql,[],0,10,true);
 assert.equal((await page("SELECT content FROM living_memory")).rows[0].content,"Old");
 for(const sql of ["SELECT content FROM main.living_memory","SELECT * FROM living_memory_fts"])
   assert.equal((await page(sql)).error,"research_store_unavailable");
 assert.equal((await page("SELECT detail FROM experience_stream")).rows[0].detail,null);
 const host={env:{MEMORY_DB:db}};
 assert.equal((await readExperience(host)).items[0].detail.actionId,undefined);
 raw.exec("UPDATE experience_stream SET expires_at=1");
 assert.equal((await readExperience(host)).items.length,0);
 assert.equal((await page("SELECT * FROM experience_stream")).rows.length,0);
 assert.ok(raw.prepare("SELECT detail FROM experience_stream").get().detail.includes("receipt-1"));
 const child=await memoryAction(db,{action:"remember",parent:item.id,text:"My new meaning"},{now});
 assert.equal(child.revision,1);
 await memoryMaintenance(db,{now:now+5*day,local:true,capacityBytes:0});
 assert.equal(raw.prepare("SELECT count(*) n FROM experience_stream").get().n,0);
 assert.equal(raw.prepare("SELECT content FROM living_memory").get().content,"My new meaning");
 assert.equal(raw.prepare("SELECT derived_from FROM living_memory").get().derived_from,null);
});

test("a derivative survives a reclaimed parent with its privacy lineage intact",async t=>{
 const {db,act,raw}=store(t);
 raw.exec(`INSERT INTO experience_stream(id,kind,at,origin,compact,eligible,material,detail_until,expires_at)
    VALUES('root','input_accepted',${base},'owner','{}',1,1,${base+day},${base+2*day})`);
 const a=await act("remember",{text:"Old source",halfDays:1,sourceIds:["root"]});
 const b=await act("remember",{text:"Later account",parent:a.id});
 const c=await act("remember",{text:"New link"});
 await act("link",{id:c.id,revision:1,target:a.id,type:"derived_from",halfDays:.5});
 await memoryMaintenance(db,{now:base+20*day,capacityBytes:1});
 assert.equal((await act("read",{id:a.id},21)).error,"memory_missing");
 for(const {id} of [b,c])assert.equal((await act("read",{id},21)).memory.sources[0].id,"root");
 assert.equal((await purgeLivingExperience(db,"root",base+22*day)).forgotten,2);
 assert.equal(raw.prepare("SELECT count(*) n FROM living_memory").get().n,0);
});

test("ten simulated years of continued experience, autonomous ageing, scarcity and isolation",async t=>{
 const {raw,db,act,size}=store(t);
 const insert=raw.prepare(`INSERT INTO experience_stream(id,kind,at,origin,compact,eligible,material,detail_until,expires_at)
    VALUES(?,'input_accepted',?,'owner','{}',1,1,?,?)`);
 let prior,created=0;
 const years=[];
 for(let d=0;d<3650;d++){
   const now=base+d*day;
   for(let j=0;j<4;j++)insert.run("event:"+d+":"+j,now,now+21*day,now+90*day);
   if(d%5===0){
     const record=await act("remember",{text:"An account of day "+d,gist:"Day "+d,sourceIds:["event:"+d+":0"],
       stability:.1+.1*(created%8)},d);
     assert.equal(record.revision,1);
     if(prior&&created%4!==0){
       assert.equal((await act("link",{id:record.id,revision:1,target:prior.id,type:"related",halfDays:40+created%90},d)).revision,2);
     }
     prior=record;created++;
   }
   if((d+1)%365===0){
     const stamp={now,experience:4*(d+1)};
     const snapshot=raw.prepare(`${lifetime(stamp)} SELECT count(*) reachable,
       sum(current_strength>0) direct,sum(fidelity='full') detailed,sum(fidelity='gist') gist FROM available`).get();
     assert.ok(snapshot.direct>0&&snapshot.reachable>=snapshot.direct&&snapshot.gist>0);
     assert.equal((await memoryMaintenance(db,{...stamp,local:true,capacityBytes:1e9})).removed,0);
     assert.equal(raw.prepare("SELECT count(*) n FROM living_memory").get().n,created);
     assert.ok((await act("search",{query:"account"},d)).matches.length);
     years.push({year:(d+1)/365,stored:created,...snapshot,bytes:size()});
   }
 }
 assert.equal(raw.prepare("SELECT count(*) n FROM experience_stream").get().n,14600);
 const last=years.at(-1);
 assert.ok(last.reachable<created/2&&last.reachable>last.direct);
 const pressure=await memoryMaintenance(db,{now:base+3650*day,local:true,capacityBytes:0,maxEvictions:12});
 assert.equal(pressure.removed,12);
 assert.equal(raw.prepare("SELECT count(*) n FROM experience_stream").get().n,14200);
 assert.equal((await act("export",{},3650+5000)).memories.length,0);
 assert.equal(raw.prepare("SELECT count(*) n FROM living_memory").get().n,created-pressure.removed);
 assert.deepEqual(raw.prepare("PRAGMA foreign_key_check").all(),[]);
 t.diagnostic(JSON.stringify({years,evicted:pressure.removed,afterIsolation:0}));
});


test("independent perception, thought and experience recover a cold neighbor and its counterstatement",async t=>{
 const {db,act,raw}=store(t);
 const save=async(text,props={})=>(await act("remember",{text,...props})).id;
 const pier=await save("Fjord on the coast");
 const note=await save("A lens from the market");
 const recent=await save("A buoy was found");
 const old=await save("I once intended to draw it",{halfDays:1,gist:"An old plan"});
 const change=await save("I changed my mind about making that drawing",{halfDays:1,gist:"A reconsideration"});
 for(const [id,target,type] of [[pier,old,"related"],[change,old,"contradicts"]])
   assert.equal((await act("link",{id,target,revision:1,type,halfDays:10,weight:.9})).error,undefined);
 for(let i=0;i<12;i++)await save("Archive item "+i,{accessibility:1,significance:1});
 const rare=await save("A butterfly",{accessibility:.01});
 const params={now:base+day*7,experience:0,cues:{world:"fjord",thought:"lens",experience:"buoy",dialogue:"archive"}};
 const before=JSON.stringify(raw.prepare("SELECT * FROM living_memory").all());
 const offered=await contextRecall(db,params);
 const via=id=>offered.find(x=>x.id===id);
 assert.equal(via(pier).via,"world");
 assert.equal(via(note).via,"thought");
 assert.equal(via(recent).via,"experience");
 assert.equal(via(old).association.cue,pier);
 assert.equal(via(change).association.type,"contradicts");
 assert.equal(via(change).association.source,change);
 assert.equal(via(change).strength,0);
 assert.equal(via(change).text,"A reconsideration");
 assert.ok(!via(rare));
 const drawn=await contextRecall(db,{...params,draw:.99999999});
 assert.deepEqual(drawn.slice(0,-1),offered);
 assert.equal(drawn.at(-1).via,"spontaneous");
 assert.equal(drawn.at(-1).id,rare);
 assert.deepEqual(drawn,await contextRecall(db,{...params,draw:.99999999}));
 assert.equal(JSON.stringify(raw.prepare("SELECT * FROM living_memory").all()),before);
 assert.ok(!(await contextRecall(db,{...params,now:base+60*day})).some(m=>[old,change].includes(m.id)));
});

test("one elapsed-time opportunity is invariant to subdivisions and never forced",()=>{
 const never=()=>{throw Error("no opportunity")};
 assert.equal(recallOpportunity(0,never),null);
 assert.equal(recallOpportunity(-day,never),null);
 assert.equal(recallOpportunity(day,()=>.13),null);
 assert.equal(recallOpportunity(day,()=>.11),.11);
 assert.equal(recallOpportunity(day/12,()=>.11),null);
 assert.equal(recallOpportunity(2*day,()=>.13),.13);
});

test("exposures use the protected form and the exact delivered revision",async()=>{
 const {memoryExposures}=await import("../src/context-builder.mjs");
 const row={id:"one",revision:4,text:"visible"};
 const c={memory:{recollections:[row,{...row,id:"mask",text:"[redacted]"},
   {...row,id:"ref",detailsOmitted:true},{...row,id:"old",fidelity:"fragment",via:"association"}]},
   world:{self:{recollection:{id:"one",revision:4,excerpt:"vis"}}},
   work:{receipts:[{state:"confirmed",action:"memory",result:{memory:{...row,revision:5}}},
      {state:"confirmed",action:"memory",resultDetailOmitted:true,result:{memory:{...row,id:"missing"}}}]}};
 assert.deepEqual(memoryExposures(c).map(x=>[x.memoryId,x.revision,x.form]),[["one",4,"full"],["old",4,"fragment"],["one",5,"full"]]);
 c.memory.recollections=[];
 assert.deepEqual(memoryExposures(c)[0],{memoryId:"one",revision:4,mode:"context",form:"excerpt",via:"self",characters:3});
});

test("direct recall pages the same visible seeds across validity and decay boundaries",async t=>{
 const {db,act,raw}=store(t);
 const key=(await act("remember",{text:"Snowdrop",halfDays:40})).id;
 const faint=(await act("remember",{text:"Secret word",halfDays:1,gist:"Earlier"})).id;
 await act("link",{id:key,revision:1,target:faint,type:"related"});
 const stamp={now:base+day*7,experience:0};
 const cues={thought:"snowdrop"};
 assert.deepEqual((await contextRecall(db,{...stamp,cues})).map(x=>x.text),["Snowdrop","Earlier"]);
 const add=raw.prepare(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at,valid_until)
  VALUES (?,'fact','Same archive',.8,.5,.5,.5,.8,'2026-01-01','2026-01-01',?)`);
 for(let i=0;i<270;i++)add.run("entry"+i,i%4?null:base+day);
 const visible=fast=>raw.prepare(lifetime(stamp,{seedsOnly:fast})+
   " SELECT id,content,fidelity FROM available WHERE current_strength>0 ORDER BY seq").all();
 assert.deepEqual(visible(true),visible(false));
 const selected=await contextRecall(db,{...stamp,cues,draw:.7});
 assert.equal(selected[0].id,key);
 assert.equal(selected[1].id,faint);
 assert.equal(selected[1].fidelity,"gist");
 assert.equal(selected.at(-1).via,"spontaneous");
 assert.equal(selected.some(x=>x.text.includes("Secret")),false);
});
