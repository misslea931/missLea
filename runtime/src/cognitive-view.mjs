// A compact view over trusted, scope-admitted host observations. Keep the
// authoritative stores and their execution checks outside this module.
export const cognitiveFacets=Object.freeze(["self","past","present","world","access"]);
const authority={
 self:new Set(["host","self"]),
 past:new Set(["receipt","self"]),
 present:new Set(["host","owner"]),
 world:new Set(["sensor"]),
 access:new Set(["grant"])
};
const sources=new Set(["host","self","receipt","owner","sensor","grant","peer","cache"]);
const columns=Object.freeze(["id","facet","key","value","source","at","seen","until","status"]);
const encoder=new TextEncoder();
const jsonBytes=value=>encoder.encode(JSON.stringify(value)).byteLength;
const identifier=value=>typeof value==="string"&&/^[a-zA-Z0-9._:-]{1,120}$/.test(value);
const timestamp=value=>Number.isSafeInteger(value)&&value>=0;
const fieldKey=row=>row.facet+"/"+row.key;
const competent=row=>authority[row.facet]?.has(row.source)===true;
const compare=(a,b)=>a<b?-1:a>b?1:0;
const recent=(a,b)=>b.seen-a.seen||b.at-a.at||compare(a.id,b.id);
const maximumRows=1024;
const maximumDepth=64;
function isRecord(row){
 return row!==null&&typeof row==="object"&&!Array.isArray(row);
}
function validateHeader(snapshot,scope,asOf){
 return isRecord(snapshot)&&typeof scope==="string"&&scope.length>0&&scope===snapshot.scope&&
   timestamp(asOf)&&snapshot.asOf===asOf&&timestamp(snapshot.revision)&&snapshot.readRevision===snapshot.revision&&
   Array.isArray(snapshot.rows)&&snapshot.rows.length<=maximumRows&&
   isRecord(snapshot.heads)&&Object.keys(snapshot.heads).length<=maximumRows&&
   Array.isArray(snapshot.erased??[])&&(snapshot.erased??[]).length<=maximumRows&&
   (snapshot.erased??[]).every(identifier);
}
function validateRow(row,asOf,scope,erased){
 return isRecord(row)&&identifier(row.id)&&identifier(row.key)&&!erased.has(row.id)&&
   row.scope===scope&&cognitiveFacets.includes(row.facet)&&sources.has(row.source)&&
   timestamp(row.at)&&row.at<=asOf&&timestamp(row.seen)&&row.seen<=asOf&&!row.deleted&&
   (row.until===undefined||timestamp(row.until))&&
   (row.forget===undefined||timestamp(row.forget)&&row.forget>asOf)&&
   Array.isArray(row.basedOn??[])&&(row.basedOn??[]).length<=maximumDepth&&(row.basedOn??[]).every(identifier)&&
   typeof row.value==="string"&&encoder.encode(row.value).byteLength<=512;
}
function groupRecords(rows){
 const groups=new Map();
 for(const row of rows){
   const key=fieldKey(row);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
 }
 return groups;
}
function headIds(rows){
 const eligible=rows.filter(competent);
 if(!eligible.length)return [];
 const latest=Math.max(...eligible.map(row=>row.at));
 return eligible.filter(row=>row.at===latest).map(row=>row.id).sort(compare);
}
function validHeads(rows,heads){
 return Array.isArray(heads)&&heads.length<=maximumRows&&heads.every(identifier)&&
   new Set(heads).size===heads.length&&JSON.stringify([...heads].sort(compare))===JSON.stringify(headIds(rows));
}

// Admission uses both source rows and a separate witness of the authoritative
// head(s). Missing/erased heads invalidate their entire field and dependent
// rows. Foreign-scope and invalidated records do not enter counts or reports.
// The host must authenticate sources and the witness before supplying them.
function admit(snapshot,scope,asOf){
 if(!validateHeader(snapshot,scope,asOf))return undefined;
 const byId=new Map(),erased=new Set(snapshot.erased??[]);
 for(const row of snapshot.rows){
   if(!isRecord(row)||!identifier(row.id)||byId.has(row.id))return undefined;
   byId.set(row.id,row);
 }
 const candidate=new Map([...byId].filter(([,row])=>validateRow(row,asOf,scope,erased)));
 const waiting=new Map(),children=new Map(),depths=new Map(),queue=[];
 for(const [id,row] of candidate){
   const parents=new Set(row.basedOn??[]);
   waiting.set(id,parents.size);
   if(!parents.size)queue.push(id);
   for(const parent of parents){
     if(!children.has(parent))children.set(parent,[]);
     children.get(parent).push(id);
   }
 }
 // Topological admission fails closed on cycles, missing parents and overly
 // deep dependency chains without depending on the input's record order.
 let accepted=[];
 for(let index=0;index<queue.length;index++){
   const id=queue[index],row=candidate.get(id);
   const depth=1+Math.max(0,...(row.basedOn??[]).map(parent=>depths.get(parent)));
   if(depth>maximumDepth)continue;
   depths.set(id,depth);
   accepted.push(row);
   for(const child of children.get(id)??[]){
     const count=waiting.get(child)-1;
     waiting.set(child,count);
     if(!count)queue.push(child);
   }
 }
 // Repeat to a fixed point when invalidation crosses fields through lineage.
 for(;;){
   const group=groupRecords(accepted),blocked=new Set();
   for(const [key,rows] of group){
     const heads=Object.hasOwn(snapshot.heads,key)?snapshot.heads[key]:undefined;
     if(!validHeads(rows,heads))for(const row of rows)blocked.add(row.id);
   }
   if(!blocked.size)return accepted.sort(recent);
   const dependents=new Map();
   for(const row of accepted)for(const parent of row.basedOn??[]){
     if(!dependents.has(parent))dependents.set(parent,[]);
     dependents.get(parent).push(row.id);
   }
   // Revocation propagates transitively before any remaining record is read.
   for(const id of blocked)for(const dependent of dependents.get(id)??[])blocked.add(dependent);
   accepted=accepted.filter(row=>!blocked.has(row.id));
 }
}

// Construct the ticket only from a freshly read coherent set of current
// fields. Do not reconstruct a current-head witness from retained history.
// Equal-time heads are preserved even when their values happen to agree.
export function currentCognitiveSnapshot(rows,{asOf,scope,revision}={}){
 if(!Array.isArray(rows)||rows.length>maximumRows)return undefined;
 const snapshot={asOf,scope,revision,readRevision:revision,erased:[],heads:{},rows};
 if(!validateHeader(snapshot,scope,asOf)||rows.some(row=>!validateRow(row,asOf,scope,new Set())))return undefined;
 if(new Set(rows.map(row=>row.id)).size!==rows.length)return undefined;
 for(const [key,group] of groupRecords(rows)){
   if(new Set(group.filter(competent).map(row=>row.at)).size>1)return undefined;
   snapshot.heads[key]=headIds(group);
 }
 return snapshot;
}

function classify(rows,asOf){
 const groups=groupRecords(rows),byField=new Map();
 for(const [key,members] of groups){
   const versions=new Map(),reports=[];
   for(const row of members){
     if(!competent(row)){reports.push({...row,status:"report"});continue;}
     if(!versions.has(row.at))versions.set(row.at,[]);
     versions.get(row.at).push(row);
   }
   const ordered=[...versions].sort(([a],[b])=>b-a);
   const layers=ordered.map(([,records],index)=>{
     const conflict=new Set(records.map(row=>row.value)).size>1;
     return records.sort(recent).map(row=>({...row,status:index>0?(conflict?"historical_conflict":"historical"):
       conflict?"unresolved":row.until!==undefined&&row.until<=asOf?"expired":"latest"}));
   });
   byField.set(key,{facet:members[0].facet,layers,reports:reports.sort(recent)});
 }
 return byField;
}
function interleaveFields(fields){
 // A late report or superseded arrival does not promote a field ahead of
 // another field's current observation.
 const latest=field=>field.layers[0]?.[0]??field.reports[0];
 const compareFields=([,a],[,b])=>Number(!a.layers.length)-Number(!b.layers.length)||recent(latest(a),latest(b));
 const byFacet=cognitiveFacets.map(facet=>[...fields].filter(([,value])=>value.facet===facet).sort(compareFields));
 const length=Math.max(0,...byFacet.map(rows=>rows.length));
 const ordered=[];
 for(let index=0;index<length;index++)for(const bucket of byFacet)if(bucket[index])ordered.push(bucket[index]);
 return ordered;
}
const encodeRow=row=>columns.map(name=>row[name]??null);
function packet(rows,asOf,budget,measure,tick){
 const p={asOf,...(tick!==undefined?{tick}:{}),columns:[...columns],omitted:rows.length,records:[]};
 if(!Number.isSafeInteger(budget)||budget<0||typeof measure!=="function"||measure(p)>budget)return undefined;
 const fields=interleaveFields(classify(rows,tick??asOf));
 const closed=new Set();
 function offer(key,group,closeOnMiss){
   p.records.push(...group.map(encodeRow));
   p.omitted-=group.length;
   if(measure(p)<=budget)return;
   p.records.splice(-group.length);
   p.omitted+=group.length;
   if(closeOnMiss)closed.add(key);
 }
 const depth=Math.max(0,...fields.map(([,value])=>value.layers.length));
 // Allocate one whole effective version per field before offering deeper
 // versions of any field. Never leave an older version without its newer one,
 // or only one side of an equal-time disagreement.
 for(let index=0;index<depth;index++)for(const [key,value] of fields){
   if(!closed.has(key)&&value.layers[index])offer(key,value.layers[index],true);
 }
 for(const [key,value] of fields)if(!closed.has(key))for(const report of value.reports)offer(key,[report],false);
 return p;
}

export function projectCognitiveView(snapshot,{budget=3900,measure=jsonBytes,scope=snapshot?.scope,asOf=snapshot?.asOf}={}){
 const rows=admit(snapshot,scope,asOf);
 return rows===undefined?undefined:packet(rows,asOf,budget,measure);
}

// A caller may ask for an as-known-at slice of one field. Current scope,
// retention and the independent head witness still apply; only after those
// checks can the historical clock filter be evaluated.
export function resolveCognitiveField(snapshot,{facet,key,tick,scope=snapshot?.scope,budget=3900,measure=jsonBytes}={}){
 const asOf=snapshot?.asOf;
 if(!cognitiveFacets.includes(facet)||!identifier(key)||!timestamp(tick)||tick>asOf)return undefined;
 const rows=admit(snapshot,scope,asOf);
 if(rows===undefined)return undefined;
 const known=new Map(rows.filter(row=>row.at<=tick&&row.seen<=tick).map(row=>[row.id,row]));
 // Admission at the observation cutoff includes lineage known by that cutoff.
 // Current retention was already checked; it cannot be bypassed by going back.
 for(;;){
   const unavailable=[...known.values()].filter(row=>(row.basedOn??[]).some(id=>!known.has(id)));
   if(!unavailable.length)break;
   for(const row of unavailable)known.delete(row.id);
 }
 return packet([...known.values()].filter(row=>row.facet===facet&&row.key===key).sort(recent),asOf,budget,measure,tick);
}
