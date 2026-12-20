import assert from "node:assert/strict";
import test from "node:test";
import {currentCognitiveSnapshot,projectCognitiveView,resolveCognitiveField} from "../src/cognitive-view.mjs";

const asOf=100,scope="runtime";
const row=(id,field,value,detail={})=>{
 const [facet,key]=field.split("/");
 const source={self:"host",past:"receipt",present:"host",world:"sensor",access:"grant"}[facet];
 return {id,facet,key,value,source,at:1,seen:1,scope,...detail};
};
function snapshot(rows,heads,detail={}){
 return {asOf,scope,rows,revision:7,readRevision:7,erased:[],heads,...detail};
}
const decoded=packet=>packet.records.map(record=>Object.fromEntries(packet.columns.map((name,index)=>[name,record[index]])));
const ids=packet=>decoded(packet).map(record=>record.id);
const size=packet=>Buffer.byteLength(JSON.stringify(packet));

test("current snapshot is coherent, scope-bound and compact",()=>{
 const rows=[
   row("identity","self/instance","Miss Lea"),
   row("wake","present/reason","scheduled"),
   row("old","past/outcome","confirmed"),
   row("files","world/outline","unknown"),
   row("access","access/drive","read capability declared")
 ];
 const current=currentCognitiveSnapshot(rows,{asOf,scope,revision:7});
 const packet=projectCognitiveView(current);
 assert.equal(packet.asOf,asOf);
 assert.equal(packet.omitted,0);
 assert.deepEqual(new Set(ids(packet)),new Set(rows.map(r=>r.id)));
 assert(decoded(packet).every(r=>r.status==="latest"));
 assert(!JSON.stringify(packet).includes('"scope"'));
 assert.deepEqual(projectCognitiveView(current,{scope:"foreign"}),undefined);
 assert.equal(currentCognitiveSnapshot([...rows,row("pastIdentity","self/instance","different",{at:2})],{asOf,scope,revision:7}),undefined);
 assert.equal(currentCognitiveSnapshot([...rows,{...rows[0]}],{asOf,scope,revision:7}),undefined);
});
test("known-at read checks effective and observed clocks without resurrecting current expired authority",()=>{
 const rows=[
   row("prior","access/archive","write",{at:12,seen:89}),
   row("change","access/archive","read",{at:32,seen:35,until:90}),
   row("cache","access/archive","write",{source:"cache",at:97,seen:98})
 ];
 const s=snapshot(rows,{"access/archive":["change"]});
 const packet=decoded(projectCognitiveView(s));
 assert.deepEqual(packet.map(r=>[r.id,r.status]),[["change","expired"],["prior","historical"],["cache","report"]]);
 const at25=resolveCognitiveField(s,{facet:"access",key:"archive",tick:25});
 assert.equal(at25.tick,25);
 assert.equal(at25.asOf,100);
 assert.deepEqual(ids(at25),[]);
 assert.deepEqual(ids(resolveCognitiveField(s,{facet:"access",key:"archive",tick:35})),["change"]);
 assert.equal(decoded(resolveCognitiveField(s,{facet:"access",key:"archive",tick:35}))[0].status,"latest");
 assert.equal(resolveCognitiveField(s,{facet:"access",key:"archive",tick:101}),undefined);
});
test("independent witness prevents deleted, forgotten or missing grant from reviving old permission",()=>{
 const older=row("old","access/archive","write",{at:1});
 const newest=row("new","access/archive","denied",{at:10,seen:10});
 const dependent=row("dependent","past/inference","archive unusable",{basedOn:["new"],at:20,seen:20,source:"self"});
 const heads={"access/archive":["new"],"past/inference":["dependent"]};
 const full=snapshot([older,newest,dependent],heads);
 assert.equal(decoded(projectCognitiveView(full)).find(r=>r.id==="new").status,"latest");
 for(const bad of [
   snapshot([older,dependent],heads),
   snapshot([older,{...newest,deleted:true},dependent],heads),
   snapshot([older,{...newest,forget:100},dependent],heads),
   snapshot(full.rows,heads,{erased:["new"]}),
   snapshot(full.rows,{"access/archive":["old"],"past/inference":["dependent"]})
 ]){
   assert.deepEqual(ids(projectCognitiveView(bad)),[]);
   assert.equal(projectCognitiveView(bad).omitted,0);
   assert.deepEqual(ids(resolveCognitiveField(bad,{facet:"access",key:"archive",tick:5})),[]);
 }
 assert.equal(projectCognitiveView({...full,readRevision:8}),undefined);
 assert.equal(projectCognitiveView(full,{asOf:99}),undefined);
});
test("historical cutoff also requires all derivation ancestors to be known then",()=>{
 const ancestor=row("ancestor","present/wake","confirmed",{at:10,seen:50});
 const derived=row("derived","past/recollection","wake was confirmed",{at:10,seen:40,source:"self",basedOn:["ancestor"]});
 const s=snapshot([ancestor,derived],{"present/wake":["ancestor"],"past/recollection":["derived"]});
 assert.deepEqual(ids(resolveCognitiveField(s,{facet:"past",key:"recollection",tick:45})),[]);
 assert.deepEqual(ids(resolveCognitiveField(s,{facet:"past",key:"recollection",tick:50})),["derived"]);
});
test("unadmitted data is excluded transitively, with no counts or identifiers leaked",()=>{
 const rows=[
   row("valid","self/instance","Miss Lea",{untrustedExtra:"never transmit"}),
   row("private","world/private","foreign",{scope:"another"}),
   row("derived","past/derived","derived",{basedOn:["private"]}),
   row("unknown","past/missing","missing",{basedOn:["does_not_exist"]}),
   row("cyclic","present/cycle","cycle",{basedOn:["cycle2"]}),
   row("cycle2","present/cycle2","cycle two",{basedOn:["cyclic"]}),
   row("future","world/future","future",{at:101,seen:101}),
   row("huge","world/huge","中".repeat(220))
 ];
 const heads=Object.fromEntries(rows.map(r=>[r.facet+"/"+r.key,[r.id]]));
 const p=projectCognitiveView(snapshot(rows,heads));
 assert.deepEqual(ids(p),["valid"]);
 assert.equal(p.omitted,0);
 assert(!JSON.stringify(p).includes("never transmit"));
 assert.deepEqual(p,projectCognitiveView(snapshot([...rows].reverse(),heads)));
});
test("layers never split a conflict, resurrect a superseded value or leak a report when its current head does not fit",()=>{
 const rows=[
   row("base","world/site","before",{at:10,seen:10}),
   row("currentA","world/site","A".repeat(70),{at:50,seen:52}),
   row("currentB","world/site","B".repeat(70),{at:50,seen:52}),
   row("rumor","world/site","C",{source:"peer",at:99,seen:99})
 ];
 const s=snapshot(rows,{"world/site":["currentA","currentB"]});
 for(let budget=150;budget<800;budget+=7){
   const p=projectCognitiveView(s,{budget});
   assert(size(p)<=budget);
   const visible=ids(p);
   if(visible.includes("currentA")){
     assert(visible.includes("currentB"));
     assert(decoded(p).slice(0,2).every(r=>r.status==="unresolved"));
   }else assert.deepEqual(visible,[]);
 }
 assert.deepEqual(ids(projectCognitiveView(snapshot([rows[0],rows[2]],s.heads))),[]);
});
test("all current fields receive a chance before a frequent source spends budget on old versions",()=>{
 const rows=[
   row("identity","self/identity","Miss Lea"),
   row("memory","past/memo","considered retaining file",{source:"self"}),
   row("receipt","past/attempt","failed"),
   row("clock","present/clock","current"),
   row("allow","access/drive","read")
 ];
 const heads={
   "self/identity":["identity"],"past/memo":["memory"],"past/attempt":["receipt"],
   "present/clock":["clock"],"access/drive":["allow"],"world/gauge":["g90"],"world/station":["station99"]
 };
 for(let i=40;i<=90;i++)rows.push(row("g"+i,"world/gauge","gauge"+i,{at:i,seen:i}));
 rows.push(row("station99","world/station","station now",{at:99,seen:99}),row("station10","world/station","station earlier",{at:10,seen:10}));
 const s=snapshot(rows,heads),packet=projectCognitiveView(s,{budget:1000});
 const visible=ids(packet);
 assert(visible.includes("station99"));
 assert(visible.includes("station10"));
 assert(visible.includes("g90"));
 assert(visible.indexOf("station99")<visible.indexOf("g89"));
 assert(visible.indexOf("station10")<visible.indexOf("g86")||!visible.includes("g86"));
 assert.equal(packet.omitted+packet.records.length,rows.length);
 assert.deepEqual(packet,projectCognitiveView(snapshot([...rows].reverse(),heads),{budget:1000}));
});
test("packing honors the exact caller-provided representation cost and omits the entire frame if necessary",()=>{
 const rows=[row("unicode","past/memo",'"\u0441\u043b\u043e\u0432\u043e"\\'.repeat(20)),row("clock","present/clock","100")];
 const s=snapshot(rows,{"past/memo":["unicode"],"present/clock":["clock"]});
 // A serialized JSON object embedded within the provider's JSON string.
 const measure=value=>Buffer.byteLength(JSON.stringify(JSON.stringify({cognitive:value})));
 assert.equal(projectCognitiveView(s,{budget:5,measure}),undefined);
 for(const budget of [200,300,400,700]){
   const p=projectCognitiveView(s,{budget,measure});
   assert(measure(p)<=budget);
 }
});
