import assert from "node:assert/strict";
import test from "node:test";
import {buildContext} from "../src/context-builder.mjs";
import {decodeFeed,feedKeys,feedOf,mergeFeed,names,profileKey,refreshFeeds,sources} from "../src/world-feeds.mjs";
import {clockView,deliveredWorld,recordWorld,sourceStatus,validWorld,worldAction,worldView} from "../src/world.mjs";

const day=86400000,t=Date.UTC(2026,0,1,12);
function fixture(){
 const data=new Map();
 const storage={
   get:async k=>Array.isArray(k)?structuredClone(data):structuredClone(data.get(k)),
   put:async(k,v)=>data.set(k,structuredClone(v)),
   transaction:f=>f(storage)
 };
 const action=(d,active=true)=>worldAction(storage,d,t,{actions:[]},async()=>active,3);
 return {data,storage,action};
}
const wind=(at,speed)=>JSON.stringify([{time_tag:new Date(at).toISOString(),proton_speed:speed}]);
const rss=(url,title="Objects")=>"<rss><item><title><![CDATA["+title+"]]></title><link>"+
 url+"</link><pubDate>2026-01-01T10:00:00Z</pubDate><description>Archive</description></item></rss>";
async function collection(){
 const f=fixture();
 for(const [i,name] of names.entries()){
   let items;
   if(name==="wind")items=await decodeFeed(name,wind(t,411),t);
   else if(["quakes","forum","journal"].includes(name))continue;
   else items=await decodeFeed(name,rss(new URL(sources[name].url).origin+"/a"),t);
   f.data.set(feedKeys[i],{checked:t,items:mergeFeed({items:[]},items,t)});
 }
 return f;
}
test("feeds reject untrusted URLs, entities, future records and private or user-created spaces",async()=>{
 const url="https://www.esa.int/first";
 for(const body of [rss("https://example.net/"),rss(url+"?token=x"),rss(url+"#x"),"<!DOCTYPE rss>"+rss(url),
   rss("https://me@www.esa.int/a")])await assert.rejects(decodeFeed("space",body,t));
 const [article]=await decodeFeed("space",rss(url,"A &amp; B <b>planets</b>"),t);
 assert.equal(article.title,"A & B planets");
 await assert.rejects(decodeFeed("wind",wind(t+day,390),t));
 const open={isPrivate:false,e2eeRequired:false,creatorId:"system",name:"open",title:"Art",topic:"Grain",
   messageCount:4,createdAt:t,author:"excluded"};
 const channels=[open,...[{isPrivate:true},{e2eeRequired:true},{creatorId:"visitor"},{isPrivate:undefined}]
   .map((x,i)=>({...open,name:"other-"+i,...x}))];
 const result=await decodeFeed("forum",JSON.stringify({channels}),t);
 assert.equal(result.length,1);
 assert.equal(result[0].value,"4 messages");
 assert.ok(!JSON.stringify(result).includes("excluded"));
 assert.deepEqual(await decodeFeed("quakes",'{"features":[]}',t),[]);
});

test("collector respects validators, due times, partial failures, retry-after and a concurrent opt-out",async()=>{
 const {data,storage,action}=fixture();
 for(const source of names.slice(1))await action({op:"set",source,enabled:false});
 const get=async(url,{headers,redirect})=>{
   assert.equal(url,sources.wind.url);assert.equal(redirect,"manual");
   assert.deepEqual(Object.keys(headers),["accept"]);
   return new Response(wind(t,400),{headers:{etag:'"v1"'}});
 };
 assert.equal((await refreshFeeds(storage,get,t)).polled,1);
 assert.equal((await refreshFeeds(storage,get,t+100)).polled,0);
 const checked=t+3600000;
 let sent;
 await refreshFeeds(storage,async(_,options)=>{
   sent=options.headers["if-none-match"];return new Response(null,{status:304});
 },checked);
 assert.equal(sent,'"v1"');
 assert.equal(feedOf(data,"wind").checked,checked);
 await refreshFeeds(storage,async()=>new Response(null,{status:429,headers:{"retry-after":"7200"}}),t+7200000);
 assert.equal(feedOf(data,"wind").due,t+14400000);
 assert.equal(worldView(data,t+7200000,{}).cards[0].stale,true);
 await refreshFeeds(storage,async()=>{
   await action({op:"set",source:"wind",enabled:false});
   return new Response(wind(t+day,510));
 },t+day);
 assert.equal(feedOf(data,"wind").items.length,1);
 assert.equal(worldView(data,t+day,{}).cards.length,0);
 assert.equal((await refreshFeeds(storage,get,t+2*day)).polled,0);
 assert.equal(clockView(t).earth.meanSolarNoonLongitudeDegreesEast,0);
});

test("stable identity, a visible change, newest-first history and bounded archive",async()=>{
 const {data,storage}=await collection();
 let prev=feedOf(data,"wind"),id=prev.items[0].id;
 for(let i=1;i<=110;i++){
   const now=t+i;
   const items=await decodeFeed("wind",wind(now,411+i),now);
   prev={items:mergeFeed(prev,items,now),checked:now};
   assert.equal(prev.items[0].id,id);
 }
 assert.equal(prev.items.length,90);
 assert.equal(prev.items[0].revision,111);
 data.set(feedKeys[0],prev);
 assert.ok(worldView(data,t+110,{}).cards.some(x=>x.change==="520 km/s -> 521 km/s"));
 const history=await worldAction(storage,{op:"history",id},t+110,{},async()=>true);
 assert.equal(history.nextOffset,6);
 assert.deepEqual(history.items.map(x=>x.revision),[111,110,109,108,107,106]);
 data.set(feedKeys[0],{...prev,items:mergeFeed(prev,[],t+111)});
 assert.equal(worldView(data,t+111,{}).cards.some(c=>c.id===id),false);
 assert.equal((await worldAction(storage,{op:"read",id},t+111,{},async()=>true)).item.archived,true);
 assert.equal(mergeFeed(prev,[],t+91*day).length,0);
});

test("published journal edits appear as changes and removal clears the local catalogue",async()=>{
 const {data,storage,action}=fixture();
 for(const source of names.filter(n=>n!=="journal"))await action({op:"set",source,enabled:false});
 const update=(revision,now)=>refreshFeeds(storage,async()=>Response.json({version:1,entries:revision?[
   {id:"sky",title:"Ink",text:"Proof "+revision,revision,createdAt:new Date(t).toISOString(),
     updatedAt:new Date(now).toISOString()}]:[]}),now);
 await update(1,t);
 const first=worldView(data,t,{}).cards[0];
 assert.equal(first.excerpt,"Proof 1");
 await update(2,t+day);
 const at=(d,now)=>worldAction(storage,d,now,{},async()=>true);
 assert.equal((await at({op:"list",view:"changes"},t+day)).items[0].id,first.id);
 assert.match(worldView(data,t+day,{}).cards[0].change,/1 -> Published revision 2/);
 await update(0,t+2*day);
 assert.equal((await at({op:"history",id:first.id},t+2*day)).error,"world_object_unavailable");
});

test("a full history leaves room for passive objects and permitted self evidence on the first request only",async()=>{
 const {data}=await collection();
 const world=worldView(data,t,{previous:{wake:1}});
 const memories=[{id:"sensitive",text:"Hidden",origin:"deliberate",sensitivity:"restricted"},
   {id:"own",revision:1,kind:"idea",origin:"deliberate",text:"A folded sheet"}];
 const build=overrides=>buildContext({job:{sequence:2,subscriptionOnly:true,subscriptionMode:"wake"},
   events:[],iteration:1,decisions:[],receipts:[],history:Array.from({length:25},(_,i)=>({dialogSeq:i+1,text:"archive".repeat(900)})),
   memories,system:"Fixture",candidate:{provider:"subscription"},cognitiveSnapshot:{world},...overrides});
 const result=build({}),view=JSON.parse(result.encoded).world;
 assert.ok(result.inputBytes<=result.maxRequestBytes);
 assert.equal(view.self.recollection.excerpt,"A folded sheet");
 assert.equal(view.cards.length,2);
 for(const args of [{iteration:2},{restrictedContext:true},{job:{sequence:2}},{candidate:{provider:"cloudflare"}}])
   assert.equal(JSON.parse(build(args).encoded).world,undefined);
 assert.ok(JSON.parse(build({cognitiveSnapshot:null}).encoded).world.earth);
});

test("world results become exposure only if included in successful request evidence",async()=>{
 const {data}=await collection();
 const view=worldView(data,t,{previous:{wake:1},recollection:{text:"private",id:"m1",revision:4}});
 const read={action:"world",operation:"read",state:"confirmed",actionId:"2:1:0",result:{item:view.cards[0]}};
 const cards=deliveredWorld(JSON.stringify({world:view,work:{receipts:[
   {...read,state:"uncertain"},{...read,resultDetailOmitted:true},{...read,action:"other"},read]}}));
 assert.deepEqual(cards.map(x=>x.lane),["common","common","self","read"]);
 assert.doesNotMatch(JSON.stringify(cards),/private/);
 const first=recordWorld(undefined,cards,2,t,false);
 assert.equal(first.profile.visits.length,0);
 assert.equal(recordWorld(first.profile,cards,2,t,true).newCards.length,0);
 assert.equal(recordWorld(undefined,cards.slice(0,3),2,t,true).profile.visits.length,0);
});

test("autonomous repeat reading learns locally, decays, and cannot displace independent discovery",async()=>{
 const {data,action}=await collection();
 const read={...feedOf(data,"art").items[0],lane:"read"};
 const first=recordWorld(undefined,[read],1,t,true).profile;
 const personal=()=>action({op:"list",view:"personal"});
 data.set(profileKey,first);
 assert.equal((await personal()).items.length,0);
 const second=recordWorld(first,[read],2,t+1,true).profile;
 data.set(profileKey,second);
 assert.equal((await personal()).items[0].id,read.id);
 const seen=new Set(),blank=new Map(data);
 blank.delete(profileKey);
 for(let i=0;i<24;i++){
   const now=t+2+i*3600000;
   const view=worldView(data,now,{}).cards;
   const ids=view.filter(x=>x.lane==="common").map(x=>x.id);
   assert.deepEqual(ids,worldView(blank,now,{}).cards.map(x=>x.id));
   seen.add(ids[0]);
   assert.equal(view.length, new Set(view.map(x=>x.id)).size);
 }
 assert.equal(seen.size,8);
 assert.equal(worldView(data,t+60*day,{}).cards.some(x=>x.lane==="personal"),false);
 await action({op:"reset"});
 assert.equal(recordWorld(data.get(profileKey),[read],3,t+2,true).profile.visits.length,0);
 await action({op:"follow",id:read.id});
 assert.equal((await personal()).items[0].reason,"following");
 await action({op:"unfollow",id:read.id});
 assert.equal((await personal()).items.length,0);
});

test("source and view controls check authority, support paging and suppress disabled sources",async()=>{
 const {action,data}=await collection();
 for(const d of [{op:"set",source:"https://example.org",enabled:true},{op:"list",source:""},{op:"list",offset:-1},
   {op:"follow",id:[]},{op:"list",view:"self",source:"art"},{op:"set",common:0},{op:"set",personal:9},
   {op:"set",source:"art",enabled:true,order:"latest"},{op:"set",enabled:true},null])assert.equal(validWorld(d),false);
 assert.equal((await action({op:"set",personal:0},false)).error,"expired");
 assert.equal(sourceStatus(data,t).personal,2);
 const id=feedOf(data,"art").items[0].id;
 assert.equal((await action({op:"list"})).nextOffset,6);
 assert.equal((await action({op:"list",offset:6})).items.length,2);
 await action({op:"set",common:3,personal:0,order:"latest"});
 await action({op:"set",source:"art",enabled:false});
 assert.equal((await action({op:"read",id})).error,"world_object_unavailable");
 assert.equal((await action({op:"list",source:"art"})).items.length,0);
 assert.equal(worldView(data,t,{}).cards.length,3);
 assert.deepEqual((await action({op:"list",view:"self"})).self,{actions:[]});
});
