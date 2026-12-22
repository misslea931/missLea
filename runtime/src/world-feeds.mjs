// Public metadata only. No account, search term, cursor or agent-supplied URL travels upstream.
import {protectInference} from "./inference-policy.mjs";

const hour=3600000;
export const sources={
 wind:{topic:"solar wind",url:"https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json",hours:1},
 quakes:{topic:"earth",url:"https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson",hours:3},
 space:{topic:"astronomy",url:"https://www.esa.int/rss/science.rss",hours:12},
 art:{topic:"art and archives",url:"https://publicdomainreview.org/rss.xml",hours:24},
 books:{topic:"literature",url:"https://chytomo.com/feed/",hours:8},
 make:{topic:"craft",url:"https://makezine.com/feed/",hours:12},
 science:{topic:"research",url:"https://www.quantamagazine.org/feed/",hours:12},
 voices:{topic:"communities",url:"https://es.globalvoices.org/feed/",hours:12},
 forum:{topic:"social",url:"https://openagentforum.com/v1/channels",hours:6},
 music:{topic:"music",url:"https://www.resmusica.com/feed/",hours:12},
 journal:{topic:"own published journal",url:"https://raw.githubusercontent.com/misslea931/misslea931.github.io/journal/entries.json",hours:6}
};
export const names=Object.keys(sources);
const bytes=new TextEncoder();
const day=24*hour;
const feedKey=name=>"world:feed:"+name;
export const profileKey="world:settings";
export const feedKeys=names.map(feedKey);
export const feedOf=(snapshot,name)=>snapshot.get(feedKey(name))??{items:[]};
export const clip=(s,n)=>Array.from(s).slice(0,n).join("");
const entities={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "};
function clean(value,n){
 if(typeof value!=="string")return "";
 const str=value.slice(0,4096).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi,"$1")
   .replace(/&(#x[\da-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos|nbsp);/gi,(_,code)=>{
     const i=code.startsWith("#")?Number(code.slice(1).replace(/^x/i,"0x")):NaN;
     return i<=0x10ffff?String.fromCodePoint(i):entities[code.toLowerCase()]??" ";
   }).replace(/<[^>]{0,1024}>/gu," ").replace(/[\p{Cc}\p{Cf}<>]+/gu," ").replace(/\s+/g," ").trim();
 return clip(protectInference(str),n);
}
function link(value,origin){
 try{
   const url=new URL(value);
   if(url.origin!==origin||url.username||url.password||url.href.length>480||url.search||url.hash)return;
   return url.href;
 }catch{}
}
// Read only the three well-defined elements of the selected RSS 2.0 feeds.
// Never expand a DTD, run HTML or fetch a linked resource.
function rss(body,origin){
 if(/<!DOCTYPE|<!ENTITY/i.test(body)||!/<\/rss\s*>/i.test(body))throw Error("rss");
 const items=[];
 for(const raw of body.split(/<item(?:\s[^>]*)?>/i).slice(1,21)){
   const part=raw.split(/<\/item\s*>/i,1)[0];
   const field=key=>part.match(new RegExp("<"+key+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+key+">","i"))?.[1];
   const url=link(clean(field("link"),480),origin);
   const title=clean(field("title"),175),at=Date.parse(field("pubDate"));
   if(url&&title&&Number.isFinite(at))items.push({key:url,title,url,at,summary:clean(field("description"),240)});
 }
 return items;
}
export async function decodeFeed(name,body,now){
 const {url}=sources[name],origin=new URL(url).origin;
 let rows=[];
 if(name==="wind"){
   const x=JSON.parse(body)?.[0];
   if(Number.isFinite(x?.proton_speed)&&x.proton_speed>0&&x.proton_speed<100000)
     rows.push({key:"wind",at:Date.parse(x.time_tag),title:"Solar wind",value:x.proton_speed+" km/s",url});
 }else if(name==="quakes"){
   for(const {id,properties:p} of JSON.parse(body).features.slice(0,30)){
     const title=clean(p?.title,156);
     if(!title||!Number.isFinite(p.mag)||!/^[a-z0-9_-]{1,48}$/i.test(id))continue;
     rows.push({key:id,title,at:p.time,updated:p.updated,value:"M "+p.mag,url:link(p.url,origin)});
   }
 }else if(name==="journal"){
   const page=JSON.parse(body);
   if(page.version!==1||!Array.isArray(page.entries))throw Error("journal");
   for(const e of page.entries){
     const title=clean(e.title,155);
     if(!title||typeof e.id!=="string"||!e.id||e.id.length>120||!Number.isSafeInteger(e.revision))continue;
     rows.push({key:e.id,title,at:Date.parse(e.createdAt),updated:Date.parse(e.updatedAt),
       value:"Published revision "+e.revision,summary:clean(e.text,220),
       url:"https://misslea931.github.io/#entry-"+encodeURIComponent(e.id)});
   }
   if(!page.entries.length)return [];
 }else if(name==="forum"){
   // Only the directory of public discussion spaces, never posts, tasks, names of users or mail.
   for(const c of JSON.parse(body).channels){
     if(c.isPrivate!==false||c.e2eeRequired!==false||c.creatorId!=="system"||c.name==="task-bounties"||
       !/^[a-z0-9-]{1,60}$/.test(c.name)||!Number.isSafeInteger(c.messageCount)||c.messageCount<0)continue;
     const title=clean(c.title,110);
     if(title)rows.push({key:c.name,title,summary:clean(c.topic,190),at:c.lastMessageAt??c.createdAt,
       value:c.messageCount+" messages",url:origin+"/channels/"+c.name+"/"});
   }
 }else rows=rss(body,origin);
 const items=[],ids=new Set();
 for(const {key,at,updated,...row} of rows.sort((a,b)=>(b.updated??b.at)-(a.updated??a.at))){
   if(!Number.isSafeInteger(at)||at<0||at>now+5*60000||ids.has(key))continue;
   ids.add(key);
   const hash=await crypto.subtle.digest("SHA-256",bytes.encode(String(key)));
   const id=name+":"+Array.from(new Uint8Array(hash,0,10),b=>b.toString(16).padStart(2,"0")).join("");
   items.push({id,source:name,at,...(Number.isSafeInteger(updated)&&updated>=at&&updated<=now?{updated}:{}),...row});
   if(items.length===20)break;
 }
 if(!items.length&&!(name==="quakes"&&JSON.parse(body).features.length===0))throw Error("empty_feed");
 return items;
}

export function mergeFeed(previous,incoming,now){
 const items=previous.items.slice();
 for(const row of incoming){
   const old=items.find(item=>item.id===row.id);
   if(old&&((row.updated??row.at)<(old.updated??old.at)||
      old.at===row.at&&old.title===row.title&&old.value===row.value&&old.summary===row.summary&&old.updated===row.updated))continue;
   items.unshift({...row,seen:now,revision:(old?.revision??0)+1,
     ...(old?{change:old.value!==row.value?old.value+" -> "+row.value:
       old.title!==row.title?"Previously: "+clip(old.title,95):old.at!==row.at?"New observation":"Updated record"}:{})});
 }
 // Bound each independent KV value. Keep the latest version of every current item first.
 const recent=new Set(incoming.map(x=>x.id)),current=[],other=[];
 for(const item of items){
   if(recent.delete(item.id)){
     const {archived,...latest}=item;
     current.push(latest);
   }else if(now-item.seen<90*day)other.push({...item,archived:true});
 }
 const retained=current.concat(other).slice(0,90);
 while(bytes.encode(JSON.stringify(retained)).byteLength>92000)retained.pop();
 return retained.sort((a,b)=>b.seen-a.seen||b.at-a.at);
}

async function bodyText(response){
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let size=0,text="";
 try{
   for(;;){
     const {value,done}=await reader.read();
     if(done)return text+decoder.decode();
     if((size+=value.byteLength)>512000)throw Error("size");
     text+=decoder.decode(value,{stream:true});
   }
 }finally{await reader.cancel().catch(()=>{});}
}
async function poll(name,prev,get,now){
 const {url,hours}=sources[name];
 const headers={accept:"application/json, application/rss+xml, application/xml, text/xml, */*;q=0.1"};
 if(prev.etag)headers["if-none-match"]=prev.etag;
 if(prev.modified)headers["if-modified-since"]=prev.modified;
 const due=now+hours*hour;
 let retryAt=0;
 try{
   const response=await get(url,{headers,redirect:"manual",signal:AbortSignal.timeout(8000)});
   if(response.status===304&&prev.checked)return {...prev,attempt:now,checked:now,due,failures:0};
   if(response.status!==200){
     const wait=response.headers.get("retry-after");
     if(wait)retryAt=/^\d+$/.test(wait)?now+Number(wait)*1000:Date.parse(wait);
     await response.body?.cancel();
     throw Error("status");
   }
   const incoming=await decodeFeed(name,await bodyText(response),now);
   const validator=key=>{
     const x=response.headers.get(key);
     return x&&x.length<=512&&/^[\x20-\x7e]+$/.test(x)?x:null;
   };
   const items=mergeFeed(prev,incoming,now);
   return {attempt:now,checked:now,due,failures:0,etag:validator("etag"),modified:validator("last-modified"),
     items:name==="journal"?items.filter(x=>incoming.some(y=>x.id===y.id)):items};
 }catch{
   const failures=(prev.failures??0)+1;
   return {...prev,attempt:now,failures,due:Math.max(Number.isSafeInteger(retryAt)?retryAt:0,
     now+Math.min(24*hour,900000*2**Math.min(7,failures-1)))};
 }
}

// Maintenance alone invokes the network. Commit against the latest preferences
// so an in-flight response cannot silently re-enable a disabled source.
export async function refreshFeeds(storage,get=fetch,now=Date.now()){
 const snapshot=await storage.get([profileKey,...feedKeys]);
 const disabled=snapshot.get(profileKey)?.disabled??[];
 const enabled=names.filter(name=>!disabled.includes(name));
 const due=enabled.filter(name=>!(feedOf(snapshot,name).due>now));
 await Promise.all(due.map(async name=>{
   const result=await poll(name,feedOf(snapshot,name),get,now);
   snapshot.set(feedKey(name),result);
   await storage.transaction(async tx=>{
     if((await tx.get(profileKey))?.disabled?.includes(name))return;
     await tx.put(feedKey(name),result);
   });
 }));
 return {polled:due.length,nextCheck:Math.min(now+900000,...enabled.map(name=>feedOf(snapshot,name).due))};
}
