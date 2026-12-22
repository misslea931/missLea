const day=86400000;
const kinds=["experience","fact","skill","belief","goal","value","interpretation"];
const scopes={minimal:{cap:4,preview:420},ordinary:{cap:8,preview:640},deep:{cap:20,preview:1000}};
const edgeTypes=["related","supports","contradicts","derived_from"];
const dimensions=["strength","confidence","significance","accessibility","stability"];
const revisionFields="text kind strength confidence significance accessibility stability halfDays halfEvents sensitivity observedAt validFrom validUntil sourceIds";
const operations={
 search:"query scope limit before",read:"id",inspect:"id offset limit",remember:revisionFields+" parent",
 revise:"id revision "+revisionFields,redact:"id revision text",pin:"id revision",unpin:"id revision",
 link:"id revision target type weight confidence",unlink:"id revision target type",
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
 if(["read","inspect","revise","redact","pin","unpin","link","unlink"].includes(op)&&!key(d.id))return false;
 if(["revise","redact","pin","unpin","link","unlink"].includes(op)&&!(integer(d.revision)&&d.revision>0))return false;
 if(["remember","redact"].includes(op)&&!nonempty(d.text))return false;
 if(op==="revise"&&!revisionFields.split(" ").some(k=>own(d,k)))return false;
 if(own(d,"text")&&!(nonempty(d.text)))return false;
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
 return !["link","unlink"].includes(op)||key(d.target)&&d.target!==d.id&&edgeTypes.includes(d.type);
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
 return row.strength*2**-(elapsed/a.halfDays+events/a.halfEvents);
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
const columns="m.seq,m.id,m.revision,m.kind,m.origin,m.strength,m.confidence,m.significance,m.accessibility,m.stability,"+
 "m.strength_at,m.experience_anchor,m.half_days,m.half_events,m.created_at,m.updated_at,m.observed_at,m.valid_from,m.valid_until,"+
 "m.sensitivity,m.pinned,m.derived_from";
const provenance=`COALESCE((SELECT json_group_array(json_object('id',event_id,'revision',revision,'role',role))
 FROM (SELECT event_id,revision,role FROM living_memory_sources WHERE memory_id=m.id
 ORDER BY revision DESC,event_id)),'[]') AS sources,
 (m.sensitivity='restricted' OR EXISTS(SELECT 1 FROM living_memory_sources s JOIN experience_stream x ON x.id=s.event_id
  WHERE s.memory_id=m.id AND x.origin='external' AND json_extract(x.compact,'$.provenance') IS NOT 'independent')) AS provider_restricted`;
const states=`m.sensitivity='private' AND (m.valid_from IS NULL OR m.valid_from<=?) AND (m.valid_until IS NULL OR m.valid_until>=?)`;
function record(row,stamp,full=false){
 const {id,revision,kind,content,origin,sensitivity,confidence,significance,accessibility,stability,pinned}=row;
 const view={id,revision,kind,text:content,origin,confidence,significance,accessibility,
   strength:memoryStrength(row,stamp),observedAt:row.observed_at??(Date.parse(row.created_at)||null),
   validFrom:row.valid_from,validUntil:row.valid_until,sources:JSON.parse(row.sources??"[]")};
 if(row.partial)view.partial=true;
 if(row.provider_restricted)view.providerRestricted=true;
 if(full)Object.assign(view,{stability,pinned:!!pinned,sensitivity,createdAt:row.created_at,updatedAt:row.updated_at,
   strengthAnchor:{...anchor(row),value:row.strength},parent:row.derived_from,sequence:row.seq});
 return view;
}

// Quote every term before passing it to FTS5.
function terms(query){
 const words=query.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
 return [...new Set(words)].map(w=>'"'+w+'"').join(" OR ");
}
export async function searchMemory(db,options={}){
 const explicitScope=own(scopes,options.scope);
 const control=options.experience!=null&&explicitScope?null:await db.prepare(`SELECT material_count,scope
  FROM experience_meta CROSS JOIN living_memory_policy WHERE experience_meta.id=1 AND living_memory_policy.id=1`).first();
 const stamp={experience:options.experience??control.material_count,now:options.now??Date.now()};
 const scope=explicitScope?options.scope:control.scope;
 const {cap,preview}=scopes[scope];
 const content=options.wholeRecords?"m.content AS content,0 AS partial":"substr(m.content,1,?) AS content,length(m.content)>? AS partial";
 const previewArgs=options.wholeRecords?[]:[preview,preview];
 const limit=options.limit??cap;
 const match=[...new Set([options.query,options.continuityQuery].filter(value=>typeof value==="string")
   .flatMap(value=>terms(value).split(" OR ")).filter(Boolean))].join(" OR ");
 const excluded=JSON.stringify((options.excludeSourceIds??[]));
 const q=`WITH lexical AS (
   ${match?`SELECT seq,1+min(1,-score) AS relevance FROM (
    SELECT m.seq,rank AS score FROM living_memory_fts f JOIN living_memory m ON m.seq=f.rowid
    WHERE living_memory_fts MATCH ? AND ${states}
    ORDER BY rank LIMIT ?)`:"SELECT seq,0 AS relevance FROM living_memory WHERE 0"}
 ), salient AS (
   SELECT m.seq FROM living_memory m INDEXED BY living_memory_access_idx
   WHERE ${states} ORDER BY accessibility DESC,significance DESC,seq DESC LIMIT ?
 ), recent AS (
   SELECT m.seq FROM living_memory m WHERE ${states} ORDER BY seq DESC LIMIT ?
 ), candidates AS (
   SELECT seq,max(relevance) AS relevance FROM (
    SELECT * FROM lexical UNION ALL SELECT seq,0 FROM salient UNION ALL SELECT seq,0 FROM recent
   ) GROUP BY seq
 )
 SELECT ${columns},${content},${provenance},c.relevance
 FROM candidates c JOIN living_memory m USING(seq)
 WHERE NOT EXISTS (SELECT 1 FROM living_memory_sources s JOIN json_each(?) j ON j.value=s.event_id
   WHERE s.memory_id=m.id)`;
 const params=match?[match,stamp.now,stamp.now,limit*2]:[];
 params.push(stamp.now,stamp.now,limit,stamp.now,stamp.now,Math.min(4,limit),...previewArgs,excluded);
 const available=await rows(db,q,...params);
 const score=r=>r.relevance*3+r.accessibility+r.significance*.7+memoryStrength(r,stamp)*.35;
 available.sort((a,b)=>score(b)-score(a)||b.seq-a.seq);
 const associationSlots=scope!=="minimal"&&options.associations?Math.min(scope==="deep"?6:3,Math.floor(limit/3)):0;
 const direct=available.slice(0,limit-associationSlots).map(r=>record(r,stamp));
 if(!associationSlots||!direct.length)return direct;

 const edges=await rows(db,`SELECT ${columns},${content},${provenance},e.type,e.source
 FROM living_memory_edges e JOIN json_each(?) j ON j.value=e.source JOIN living_memory m ON m.id=e.target
 WHERE ${states} AND NOT EXISTS (SELECT 1 FROM living_memory_sources s JOIN json_each(?) x ON x.value=s.event_id
 WHERE s.memory_id=m.id)
 ORDER BY e.weight DESC,e.confidence DESC,m.seq DESC LIMIT ?`,
 ...previewArgs,JSON.stringify(direct.slice(0,3).map(r=>r.id)),stamp.now,stamp.now,excluded,associationSlots*2);
 const seen=new Set(direct.map(r=>r.id));
 for(const row of edges){
   if(seen.has(row.id))continue;
   seen.add(row.id);
   direct.push({...record(row,stamp),association:{source:row.source,type:row.type}});
   if(direct.length===limit)break;
 }
 for(const row of available){
   if(direct.length===limit)break;
   if(!seen.has(row.id))direct.push(record(row,stamp));
 }
 return direct;
}

const evictionDate=(now,halfDays)=>Math.trunc(now+Math.min(30,halfDays/4)*day);
const preparedInsert=(db,r,guard="1",args=[])=>stmt(db,`INSERT INTO living_memory
 (id,kind,content,strength,confidence,significance,accessibility,stability,derived_from,created_at,updated_at,origin,
 sensitivity,observed_at,valid_from,valid_until,strength_at,experience_anchor,half_days,half_events,pinned,evict_after)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (${guard})
 AND NOT EXISTS(SELECT 1 FROM living_memory WHERE id=?)
 AND NOT EXISTS(SELECT 1 FROM living_memory_tombstones WHERE id=?)`,
 r.id,r.kind,r.content,r.strength,r.confidence,r.significance,r.accessibility,r.stability,r.parent,
 r.iso,r.iso,r.origin,r.sensitivity,r.observedAt,r.validFrom,r.validUntil,r.now,r.experience,r.halfDays,r.halfEvents,
 r.pinned,evictionDate(r.now,r.halfDays),...args,r.id,r.id);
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
   pinned:0};
}

export function dreamMemoryStatements(db,{id,content,sourceIds,experience,now,observedAt,guard,purgeEpoch}){
 if(!key(id)||!nonempty(content)||!Array.isArray(sourceIds)||!sourceIds.length||
   !sourceIds.every(key)||!integer(purgeEpoch)||purgeEpoch<0)throw Error("invalid dream memory basis");
 const uniqueSources=[...new Set(sourceIds)];
 const r=initial({id,text:content,observedAt,confidence:.85,significance:.45,accessibility:.4,strength:.6,stability:.4},{experience,now},"dream");
 const fence=`(${guard.sql}) AND (SELECT purge_epoch FROM experience_meta WHERE id=1)=?
 AND (SELECT count(*) FROM experience_stream e JOIN json_each(?) j ON j.value=e.id
 WHERE e.eligible=1 AND e.expires_at>?)=?`;
 return [preparedInsert(db,r,fence,[...guard.args,purgeEpoch,JSON.stringify(uniqueSources),now,uniqueSources.length]),
   preparedSources(db,id,1,uniqueSources,"evidence")];
}

const changed=r=>r.success!==false&&r.meta?.changes>0;
const editable={text:"content",kind:"kind",confidence:"confidence",significance:"significance",
 accessibility:"accessibility",stability:"stability",sensitivity:"sensitivity",observedAt:"observed_at",
 validFrom:"valid_from",validUntil:"valid_until"};
async function revise(db,d,stamp,op,restricted){
 const row=await stmt(db,"SELECT * FROM living_memory WHERE id=? AND revision=?",d.id,d.revision).first();
 if(!row)return {error:"conflict"};
 const fields={},extra=[];
 // Legacy rows derive their anchor from updated_at until their first managed revision.
 if(row.strength_at===null)fields.strength_at=anchor(row).at;
 for(const [field,column] of Object.entries(editable))if(own(d,field)&&op!=="link"&&op!=="unlink")fields[column]=d[field];
 const validFrom=own(d,"validFrom")?d.validFrom:row.valid_from;
 const validUntil=own(d,"validUntil")?d.validUntil:row.valid_until;
 if(validFrom!=null&&validUntil!=null&&validFrom>validUntil)return {error:"validity_interval"};
 if(["strength","stability","halfDays","halfEvents"].some(k=>own(d,k))){
   const halves=own(d,"stability")?halfLives(d.stability):anchor(row);
   fields.strength=d.strength??memoryStrength(row,stamp);
   fields.strength_at=stamp.now;
   fields.experience_anchor=stamp.experience;
   fields.half_days=d.halfDays??halves.halfDays;
   fields.half_events=d.halfEvents??halves.halfEvents;
   fields.evict_after=evictionDate(stamp.now,fields.half_days);
 }
 if(op==="pin"||op==="unpin"){
   fields.pinned=Number(op==="pin");
   // Explicit unpin moves a protected legacy self-model into the normal capacity pool.
   if(row.origin==="legacy")fields.origin="deliberate";
 }
 if(op==="revise"||op==="redact"){
   fields.origin="deliberate";
   if(restricted)fields.sensitivity="restricted";
 }
 const link=op==="link"||op==="unlink";
 if(link&&!(await stmt(db,"SELECT id FROM living_memory WHERE id=?",d.target).first()))return {error:"target_missing"};
 const setters=Object.keys(fields).map(k=>k+"=?").join(",");
 const change=stmt(db,`UPDATE living_memory SET revision=revision+1,updated_at=?${setters?","+setters:""}
 WHERE id=? AND revision=?${link?" AND EXISTS (SELECT 1 FROM living_memory WHERE id=?)":""}`,
 new Date(stamp.now).toISOString(),...Object.values(fields),d.id,d.revision,...(link?[d.target]:[]));
 if(op==="link"){
   extra.push(stmt(db,`INSERT INTO living_memory_edges(source,target,type,weight,confidence)
    SELECT ?,?,?,?,? WHERE changes()=1 ON CONFLICT(source,target,type)
    DO UPDATE SET weight=excluded.weight,confidence=excluded.confidence`,
   d.id,d.target,d.type,d.weight??.5,d.confidence??.5));
 }else if(op==="unlink"){
   extra.push(stmt(db,"DELETE FROM living_memory_edges WHERE changes()=1 AND source=? AND target=? AND type=?",
    d.id,d.target,d.type));
 }else if(d.sourceIds?.length){
   extra.push(preparedSources(db,d.id,d.revision+1,d.sourceIds,"context"));
 }
 const [r]=await db.batch([change,...extra]);
 return changed(r)?{id:d.id,revision:d.revision+1}:{error:"conflict"};
}

async function exportPage(db,d,stamp){
 const limit=limitOf(d.limit,16);
 const [notes,tombstones,events,epoch]=await db.batch([
  stmt(db,`SELECT ${columns},m.content,${provenance},(SELECT json_group_array(
    json_object('target',target,'type',type,'weight',weight,'confidence',confidence))
    FROM living_memory_edges WHERE source=m.id) AS edges
    FROM living_memory m WHERE m.seq<? ORDER BY m.seq DESC LIMIT ?`,d.before??Number.MAX_SAFE_INTEGER,limit),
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
   const found=await rows(db,`SELECT ${columns},m.content,${provenance} FROM living_memory m
     WHERE ${states} AND m.seq<? ${match?"AND m.seq IN (SELECT rowid FROM living_memory_fts WHERE living_memory_fts MATCH ?)":""}
     ORDER BY m.seq DESC LIMIT ?`,stamp.now,stamp.now,d.before,...(match?[match]:[]),limit+1);
   return {matches:found.slice(0,limit).map(r=>record(r,stamp,true)),before:found.length>limit?found[limit-1].seq:null};
 }
 if(op==="search"){
   const matches=await searchMemory(db,{...options,...d,associations:true});
   const last=await db.prepare("SELECT coalesce(max(seq),0)+1 AS first FROM living_memory").first("first");
   return {matches,scanBefore:last};
 }
 const stamp=await clock(db,options);
 if(op==="export")return exportPage(db,d,stamp);
 if(op==="read"||op==="inspect"){
   const row=await stmt(db,`SELECT ${columns},m.content,${provenance} FROM living_memory m WHERE id=?`,d.id).first();
   if(!row)return {error:"memory_missing"};
   const memory=record(row,stamp,true);
   if(op==="read")return {memory};
   const limit=d.limit??20,offset=d.offset??0;
   const edges=await rows(db,`SELECT source,target,type,weight,confidence FROM living_memory_edges
    WHERE source=? OR target=? ORDER BY weight DESC,source,target,type LIMIT ? OFFSET ?`,d.id,d.id,limit+1,offset);
   return {memory,edges:edges.slice(0,limit),nextOffset:edges.length>limit?offset+limit:null,policy:await memoryPolicy(db)};
 }
 const sourceIds=d.sourceIds??(options.sourceIds??[]).filter(key);
 const restricted=options.restricted||sourceIds.length>0&&!!await stmt(db,`SELECT 1 AS restricted FROM experience_stream x
  JOIN json_each(?) j ON j.value=x.id WHERE x.origin='external' AND json_extract(x.compact,'$.provenance') IS NOT 'independent' LIMIT 1`,
  JSON.stringify(sourceIds)).first("restricted")||d.parent&&!!await stmt(db,`SELECT ${provenance} FROM living_memory m WHERE id=?`,d.parent).first("provider_restricted");
 if(op!=="remember")return revise(db,d,stamp,op,restricted);

 const r=initial(restricted?{...d,sensitivity:"restricted"}:d,stamp,"deliberate");
 const guarded=r.parent?"EXISTS(SELECT 1 FROM living_memory WHERE id=?)":"1";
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
   const eligible=`m.pinned=0 AND m.evict_after<=?
    AND NOT (m.origin='legacy' AND m.kind IN ('belief','goal','value'))
    AND NOT EXISTS(SELECT 1 FROM living_memory child WHERE child.derived_from=m.id)`;
   const candidates=await rows(db,`SELECT m.id,m.revision,m.strength,m.strength_at,m.updated_at,m.experience_anchor,
    m.half_days,m.half_events,m.stability,m.significance FROM living_memory m INDEXED BY living_memory_eviction
    WHERE ${eligible} ORDER BY m.evict_after,m.seq LIMIT 96`,stamp.now);
   const priority=r=>memoryStrength(r,stamp)*.6+r.significance*.4;
   candidates.sort((a,b)=>priority(a)-priority(b));
   const stop=capacity-2*reserve;
   for(const r of candidates.slice(0,limitOf(options.maxEvictions??4,12))){
     if(currentSize<=stop)break;
     const [deleted]=await db.batch([
      stmt(db,`DELETE FROM living_memory AS m WHERE id=? AND revision=? AND ${eligible}`,r.id,r.revision,stamp.now),
      stmt(db,`UPDATE living_memory_tombstones SET reason='capacity' WHERE id=? AND revision=? AND changes()=1`,
       r.id,r.revision+1)
     ]);
     if(changed(deleted))removed++;
     currentSize=deleted.meta?.size_after??currentSize;
   }
 }
 const updated=await stmt(db,`UPDATE living_memory_policy SET pressure=?,size_bytes=?,headroom_bytes=?,measured_at=?,
  growth_per_day=?,evicted=evicted+? WHERE id=1 RETURNING *`,
 Number(pressure&&currentSize>capacity-2*reserve),currentSize,Math.max(0,capacity-currentSize),stamp.now,expected,removed).first();
 return {...policyView(updated),removed};
}
