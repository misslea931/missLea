import {day,horizons,lifetime} from "./memory-view.mjs";
import {maintainExperience} from "./experience-maintenance.mjs";
const kinds=["experience","fact","skill","belief","goal","value","interpretation"];
const scopes={minimal:{cap:4,preview:420},ordinary:{cap:8,preview:640},deep:{cap:20,preview:1000}};
const edgeTypes=["related","supports","contradicts","derived_from"];
const dimensions=["strength","confidence","significance","accessibility","stability"];
const revisionFields="text gist kind strength confidence significance accessibility stability halfDays halfEvents sensitivity observedAt validFrom validUntil sourceIds";
const operations={
 search:"query scope limit before",read:"id",inspect:"id offset limit",remember:revisionFields+" parent",
 revise:"id revision "+revisionFields,associate:"id limit",spontaneous:"limit",
 link:"id revision target type weight confidence halfDays halfEvents",
 policy:"scope dreaming",quota:"",export:"before afterTombstone afterEventTombstone limit"
};
export const memoryFields={
 remember:operations.remember,revise:operations.revise,
 memory:[...new Set(["op",...Object.values(operations).join(" ").split(" ").filter(Boolean)])].join(" ")
};

const nonempty=x=>typeof x==="string"&&x.trim().length>0;
const key=nonempty;
const integer=Number.isSafeInteger;
const weight=x=>Number.isFinite(x)&&x>=0&&x<=1;
const epoch=x=>x===null||integer(x)&&x>=0&&x<=8640000000000000;
const bounded=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const limitOf=(x,max)=>integer(x)?Math.max(1,Math.min(x,max)):max;
const own=(x,k)=>Object.hasOwn(x,k);
const stmt=(db,sql,...params)=>db.prepare(sql).bind(...params);
const rows=async(db,sql,...params)=>(await stmt(db,sql,...params).all()).results;
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);

export function validMemoryAction(d){
 if(!object(d))return false;
 const op=d.action==="memory"?d.op:d.action;
 if(!own(operations,op)||!["memory","remember","revise"].includes(d.action))return false;
 if(!Object.keys(d).every(k=>k==="action"||k==="op"&&d.action==="memory"||operations[op].split(" ").includes(k)))return false;
 if(["read","inspect","associate","revise","link"].includes(op)&&!key(d.id))return false;
 if(["revise","link"].includes(op)&&!(integer(d.revision)&&d.revision>0))return false;
 if(op==="remember"&&!nonempty(d.text))return false;
 if(op==="revise"&&!revisionFields.split(" ").some(k=>own(d,k)))return false;
 if(own(d,"text")&&!(nonempty(d.text)))return false;
 if(own(d,"gist")&&(!nonempty(d.gist)||d.text&&d.gist.length>=d.text.length))return false;
 if(own(d,"query")&&!(typeof d.query==="string"))return false;
 if(own(d,"kind")&&!kinds.includes(d.kind)||own(d,"scope")&&!own(scopes,d.scope))return false;
 if(own(d,"sensitivity")&&!["private","restricted"].includes(d.sensitivity))return false;
 if(own(d,"dreaming")&&typeof d.dreaming!=="boolean")return false;
 if(own(d,"sourceIds")&&!(Array.isArray(d.sourceIds)&&d.sourceIds.every(key)))return false;
 if(own(d,"parent")&&!key(d.parent))return false;
 if(dimensions.some(k=>own(d,k)&&!weight(d[k]))||own(d,"weight")&&!weight(d.weight))return false;
 if(own(d,"halfDays")&&!bounded(d.halfDays,.25,36525)||own(d,"halfEvents")&&!bounded(d.halfEvents,1,1e9))return false;
 if(["observedAt","validFrom","validUntil"].some(k=>own(d,k)&&!epoch(d[k])))return false;
 if(d.validFrom!=null&&d.validUntil!=null&&d.validFrom>d.validUntil)return false;
 if(["before","afterTombstone","afterEventTombstone","limit","offset"].some(k=>own(d,k)&&!(integer(d[k])&&d[k]>=(k.startsWith("after")||k==="offset"?0:1))))return false;
 return op!=="link"||key(d.target)&&d.target!==d.id&&edgeTypes.includes(d.type);
}

function halfLives(stability){
 return {halfDays:7*100**stability,halfEvents:32*1024**stability};
}
function anchor(row){
 const halves=halfLives(row.stability);
 return {at:row.strength_at??(Date.parse(row.updated_at)||0),experience:row.experience_anchor,
   halfDays:row.half_days??halves.halfDays,halfEvents:row.half_events??halves.halfEvents};
}
export function memoryStrength(row,{now,experience}){
 const a=anchor(row);
 const elapsed=Math.max(0,now-a.at)/day;
 const events=Math.max(0,experience-a.experience);
 const age=elapsed/a.halfDays+events/a.halfEvents;
 return age>=horizons?0:row.strength*2**-age;
}

const policyView=p=>({scope:p.scope,dreaming:!!p.dreaming,pressure:!!p.pressure,
 sizeBytes:p.size_bytes,headroomBytes:p.headroom_bytes,measuredAt:p.measured_at,
 growthBytesPerDay:p.growth_per_day,evicted:p.evicted});
export async function memoryPolicy(db){
 return policyView(await db.prepare("SELECT * FROM living_memory_policy WHERE id=1").first());
}
async function clock(db,options){
 const experience=options.experience??await db.prepare("SELECT material_count FROM experience_meta WHERE id=1").first("material_count");
 return {experience,now:options.now??Date.now()};
}
const providerRestriction=`(m.sensitivity='restricted' OR EXISTS(SELECT 1 FROM living_memory_sources s JOIN experience_stream x ON x.id=s.event_id
  WHERE s.memory_id=m.id AND x.origin='external' AND json_extract(x.compact,'$.provenance') IS NOT 'independent'))`;
const provenance=`COALESCE((SELECT json_group_array(json_object('id',event_id,'revision',revision,'role',role))
 FROM (SELECT event_id,revision,role FROM living_memory_sources WHERE memory_id=m.id
 ORDER BY revision DESC,event_id)),'[]') AS sources,
 ${providerRestriction} AS provider_restricted`;
function record(row,stamp,full=false){
 const {id,revision,kind,content,origin,sensitivity,confidence,significance,accessibility,stability,fidelity}=row;
 const view={id,revision,kind,text:content,origin,confidence,significance,accessibility,
   strength:memoryStrength(row,stamp),observedAt:row.observed_at??(Date.parse(row.created_at)||null),
   validFrom:row.valid_from,validUntil:row.valid_until,sources:JSON.parse(row.sources??"[]")};
 if(fidelity!=="full")view.fidelity=fidelity;
 if(row.partial||fidelity==="fragment")view.partial=true;
 if(row.provider_restricted)view.providerRestricted=true;
 if(full)Object.assign(view,{stability,sensitivity,createdAt:row.created_at,updatedAt:row.updated_at,
   strengthAnchor:{...anchor(row),value:row.strength},parent:row.derived_from,sequence:row.seq});
 return view;
}

// Rank only visible words. The external FTS index also contains faded details.
function terms(query){
 const words=query.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
 // SQLite lower() is ASCII-only. Include common non-ASCII case variants.
 return JSON.stringify([...new Set(words.flatMap(w=>[w,w.toUpperCase(),w[0].toUpperCase()+w.slice(1)]))]);
}
const lexical=`EXISTS(SELECT 1 FROM json_each(?) WHERE instr(lower(m.content),value)>0)`;
const excluded=`NOT EXISTS(SELECT 1 FROM living_memory_sources s JOIN json_each(?) x ON x.value=s.event_id
 WHERE s.memory_id=m.id)`;
function preview(row,stamp,options){
 const view=record(row,stamp);
 const n=scopes[options.scope??"ordinary"].preview;
 if(!options.wholeRecords&&view.text.length>n){
   view.text=view.text.slice(0,n);
   view.partial=true;
 }
 return view;
}
async function adjacent(db,stamp,seeds,limit,options={}){
 const edges=await rows(db,`${lifetime(stamp)}, cues AS (
   SELECT value AS id FROM json_each(?)
 ), neighbors AS (
   SELECT p.*,c.id AS cue,CASE WHEN p.source=c.id THEN p.target ELSE p.source END AS other
   FROM paths p JOIN cues c ON c.id=p.source OR c.id=p.target
   ${options.counterOnly?"WHERE p.type='contradicts'":""}
 ), ranked AS (
   SELECT *,row_number() OVER (PARTITION BY other ORDER BY weight DESC,confidence DESC,cue,type) AS n
   FROM neighbors WHERE other NOT IN (SELECT id FROM cues)
 )
 SELECT m.*,${provenance},e.cue,e.type,e.weight,e.source,e.target
 FROM ranked e JOIN available m ON m.id=e.other WHERE e.n=1 AND m.sensitivity='private' AND ${excluded}
 ${options.contextOnly?`AND NOT ${providerRestriction}`:''}
 ORDER BY e.weight DESC,e.confidence DESC,m.seq DESC LIMIT ?`,
 JSON.stringify(seeds),JSON.stringify(options.excludeSourceIds??[]),limit);
 return edges.map(r=>({...preview(r,stamp,options),association:{cue:r.cue,source:r.source,target:r.target,type:r.type,weight:r.weight}}));
}
// A single opportunity belongs to a logical wake. A technical continuation,
// provider retry or additional thought does not buy another draw.
export function recallOpportunity(elapsed,random=Math.random){
 if(!Number.isFinite(elapsed)||elapsed<=0)return null;
 // Initial calibration: a 12% chance over one elapsed day.
 const probability=-Math.expm1(Math.log1p(-.12)*elapsed/day);
 return random()<probability?random():null;
}

const tokens=text=>new Set(text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]);
const drawWeight=row=>.05+row.current_strength*(1+row.significance);

// Use the functional projection only. Match independent sources before filling
// the ordinary scope from intrinsic accessibility. One scan supplies term
// frequencies and the optional weighted draw; no new persistent index.
export async function contextRecall(db,{cues={},excludeSourceIds=[],draw,...options}={}){
 const stamp=await clock(db,options);
 const scope=(await memoryPolicy(db)).scope,limit=scopes[scope].cap;
 const signals=["input","world","thought","experience","dialogue"].flatMap(name=>{
   const text=cues[name];
   if(typeof text!=="string"||!text.trim())return [];
   return [{name,terms:tokens(text)}];
 });
 const wanted=new Set(signals.flatMap(s=>[...s.terms])),frequency=new Map(),pool=[];
 const eligible=`m.sensitivity='private' AND m.current_strength>0 AND ${excluded} AND NOT ${providerRestriction}`;
 const excludedIds=JSON.stringify(excludeSourceIds);
 // Page the D1 transport, never truncate the accessible population at a page boundary.
 let before=Number.MAX_SAFE_INTEGER;
 for(;;){
   const page=await rows(db,`${lifetime(stamp,{seedsOnly:true})}
     SELECT m.id,m.seq,m.content,m.revision,m.current_strength,m.significance,m.accessibility
     FROM available m WHERE m.seq<? AND ${eligible} ORDER BY m.seq DESC LIMIT 128`,before,excludedIds);
   for(const {content,...m} of page){
     const hits=wanted.size?[...tokens(content)].filter(w=>wanted.has(w)):[];
     for(const w of hits)frequency.set(w,(frequency.get(w)??0)+1);
     pool.push({...m,hits,rank:m.accessibility+m.significance*.7+m.current_strength*.35});
   }
   if(page.length<128)break;
   before=page.at(-1).seq;
 }
 if(!pool.length)return [];
 pool.sort((a,b)=>b.rank-a.rank||b.seq-a.seq);
 const queues=signals.map(({name,terms})=>pool.map(m=>({m,name,
   score:m.hits.reduce((score,w)=>score+(terms.has(w)?Math.log((1+pool.length)/(.5+frequency.get(w))):0),0)}))
   .filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,limit));
 const direct=new Map();
 for(let depth=0;depth<limit;depth++)for(const q of queues){
   const x=q[depth];
   if(x&&!direct.has(x.m.id)&&direct.size<limit)direct.set(x.m.id,x.name);
 }
 const roots=[...new Set(queues.filter(q=>q.length).map(q=>q[0].m.id))];
 for(const m of pool)if(direct.size<limit&&!direct.has(m.id))direct.set(m.id,"accessible");
 const revisions=pool.filter(x=>direct.has(x.id)).map(({id,revision})=>[id,revision]);
 const projected=await rows(db,`${lifetime(stamp,{seedsOnly:true})}
   SELECT m.*,${provenance} FROM available m WHERE ${eligible} AND (m.id,m.revision) IN
     (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))`,
   excludedIds,JSON.stringify(revisions));
 const byId=new Map(projected.map(m=>[m.id,{...record(m,stamp),via:direct.get(m.id)}]));
 const cuesFound=roots.filter(id=>byId.has(id));
 const linkOptions={wholeRecords:true,contextOnly:true,excludeSourceIds};
 const neighbors=scope==="minimal"||!cuesFound.length?[]:await adjacent(db,stamp,cuesFound,limit,linkOptions);
 // A remembered intention and its later reconsideration have no special
 // status. Check a reached neighbor for counterevidence just like any other node.
 const reached=neighbors.map(x=>x.id);
 const corrections=reached.length?(await adjacent(db,stamp,reached,limit,{...linkOptions,counterOnly:true}))
   .filter(x=>x.association.type==="contradicts"&&!cuesFound.includes(x.id)):[];
 const selected=new Map();
 const offer=m=>{if(m&&selected.size<limit&&!selected.has(m.id))selected.set(m.id,m);};
 for(const id of cuesFound)offer(byId.get(id));
 for(const m of neighbors){
   if(!selected.has(m.association.cue))continue;
   offer({...m,via:"association"});
   for(const correction of corrections)if(correction.association.cue===m.id&&selected.has(m.id))
     offer({...correction,via:"association"});
 }
 for(const id of direct.keys())offer(byId.get(id));
 if(Number.isFinite(draw)&&draw>=0&&draw<1){
   const others=pool.filter(x=>!selected.has(x.id));
   let at=others.reduce((sum,m)=>sum+drawWeight(m),0)*draw;
   const hit=others.find(m=>(at-=drawWeight(m))<0);
   if(hit){
     const [item]=await rows(db,`${lifetime(stamp,{seedsOnly:true})} SELECT m.*,${provenance}
       FROM available m WHERE ${eligible} AND m.id=? AND m.revision=?`,excludedIds,hit.id,hit.revision);
     if(item)selected.set(item.id,{...record(item,stamp),via:"spontaneous"});
   }
 }
 return [...selected.values()];
}

export async function searchMemory(db,options={}){
 const stamp=await clock(db,options);
 const scope=options.scope??(await memoryPolicy(db)).scope;
 const limit=options.limit??scopes[scope].cap;
 const match=terms([options.query,options.continuityQuery].filter(Boolean).join(" "));
 const order=options.spontaneous?
   "(-ln((abs(random()/9223372036854775808.0)+1e-12))/(.05+m.current_strength*(1+m.significance))) ASC":
   "(relevance*3+m.accessibility+m.significance*.7+m.current_strength*.35) DESC,m.seq DESC";
 const candidates=await rows(db,`${lifetime(stamp)}
   SELECT m.*,${provenance},${lexical} AS relevance FROM available m
   WHERE m.sensitivity='private' AND m.current_strength>0 AND ${excluded}
   ORDER BY ${order} LIMIT ?`,match,JSON.stringify(options.excludeSourceIds??[]),limit);
 const direct=candidates.map(r=>preview(r,stamp,{...options,scope}));
 if(!options.associations||!direct.length||scope==="minimal"||limit===1)return direct;
 const slots=Math.min(scope==="deep"?6:3,Math.max(1,Math.floor(limit/3)));
 const head=direct.slice(0,limit-slots);
 const linked=await adjacent(db,stamp,head.map(r=>r.id),limit-head.length,{...options,scope});
 const ids=new Set(linked.map(r=>r.id));
 return [...head,...linked,...direct.slice(head.length).filter(r=>!ids.has(r.id))].slice(0,limit);
}

const preparedInsert=(db,r,guard="1",args=[])=>stmt(db,`INSERT INTO living_memory
 (id,kind,content,strength,confidence,significance,accessibility,stability,derived_from,created_at,updated_at,origin,
 sensitivity,observed_at,valid_from,valid_until,strength_at,experience_anchor,half_days,half_events,gist)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (${guard})
 AND NOT EXISTS(SELECT 1 FROM living_memory WHERE id=?)
 AND NOT EXISTS(SELECT 1 FROM living_memory_tombstones WHERE id=?)`,
 r.id,r.kind,r.content,r.strength,r.confidence,r.significance,r.accessibility,r.stability,r.parent,
 r.iso,r.iso,r.origin,r.sensitivity,r.observedAt,r.validFrom,r.validUntil,r.now,r.experience,r.halfDays,r.halfEvents,
 r.gist,...args,r.id,r.id);
const preparedSources=(db,id,revision,sourceIds,role,insertOnly=true)=>stmt(db,`INSERT OR IGNORE INTO living_memory_sources
 (memory_id,event_id,revision,role) SELECT ?,e.id,?,? FROM json_each(?) j JOIN experience_stream e ON e.id=j.value
 WHERE ${insertOnly?"changes()=1":"1"}`,id,revision,role,JSON.stringify(sourceIds));
function initial(d,stamp,origin){
 const stability=d.stability??.5;
 const halves=halfLives(stability);
 const kind=d.kind??"experience";
 return {...stamp,id:d.id??crypto.randomUUID(),iso:new Date(stamp.now).toISOString(),kind,content:d.text,
   strength:d.strength??.5,confidence:d.confidence??.5,significance:d.significance??.5,accessibility:d.accessibility??.5,
   stability,origin,parent:d.parent??null,sensitivity:d.sensitivity??"private",
   observedAt:d.observedAt??stamp.now,validFrom:d.validFrom??null,validUntil:d.validUntil??null,
   halfDays:d.halfDays??halves.halfDays,halfEvents:d.halfEvents??halves.halfEvents,
   gist:d.gist??null};
}

export function dreamMemoryStatements(db,{id,content,gist,sourceIds,parents=[],contextIds=[],contextParents=[],links=[],interpretation=false,
 stability,experience,now,observedAt,guard,purgeEpoch}){
 if(!key(id)||!nonempty(content)||!Array.isArray(sourceIds)||!(sourceIds.length||parents.length)||
   !sourceIds.every(key)||!parents.every(key)||!integer(purgeEpoch)||purgeEpoch<0)throw Error("invalid dream memory basis");
 const uniqueSources=[...new Set(sourceIds)];
 const r=initial({id,text:content,gist,parent:parents[0],kind:interpretation?"interpretation":"experience",observedAt,
   confidence:interpretation ? .5 : .85,significance:.45,accessibility:.4,strength:.6,stability:stability??.4},{experience,now},"dream");
 const fence=`(${guard.sql}) AND (SELECT purge_epoch FROM experience_meta WHERE id=1)=?
 AND (SELECT count(*) FROM experience_stream e JOIN json_each(?) j ON j.value=e.id
 WHERE e.eligible=1 AND e.expires_at>?)=?`;
 const params=[...guard.args,purgeEpoch,JSON.stringify(uniqueSources),now,uniqueSources.length];
 const statements=[preparedInsert(db,r,fence,params),stmt(db,`INSERT OR IGNORE INTO living_memory_sources
   (memory_id,event_id,revision,role)
   SELECT ?,value,1,'evidence' FROM json_each(?) WHERE changes()=1
   UNION ALL SELECT ?,s.event_id,1,'context' FROM living_memory_sources s JOIN json_each(?) j ON j.value=s.memory_id
   WHERE changes()=1
   UNION ALL SELECT ?,value,1,'context' FROM json_each(?) WHERE changes()=1`,
   id,JSON.stringify(uniqueSources),id,JSON.stringify([...new Set([...parents,...contextParents])]),id,JSON.stringify(contextIds))];
 if(links.length)statements.push(stmt(db,`INSERT OR IGNORE INTO living_memory_edges
   (source,target,type,weight,confidence,born_at,experience_anchor)
   SELECT ?,json_extract(value,'$.to'),json_extract(value,'$.type'),coalesce(json_extract(value,'$.weight'),.5),.5,?,?
   FROM json_each(?) WHERE ${fence} AND EXISTS(SELECT 1 FROM living_memory WHERE id=? AND strength_at=?)`,
   id,now,experience,JSON.stringify(links),...params,id,now));
 return statements;
}

const changed=r=>r.success!==false&&r.meta?.changes>0;
const editable={text:"content",gist:"gist",kind:"kind",confidence:"confidence",significance:"significance",
 accessibility:"accessibility",stability:"stability",sensitivity:"sensitivity",observedAt:"observed_at",
 validFrom:"valid_from",validUntil:"valid_until"};
async function revise(db,d,stamp,op,restricted){
 const row=await stmt(db,`${lifetime(stamp)} SELECT * FROM available WHERE id=? AND revision=?`,d.id,d.revision).first();
 if(!row)return {error:"conflict"};
 if(d.gist&&!d.text&&d.gist.length>=row.content.length)return {error:"invalid_gist"};
 const fields={},extra=[];
 // Legacy rows derive their anchor from updated_at until their first managed revision.
 if(row.strength_at===null)fields.strength_at=anchor(row).at;
 for(const [field,column] of Object.entries(editable))if(own(d,field)&&op!=="link")fields[column]=d[field];
 const validFrom=own(d,"validFrom")?d.validFrom:row.valid_from;
 const validUntil=own(d,"validUntil")?d.validUntil:row.valid_until;
 if(validFrom!=null&&validUntil!=null&&validFrom>validUntil)return {error:"validity_interval"};
 if(op!=="link"&&["strength","stability","halfDays","halfEvents"].some(k=>own(d,k))){
   const halves=own(d,"stability")?halfLives(d.stability):anchor(row);
   fields.strength=d.strength??memoryStrength(row,stamp);
   fields.strength_at=stamp.now;
   fields.experience_anchor=stamp.experience;
   fields.half_days=d.halfDays??halves.halfDays;
   fields.half_events=d.halfEvents??halves.halfEvents;
 }
 if(op==="revise"){
   if(own(d,"text")&&!own(d,"gist"))fields.gist=null;
   fields.origin="deliberate";
   if(restricted||row.sensitivity==="restricted")fields.sensitivity="restricted";
 }
 const link=op==="link";
 if(link){
   const target=await stmt(db,`${lifetime(stamp)} SELECT sensitivity FROM available WHERE id=?`,d.target).first();
   if(!target)return {error:"target_missing"};
   if(d.type==="derived_from"&&target.sensitivity==="restricted")fields.sensitivity="restricted";
 }
 const setters=Object.keys(fields).map(k=>k+"=?").join(",");
 const change=stmt(db,`UPDATE living_memory SET revision=revision+1,updated_at=?${setters?","+setters:""}
 WHERE id=? AND revision=?${link?" AND EXISTS (SELECT 1 FROM living_memory WHERE id=?)":""}`,
 new Date(stamp.now).toISOString(),...Object.values(fields),d.id,d.revision,...(link?[d.target]:[]));
 if(op==="link"){
   extra.push(stmt(db,`INSERT INTO living_memory_edges(source,target,type,weight,confidence,born_at,experience_anchor,half_days,half_events)
    SELECT ?,?,?,?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(source,target,type)
    DO UPDATE SET weight=excluded.weight,confidence=excluded.confidence,born_at=excluded.born_at,
     experience_anchor=excluded.experience_anchor,half_days=excluded.half_days,half_events=excluded.half_events`,
   d.id,d.target,d.type,d.weight??.5,d.confidence??.5,stamp.now,stamp.experience,d.halfDays??90,d.halfEvents??2048));
 }else if(d.sourceIds?.length){
   extra.push(preparedSources(db,d.id,d.revision+1,d.sourceIds,"context"));
 }
 const [r]=await db.batch([change,...extra]);
 return changed(r)?{id:d.id,revision:d.revision+1}:{error:"conflict"};
}

async function exportPage(db,d,stamp){
 const limit=limitOf(d.limit,16);
 const [notes,tombstones,events,epoch]=await db.batch([
  stmt(db,`${lifetime(stamp)} SELECT m.*,${provenance},(SELECT json_group_array(
    json_object('target',target,'type',type,'weight',weight,'confidence',confidence))
    FROM paths WHERE source=m.id) AS edges
    FROM available m WHERE m.seq<? ORDER BY m.seq DESC LIMIT ?`,d.before??Number.MAX_SAFE_INTEGER,limit),
  stmt(db,`SELECT seq,id,revision,forgotten_at AS at,reason FROM living_memory_tombstones
    WHERE seq>? ORDER BY seq LIMIT ?`,d.afterTombstone??0,limit),
  stmt(db,`SELECT seq,id,purged_at AS at FROM experience_tombstones
    WHERE seq>? ORDER BY seq LIMIT ?`,d.afterEventTombstone??0,limit),
  db.prepare("SELECT purge_epoch FROM experience_meta WHERE id=1")
 ]);
 const data={format:"misslea-living-memory",version:2,memories:notes.results.map(r=>({...record(r,stamp,true),edges:JSON.parse(r.edges??"[]")})),
   tombstones:tombstones.results,experienceTombstones:events.results,purgeEpoch:epoch.results[0].purge_epoch,
   nextBefore:notes.results.at(-1)?.seq??null,nextTombstone:tombstones.results.at(-1)?.seq??null,
   nextEventTombstone:events.results.at(-1)?.seq??null};
 const bytes=new TextEncoder().encode(JSON.stringify(data));
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return {...data,sha256:[...hash].map(x=>x.toString(16).padStart(2,"0")).join("")};
}

export async function memoryAction(db,d,options={}){
 if(!validMemoryAction(d))return {error:"invalid_memory_action"};
 const op=d.action==="memory"?d.op:d.action;
 if(op==="policy"){
   if(own(d,"scope")||own(d,"dreaming")){
     await stmt(db,`UPDATE living_memory_policy SET scope=coalesce(?,scope),dreaming=coalesce(?,dreaming) WHERE id=1`,
      d.scope??null,own(d,"dreaming")?Number(d.dreaming):null).run();
   }
   return memoryPolicy(db);
 }
 if(op==="quota")return memoryPolicy(db);
 if(op==="search"&&d.before!==undefined){
   // Exhaustive cursor traversal is independent of the spontaneous recall ranking.
   const stamp=await clock(db,options),limit=d.limit??scopes.ordinary.cap,match=terms(d.query??"");
   const found=await rows(db,`${lifetime(stamp)} SELECT m.*,${provenance} FROM available m
     WHERE m.sensitivity='private' AND m.current_strength>0 AND m.seq<? ${match!=="[]"?"AND "+lexical:""}
     ORDER BY m.seq DESC LIMIT ?`,d.before,...(match!=="[]"?[match]:[]),limit+1);
   return {matches:found.slice(0,limit).map(r=>record(r,stamp,true)),before:found.length>limit?found[limit-1].seq:null};
 }
 if(op==="search"){
   const matches=await searchMemory(db,{...options,...d,associations:true});
   const last=await db.prepare("SELECT coalesce(max(seq),0)+1 AS first FROM living_memory").first("first");
   return {matches,scanBefore:last};
 }
 const stamp=await clock(db,options);
 if(op==="associate")return {matches:await adjacent(db,stamp,[d.id],d.limit??8,{wholeRecords:true})};
 if(op==="spontaneous")return {matches:await searchMemory(db,{...stamp,limit:d.limit??1,spontaneous:true})};
 if(op==="export")return exportPage(db,d,stamp);
 if(op==="read"||op==="inspect"){
   const row=await stmt(db,`${lifetime(stamp)} SELECT m.*,${provenance} FROM available m WHERE id=?`,d.id).first();
   if(!row)return {error:"memory_missing"};
   const memory=record(row,stamp,true);
   if(op==="read")return {memory};
   const limit=d.limit??20,offset=d.offset??0;
   const edges=await rows(db,`${lifetime(stamp)} SELECT source,target,type,weight,confidence FROM paths
    WHERE source=? OR target=? ORDER BY weight DESC,source,target,type LIMIT ? OFFSET ?`,d.id,d.id,limit+1,offset);
   return {memory,edges:edges.slice(0,limit),nextOffset:edges.length>limit?offset+limit:null,policy:await memoryPolicy(db)};
 }
 const sourceIds=d.sourceIds??(options.sourceIds??[]).filter(key);
 const restricted=options.restricted||sourceIds.length>0&&!!await stmt(db,`SELECT 1 AS restricted FROM experience_stream x
  JOIN json_each(?) j ON j.value=x.id WHERE x.origin='external' AND json_extract(x.compact,'$.provenance') IS NOT 'independent' LIMIT 1`,
  JSON.stringify(sourceIds)).first("restricted")||d.parent&&!!await stmt(db,`SELECT ${provenance} FROM living_memory m WHERE id=?`,d.parent).first("provider_restricted");
 if(op!=="remember")return revise(db,d,stamp,op,restricted);

 const r=initial(restricted?{...d,sensitivity:"restricted"}:d,stamp,"deliberate");
 const guarded=r.parent?`EXISTS(${lifetime(stamp)} SELECT 1 FROM available WHERE id=?)`:"1";
 const [insert]=await db.batch([preparedInsert(db,r,guarded,r.parent?[r.parent]:[]),
  preparedSources(db,r.id,1,sourceIds,"context")]);
 return changed(insert)?{id:r.id,revision:1}:{error:r.parent?"parent_missing":"insert_unconfirmed"};
}

// Invoked by independent privacy authority. The living-memory tool never calls this.
// The caller handles copies outside D1, including canonical dialogue and private trace.
export async function purgeLivingExperience(db,id,now=Date.now()){
 if(!key(id))return {error:"invalid_experience_id"};
 const limit=128;
 const closure=`WITH RECURSIVE affected(id) AS (
  SELECT memory_id FROM living_memory_sources WHERE event_id=?
  UNION SELECT m.id FROM living_memory m JOIN affected a ON m.derived_from=a.id
  UNION SELECT e.source FROM living_memory_edges e JOIN affected a ON e.target=a.id WHERE e.type='derived_from'
  LIMIT ${limit+1})`;
 const boundedClosure=`(SELECT count(*) FROM affected)<=${limit}`;
 const marked="EXISTS(SELECT 1 FROM experience_tombstones WHERE id=?)";
 const [mark,,,notes,event,receipt]=await db.batch([
  stmt(db,`${closure} INSERT OR IGNORE INTO experience_tombstones(id,purged_at)
    SELECT ?,? WHERE ${boundedClosure}`,id,id,now),
  db.prepare("UPDATE experience_meta SET purge_epoch=purge_epoch+changes() WHERE id=1"),
  stmt(db,`${closure} INSERT OR IGNORE INTO living_memory_tombstones(id,revision,forgotten_at,reason)
    SELECT m.id,m.revision+1,?,'privacy' FROM affected a JOIN living_memory m ON m.id=a.id
    WHERE ${marked} AND ${boundedClosure}`,id,now,id),
  stmt(db,`${closure} DELETE FROM living_memory WHERE id IN (SELECT id FROM affected)
    AND ${marked} AND ${boundedClosure} RETURNING id`,id,id),
  stmt(db,`${closure} DELETE FROM experience_stream WHERE id=? AND ${marked} AND ${boundedClosure} RETURNING id`,id,id,id),
  stmt(db,"SELECT purged_at,(SELECT purge_epoch FROM experience_meta WHERE id=1) AS purge_epoch FROM experience_tombstones WHERE id=?",id)
 ]);
 const confirmed=receipt.results[0];
 if(!confirmed)return {error:"privacy_scope_too_large"};
 return {purged:true,newlyMarked:changed(mark),forgotten:notes.results.length,events:event.results.length,
   epoch:confirmed.purge_epoch};
}

export async function memoryMaintenance(db,options={}){
 const stamp=await clock(db,options);
 // Decimal 500 MB is the documented Workers Free database allocation.
 const available=Number(options.capacityBytes);
 const sample=await db.prepare("SELECT * FROM living_memory_policy WHERE id=1").all();
 const previous=sample.results[0],size=sample.meta?.size_after;
 if(!integer(size)||size<=0)return {...policyView(previous),removed:0,measurement:"unavailable"};
 const days=previous.measured_at==null?0:(stamp.now-previous.measured_at)/day;
 const growth=days>=1/24?Math.max(0,size-previous.size_bytes)/days:previous.growth_per_day;
 const expected=previous.growth_per_day*.75+growth*.25;
 const capacity=options.local?(Number.isSafeInteger(available)&&available>=0?size+available:null):options.capacityBytes??500_000_000;
 if(!capacity)return {...policyView(previous),sizeBytes:size,removed:0,measurement:"capacity_unknown"};
 const reserve=options.local?Math.max(expected,Math.max(0,size-previous.size_bytes)):Math.min(capacity*.2,Math.max(capacity*.05,expected*3));
 const pressure=size>=capacity-reserve||!!previous.pressure&&size>capacity-2*reserve;
 let removed=0,currentSize=size;
 if(pressure){
   await maintainExperience(db,stamp.now,true);
   const projection=lifetime(stamp);
   await db.prepare(`${projection} DELETE FROM living_memory_edges WHERE (source,target,type) IN
     (SELECT source,target,type FROM living_memory_edges
      EXCEPT SELECT source,target,type FROM live_edges LIMIT 128)`).run();
   // An association can outlive both endpoints' own strength. Only reclaim
   // unreachable memories, preserving any not-yet-valid future observations.
   const eligible=`(m.valid_from IS NULL OR m.valid_from<=?) AND m.id NOT IN (SELECT id FROM reachable)`;
   const candidates=await rows(db,`${projection}
     SELECT m.id,m.revision FROM living_memory m WHERE ${eligible}
     ORDER BY m.significance,m.seq LIMIT ?`,stamp.now,limitOf(options.maxEvictions??4,12));
   const stop=capacity-2*reserve;
   for(const r of candidates){
     if(currentSize<stop)break;
     const [deleted]=await db.batch([
      stmt(db,`${projection} DELETE FROM living_memory AS m WHERE id=? AND revision=? AND ${eligible}`,r.id,r.revision,stamp.now),
      stmt(db,`UPDATE living_memory_tombstones SET reason='capacity' WHERE id=? AND revision=? AND changes()=1`,
       r.id,r.revision+1)
     ]);
     if(changed(deleted))removed++;
     currentSize=deleted.meta?.size_after??currentSize;
   }
 }
 const updated=await stmt(db,`UPDATE living_memory_policy SET pressure=?,size_bytes=?,headroom_bytes=?,measured_at=?,
  growth_per_day=?,evicted=evicted+? WHERE id=1 RETURNING *`,
 Number(pressure&&currentSize>=capacity-2*reserve),currentSize,Math.max(0,capacity-currentSize),stamp.now,expected,removed).first();
 return {...policyView(updated),removed};
}
