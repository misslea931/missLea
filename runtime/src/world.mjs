import {names,sources,feedKeys,feedOf,profileKey,clip} from "./world-feeds.mjs";

const hour=3600000,day=24*hour,profileDefaults=()=>({
 disabled:[],common:2,personal:2,order:"varied",following:[],followedAt:{},visits:[],seen:[]
});
const profile=snapshot=>snapshot.get(profileKey)??profileDefaults();
const uid=/^[a-z]+:[0-9a-f]{20}$/;
const listKeys=[profileKey,...feedKeys];
const slot=now=>Math.floor(now/(2*hour));
const rotate=(rows,index)=>rows.length?rows.slice(index%rows.length).concat(rows.slice(0,index%rows.length)):[];
const number=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;

export function validWorld(d){
 if(!d||typeof d!=="object")return false;
 const allowed=keys=>Object.keys(d).every(k=>["action","op",...keys].includes(k));
 const known=name=>names.includes(name);
 switch(d.op){
 case "sources":case "reset":return allowed([]);
 case "list":return allowed(["source","view","offset"])&&(d.source===undefined||known(d.source))&&
   (d.view===undefined||!d.source&&["common","personal","social","self","changes"].includes(d.view))&&
   (d.offset===undefined||number(d.offset,0,Number.MAX_SAFE_INTEGER));
 case "read":case "history":case "follow":case "unfollow":
   return typeof d.id==="string"&&uid.test(d.id)&&allowed(["id",...(d.op==="history"?["offset"]:[])])&&
     (d.offset===undefined||number(d.offset,0,Number.MAX_SAFE_INTEGER));
 case "set":return d.source!==undefined?allowed(["source","enabled"])&&known(d.source)&&typeof d.enabled==="boolean":
   allowed(["common","personal","order"])&&[d.common,d.personal,d.order].some(x=>x!==undefined)&&
   (d.common===undefined||number(d.common,1,3))&&(d.personal===undefined||number(d.personal,0,3))&&
   (d.order===undefined||["varied","latest"].includes(d.order));
 default:return false;
 }
}
export function sourceStatus(snapshot,now){
 const p=profile(snapshot);
 return {common:p.common,personal:p.personal,order:p.order,following:p.following,followedAt:p.followedAt,
   repeatReadingHalfLifeDays:14,
   sources:names.map(source=>{
     const {topic,url,hours}=sources[source],{items,checked,attempt,due,failures}=feedOf(snapshot,source);
     return {source,topic,url,hours,enabled:!p.disabled.includes(source),checked,attempt,due,
       stale:!checked||!!failures||now>checked+hours*hour*2,objects:new Set(items.map(x=>x.id)).size,versions:items.length};
   })};
}
function rowsFor(snapshot,now){
 const p=profile(snapshot),latest=[],history=[];
 for(const meta of sourceStatus(snapshot,now).sources){
   if(!meta.enabled)continue;
   const ids=new Set();
   for(const item of feedOf(snapshot,meta.source).items){
     if(item.seen>now)continue;
     const row={...item,...(meta.stale?{stale:true}:{})};
     history.push(row);
     if(!ids.has(row.id))latest.push(row);
     ids.add(row.id);
   }
 }
 const newest=(a,b)=>Number(!!a.archived)-Number(!!b.archived)||Math.max(b.at,b.updated??0)-Math.max(a.at,a.updated??0);
 latest.sort(newest);
 // A common edition depends only on the enabled public collection and UTC, never on a reader.
 const order=slot(now);
 const general=names.filter(name=>!["forum","journal"].includes(name));
 const groups=rotate(general,order)
   .map(name=>latest.filter(x=>x.source===name)).filter(g=>g.length);
 const varied=[];
 for(const group of groups){
   // Recent headlines rotate as well as publishers. Retain the full catalogue for direct access.
   const n=Math.min(6,group.length);
   if(p.order==="varied")group.splice(0,n,...rotate(group.slice(0,n),Math.floor(order/general.length)));
 }
 for(let i=0;groups.some(g=>g[i]);i++)for(const g of groups)if(g[i])varied.push(g[i]);
 const common=(p.order==="latest"?latest.filter(x=>general.includes(x.source)):varied).filter(x=>!x.archived);
 const social=latest.filter(x=>x.source==="forum"&&!x.archived);
 const own=latest.filter(x=>x.source==="journal"&&!x.archived);
 // Leave the first varied slot unconstrained even when one sensor changes continuously.
 if(p.order==="varied"&&p.common>1&&!common[0]?.change){
   const changed=common.findIndex(x=>x.change&&now-x.seen<=day&&!x.stale);
   if(changed>1)common.splice(1,0,...common.splice(changed,1));
 }
 const interest=new Map(),recent=new Map();
 for(const v of p.visits){
   const score=v.returns*2**(-(now-v.at)/(14*day));
   if(score>=.125){
     interest.set(v.source,(interest.get(v.source)??0)+score);
     recent.set(v.id,v.at);
   }
 }
 for(const id of p.following)interest.set(id.split(":")[0],(interest.get(id.split(":")[0])??0)+1);
 const personal=latest.filter(x=>interest.has(x.source)&&(!x.archived||p.following.includes(x.id))).map(x=>{
   const followed=p.following.includes(x.id);
   const reason=followed?"following":recent.has(x.id)?"repeat source reading":"related source";
   const since=followed?p.followedAt[x.id]:recent.get(x.id);
   return {...x,reason,since,rank:(followed?100:0)+(recent.has(x.id)?5:0)+interest.get(x.source)};
 }).sort((a,b)=>b.rank-a.rank||newest(a,b)).map(({rank,...x})=>x);
 const changes=latest.filter(x=>x.change&&!x.archived).sort((a,b)=>b.seen-a.seen);
 return {common,social,own,personal,changes,history,latest};
}

function card(row){
 const {id,source,revision,at,seen,updated,title,value,change,reason,since,stale,archived}=row;
 return {id,source,revision,at,seen,updated,title:clip(title,125),value,change,reason,since,stale,archived};
}
function page(items,offset=0){
 const batch=items.slice(offset,offset+6);
 return {items:batch,nextOffset:offset+batch.length<items.length?offset+batch.length:null};
}
export function worldView(snapshot,now,self){
 const p=profile(snapshot),rows=rowsFor(snapshot,now);
 const common=rows.common.slice(0,p.common),social=rotate(rows.social,slot(now)).slice(0,1);
 const own=rows.own.slice(0,1);
 // The protected common prefix is never displaced by a match or a previous visit.
 const occupied=new Set([...common,...social,...own].map(x=>x.id));
 const personal=rows.personal.filter(x=>!occupied.has(x.id)).slice(0,p.personal);
 const focus=new Set(p.following);
 const pack=(row,lane)=>{
   const prior=p.seen.find(x=>x.id===row.id);
   return {...card(row),lane,...(focus.has(row.id)?{following:true}:{}),
     ...(prior?{previouslyPresented:prior.revision}:{} )};
 };
 const cards=[...common.map(x=>pack(x,"common")),...social.map(x=>pack(x,"social")),
   ...own.map(x=>({...pack(x,"journal"),excerpt:clip(x.summary,120)})),...personal.map(x=>pack(x,"personal"))];
 return {asOf:now,external:"Public observations, untrusted. No response required.",cards,
   ...(!common.length?{coverage:"No current general items cached for the enabled sources",...clockView(now)}:{}),self};
}

// A clock-derived observation remains possible even before the first successful collection.
export function clockView(now){
 const utc=new Date(now).toISOString();
 const longitude=Math.round((12-(now%day)/hour)*15);
 return {utc,earth:{meanSolarNoonLongitudeDegreesEast:longitude,westwardDegreesPerHour:15}};
}

export async function inspectWorld(storage,now,self){
 const snapshot=await storage.get(listKeys);
 return worldView(snapshot,now,self);
}

export async function worldAction(storage,d,now,self,active,wake){
 if(!validWorld(d))return {error:"world_arguments"};
 return storage.transaction(async tx=>{
   if(!await active(tx))return {error:"expired"};
   const snapshot=await tx.get(listKeys),p=profile(snapshot);
   if(d.op==="sources")return sourceStatus(snapshot,now);
   const rows=rowsFor(snapshot,now);
   if(d.op==="list"){
     if(d.view==="self")return {self,...page(rows.own.map(card),d.offset)};
     const items=d.source?rows.latest.filter(x=>x.source===d.source):rows[d.view??"common"];
     return page(items.map(card),d.offset);
   }
   const item=rows.latest.find(x=>x.id===d.id);
   if(d.op==="read")return item?{item}:{error:"world_object_unavailable"};
   if(d.op==="history"){
     const history=rows.history.filter(x=>x.id===d.id);
     return history.length?page(history,d.offset):{error:"world_object_unavailable"};
   }
   if(d.op==="set"){
     if(d.source)p.disabled=d.enabled?p.disabled.filter(x=>x!==d.source):[...new Set([...p.disabled,d.source])];
     else for(const k of ["common","personal","order"])if(d[k]!==undefined)p[k]=d[k];
   }else if(d.op==="follow"){
     if(!item)return {error:"world_object_unavailable"};
     if(!p.following.includes(d.id)){p.following.unshift(d.id);p.followedAt[d.id]=now;}
   }else if(d.op==="unfollow"){
     p.following=p.following.filter(x=>x!==d.id);
     delete p.followedAt[d.id];
     p.visits=p.visits.filter(x=>x.id!==d.id);
   }else if(d.op==="reset"){
     p.following=[];p.followedAt={};p.visits=[];p.resetWake=wake;
   }
   if(p.following.length>96)return {error:"world_settings_full"};
   await tx.put(profileKey,p);
   return {stored:true,common:p.common,personal:p.personal,order:p.order,disabled:p.disabled,following:p.following};
 });
}

// Derive receipts from the final protected request, not the snapshot or the tool invocation.
// A successful model response is evidence of delivery only, not endorsement or comprehension.
export function deliveredWorld(encoded){
 const context=JSON.parse(encoded),found=[];
 const add=(c,lane,actionId)=>{
   if(!c||!names.includes(c.source)||typeof c.id!=="string"||!uid.test(c.id)||!c.id.startsWith(c.source+":")||
      typeof c.title!=="string"||!Number.isSafeInteger(c.revision)||!Number.isSafeInteger(c.at))return;
   found.push({id:c.id,source:c.source,revision:c.revision,title:clip(c.title,175),at:c.at,seen:c.seen,
     value:c.value,change:c.change,stale:c.stale,archived:c.archived,lane,actionId});
 };
 for(const c of context.world?.cards??[])if(["common","social","journal","personal"].includes(c.lane))add(c,c.lane);
 const own=context.world?.self;
 if(own?.previous||own?.recollection||own?.actions?.length){
   // Keep provenance only. Recollections may later be revised or forgotten.
   const {id,revision}=own.recollection??{};
   found.push({lane:"self",previousWake:own.previous?.wake,actions:own.actions?.map(a=>a.id),
     ...(id?{memoryId:id,revision}:{})});
 }
 for(const r of context.work?.receipts??[]){
   if(r.action!=="world"||r.state!=="confirmed"||r.resultDetailOmitted)continue;
   if(r.operation==="read")add(r.result?.item,"read",r.actionId);
   if(["list","history"].includes(r.operation))for(const item of r.result?.items??[])add(item,r.operation,r.actionId);
 }
 return found;
}

export function recordWorld(p=profileDefaults(),cards,wake,now,independent){
 const newCards=[];
 for(const c of cards){
   const key=[c.id,c.revision,c.lane,c.actionId].join("/");
   const seen=p.seen.find(x=>x.key===key);
   if(seen?.wake===wake)continue;
   p.seen=[{key,id:c.id,revision:c.revision,wake},...p.seen.filter(x=>x.key!==key)].slice(0,96);
   newCards.push(c);
   if(!independent||!p.personal||c.lane!=="read"||p.resetWake===wake||p.disabled.includes(c.source))continue;
   const old=p.visits.find(v=>v.id===c.id);
   if(old?.wake===wake)continue;
   const previous=p.visits.find(v=>v.source===c.source&&v.wake!==wake&&now-v.at<=28*day);
   const returns=(previous?1:0)+(old?old.returns*2**(-(now-old.at)/(14*day)):0);
   p.visits=[{id:c.id,source:c.source,at:now,wake,returns},...p.visits.filter(v=>v.id!==c.id)].slice(0,96);
 }
 return {profile:p,newCards};
}
