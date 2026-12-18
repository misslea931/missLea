const encoder=new TextEncoder();
const historyLimit=12;
const successTtl=30_000;
const notFoundTtl=15_000;
const cacheBytes=24_000;
const observationBytes=64_000;
const counters=["observations","repeatedReads","reusedReads","unavailableReads"];
const hexDigest=/^[0-9a-f]{64}$/;
const operationName=/^[a-z][a-z0-9_]{0,31}$/i;
const readKinds=["reused","changed","unchanged","known_failure","unavailable"];
const responseStatus=result=>result?.value?.status??result?.status;
const methodOf=action=>String(action.method??"GET").toUpperCase();
const hasBody=action=>["body","text","base64","data"].some(key=>Object.hasOwn(action,key));
const githubGet=action=>methodOf(action)==="GET"&&!action.renew&&!action.upload&&!hasBody(action);

export function isContinuityRead(action){
 if(!action||typeof action!=="object")return false;
 if(action.action==="memory")return action.op==="search";
 if(action.action==="journal")return action.op==="list";
 if(action.action!=="github"||!githubGet(action)||typeof action.path!=="string")return false;
 const path=action.path.split("?")[0];
 if(!path.startsWith("/")||path.startsWith("//")||/[\\#\r\n]/.test(action.path)||
    /%(?:2e|2f|5c|25)|(?:^|\/)\.{1,2}(?:\/|$)/i.test(path))return false;
 // The default path is scoped by the broker to the agent repository.
 return action.api!==true||/^\/repos\/[\w.-]+\/[\w.-]+\/?$|^\/repos\/[\w.-]+\/[\w.-]+\/(?:contents(?:\/.*)?|git\/blobs\/[0-9a-f]+)$/i.test(path);
}

export function isObservation(action){
 switch(action?.action){
 case "github":return githubGet(action);
 case "memory":return ["search","read","inspect","export","quota"].includes(action.op)||
   action.op==="policy"&&!["scope","dreaming"].some(key=>Object.hasOwn(action,key));
 case "journal":case "work":return ["list","read"].includes(action.op);
 case "event":return ["list","read"].includes(action.op);
 case "runtime":return action.op==="status";
 case "config":return ["list","get"].includes(action.op);
 case "fetch":return ["GET","HEAD"].includes(methodOf(action))&&!hasBody(action);
 case "history":case "experience":case "observe":case "sql":case "inventory":return true;
 default:return false;
 }
}

function canonical(value){
 try{
   return JSON.stringify(value,(_key,item)=>{
     if(typeof item==="bigint")return item.toString();
     if(!item||typeof item!=="object"||Array.isArray(item))return item;
     return Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]]));
   });
 }catch{return undefined;}
}

function observationKey(action){
 const {fresh,...command}=action;
 if(command.action==="github"){
   command.method=methodOf(command);
   for(const flag of ["api","asUser","renew","upload"])if(command[flag]===false)delete command[flag];
 }
 return canonical(command);
}

export const readKey=action=>isContinuityRead(action)?observationKey(action):null;

function observationValue(action,result){
 if(action.action==="github")return {status:responseStatus(result),data:result?.value?.data};
 if(action.action==="memory"&&Array.isArray(result?.matches)){
   // Decay and ranking can move between equivalent reads. Revisions and content
   // are the meaningful changes for continuity.
   return {matches:result.matches.map(({strength,score,...row})=>row)
     .sort((a,b)=>String(a.id).localeCompare(String(b.id)))};
 }
 return result;
}

async function digest(text){
 const data=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(text)));
 return Array.from(data,byte=>byte.toString(16).padStart(2,"0")).join("");
}

function counter(value){
 return Number.isSafeInteger(value)&&value>=0?Math.min(value,1_000_000_000):0;
}

function add(map,key,value){
 map.delete(key);
 map.set(key,value);
 if(map.size>historyLimit)map.delete(map.keys().next().value);
}

function readSummary({action,operation,kind,status}={}){
 if(typeof action!=="string"||!operationName.test(action)||!readKinds.includes(kind))return null;
 return {action,operation:typeof operation==="string"&&operationName.test(operation)?operation:undefined,kind,
   ...(Number.isInteger(status)&&status>=100&&status<=599?{status}:{})};
}

export function createProgress(saved={},options={}){
 const now=options.now??Date.now;
 const cache=new Map(), outcomes=new Map();
 const recent=Array.isArray(saved?.recentReads)?saved.recentReads.slice(-4)
   .map(item=>item&&readSummary(item)).filter(Boolean):[];
 let advanced=false;
 let withoutProgress=counter(saved?.withoutProgress);
 const counts=Object.fromEntries(counters.map(key=>[key,counter(saved?.[key])]));
 for(const pair of Array.isArray(saved?.outcomes)?saved.outcomes.slice(-historyLimit):[]){
   if(Array.isArray(pair)&&pair.every(part=>typeof part==="string"&&hexDigest.test(part))&&pair.length===2){
     add(outcomes,pair[0],pair[1]);
   }
 }
 const view=()=>({withoutProgress,...counts,recentReads:recent.slice()});

 function lookup(action){
   if(action?.fresh===true)return null;
   const cached=cache.get(readKey(action));
   if(!cached)return null;
   const ageMs=now()-cached.at;
   if(ageMs<0||ageMs>=cached.ttl)return null;
   return {result:cached.result,ageMs};
 }

 async function record(action,result,{ok,reused=false}={}){
   const stableRead=isObservation(action);
   if(!stableRead){
     if(ok)advanced=true;
     return {kind:ok?"effect":"none",stableRead};
   }
   counts.observations++;
   const reusableKey=readKey(action);
   const code=responseStatus(result);
   const knownFailure=!ok&&action.action==="github"&&code===404;
   let kind="unavailable";
   if(reused){
     kind="reused";
     counts.reusedReads++;
     counts.repeatedReads++;
   }else if(ok||knownFailure){
     const value=canonical(observationValue(action,result));
     const key=await digest(reusableKey??observationKey(action));
     // Keep the entire fingerprint for bounded results. Large results are never
     // reused from the cache or declared unchanged from a partial comparison.
     const signature=value&&value.length<=observationBytes&&await digest(value);
     const unchanged=!!signature&&outcomes.get(key)===signature;
     if(signature)add(outcomes,key,signature);
     else outcomes.delete(key);
     if(unchanged)counts.repeatedReads++;
     if(ok&&!unchanged)advanced=true;
     kind=unchanged?"unchanged":knownFailure?"known_failure":"changed";
     if(reusableKey){
       cache.delete(reusableKey);
       const full=canonical(result);
       if(full&&encoder.encode(full).byteLength<=cacheBytes){
         add(cache,reusableKey,{result,at:now(),ttl:knownFailure?notFoundTtl:successTtl});
       }
     }
   }else{
     counts.unavailableReads++;
     if(reusableKey)cache.delete(reusableKey);
   }
   recent.push(readSummary({action:action.action,operation:action.op,kind,status:code}));
   if(recent.length>4)recent.shift();
   return {kind,stableRead};
 }

 return {
   lookup,
   record,
   invalidate:()=>cache.clear(),
   finishIteration({material=false}={}){
     withoutProgress=material||advanced?0:Math.min(1_000_000_000,withoutProgress+1);
     advanced=false;
     return view();
   },
   snapshot:()=>({...view(),outcomes:[...outcomes]}),
   view
 };
}
