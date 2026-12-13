import {expand} from "./observatory.mjs";

const branch="observatory";
const path="/repos/misslea931/misslea931.github.io/contents/latest.json";
const valid=sha=>typeof sha==="string"&&/^[a-f0-9]{40}$/.test(sha);
const meta="observatory-github-v1";

// One writer per instance. Broker holds the existing scoped installation identity.
async function github(host,body){
 const req=body?{path,method:"PUT",body,select:["content","sha"]}:
   {path:path+"?ref="+branch,method:"GET",accept:"application/vnd.github.object+json",select:["sha"]};
 const response=await host.env.BROKER.fetch("https://broker.internal/",{
   method:"POST",body:JSON.stringify({action:"github",api:true,...req})
 });
 const {value}=await response.json();
 if(![200,201].includes(value?.status)||!valid(value.data)){
   const seconds=Number(value?.headers?.["retry-after"]);
   if(seconds>0&&Number.isFinite(seconds))await host.ctx.storage.put(meta,{retryAt:Date.now()+seconds*1000});
   throw Error("snapshot_unconfirmed");
 }
 return value.data;
}

// Git blob identity makes a lost response recoverable without a second commit.
// The closed export contains only ASCII field names, enums, numbers and booleans.
async function blob(text){
 const bytes=new TextEncoder().encode("blob "+text.length+"\0"+text);
 const hash=await crypto.subtle.digest("SHA-1",bytes);
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}

export function enqueue(host,state,base){
 host.sql.exec("INSERT OR IGNORE INTO obs_outbox(sequence,reading) VALUES(?,?)",state.sequence,JSON.stringify(base));
}

async function drain(host,through){
 const {sql,ctx}=host;
 let {sha,retryAt}=await ctx.storage.get(meta)??{};
 if(retryAt>Date.now())return false;
 for(;;){
   const row=sql.exec("SELECT sequence,reading,clock FROM obs_outbox WHERE sequence<=? ORDER BY sequence LIMIT 1",through).toArray()[0];
   if(!row)return true;
   const data=expand(sql,JSON.parse(row.reading),row.sequence);
   data.clock=row.clock===null?null:!!row.clock;
   const text=JSON.stringify(data)+"\n";
   const expected=await blob(text);
   if(!valid(sha))sha=await github(host);
   if(sha!==expected){
     // Invalidate before leaving the object. If interrupted, reconcile against GitHub.
     await ctx.storage.delete(meta);
     sha=await github(host,{message:"Observatory · wake "+data.total,branch,sha,content:btoa(text)});
     if(sha!==expected)throw Error("snapshot_mismatch");
   }
   await ctx.storage.put(meta,{sha,wake:data.total});
   sql.exec("DELETE FROM obs_outbox WHERE sequence=?",row.sequence);
 }
}

// Chain attempts, never alarms. Each completion starts a drain even if an earlier
// one is still running. A failed drain leaves its exact reading at the head.
export function publish(host,sequence,next){
 const measured=(async()=>{
   try{
     const alarm=await host.ctx.storage.getAlarm();
     host.sql.exec("UPDATE obs_outbox SET clock=? WHERE sequence=? AND clock IS NULL",Number(alarm===next),sequence);
   }catch{}
 })();
 const run=async()=>{await measured;return drain(host,sequence);};
 host.delivery=(host.delivery??Promise.resolve()).then(run).catch(()=>false);
 return host.delivery;
}
