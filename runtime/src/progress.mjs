const encoder=new TextEncoder();
const historyLimit=12;
const successTtl=30_000;
const notFoundTtl=15_000;
const cacheBytes=24_000;
const evidenceLimit=512;
const effectLimit=128;
const counters=["observations","repeatedReads","reusedReads","unavailableReads","repeatedEffects","communicationContinuations","selfObservations"];
const hexDigest=/^[0-9a-f]{64}$/;
const operationName=/^[a-z][a-z0-9_]{0,31}$/i;
const readKinds=["reused","changed","unchanged","known_failure","unavailable","self_observation"];
const effectKinds=["effect","repeated_effect","communication_continuation"];
const responseStatus=result=>result?.value?.status??result?.status;
const methodOf=action=>String(action.method??"GET").toUpperCase();
const hasBody=action=>["body","text","base64","data"].some(key=>Object.hasOwn(action,key));
const githubGet=action=>methodOf(action)==="GET"&&!action.renew&&!action.upload&&!hasBody(action);

export function isContinuityRead(action){
 if(!action||typeof action!=="object")return false;
 if(action.action==="observe")return true;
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
 case "world":return ["sources","list","read","history"].includes(action.op);
 case "github":return githubGet(action);
 case "memory":return ["search","read","inspect","export","quota","associate","spontaneous"].includes(action.op)||
   action.op==="policy"&&!["scope","dreaming"].some(key=>Object.hasOwn(action,key));
 case "work":return ["list","read","note"].includes(action.op);
 case "journal":return ["list","read"].includes(action.op);
 case "event":return ["list","archive","read"].includes(action.op);
 case "secret":return ["list","describe"].includes(action.op)||
   action.op==="use"&&["GET","HEAD"].includes(methodOf(action))&&!hasBody(action);
 case "crypto":return ["list","describe"].includes(action.op);
 case "infisical":return ["list","describe"].includes(action.op);
 case "storage":return ["list","read","inspect","grant"].includes(action.op)||action.op==="api"&&methodOf(action)==="GET"&&!action.upload&&!hasBody(action);
 case "gmail":return ["grant","parts","fileRead","changes"].includes(action.op)||!action.op&&methodOf(action)==="GET"&&!hasBody(action);
 case "runtime":return action.op==="status";
 case "help":return ["list","status"].includes(action.op);
 case "worker":return ["source","active","versions","compatible","list"].includes(action.op)||
   ["account","api"].includes(action.op)&&methodOf(action)==="GET"&&!action.upload&&!hasBody(action);
 case "backup":return ["list","inspect"].includes(action.op);
 case "model":return action.model==="list"&&["subscription","gemini"].includes(action.provider)&&!action.profile&&!action.origin&&!action.handle;
 case "api":return !action.profile&&!action.capture&&!action.fields&&["GET","HEAD"].includes(methodOf(action))&&!hasBody(action);
 case "cloudflare":return ["GET","HEAD"].includes(methodOf(action))&&!action.upload&&!hasBody(action);
 case "config":return ["list","get"].includes(action.op);
 case "fetch":return ["GET","HEAD"].includes(methodOf(action))&&!hasBody(action);
 case "history":case "experience":case "observe":case "sql":case "inventory":return true;
 default:return false;
 }
}

// Shared between the in-flight Agent and the durable Host ledger. This
// also normalizes receipts produced by older compatible Agent revisions.
export const ambiguousTransport=(error,status)=>status>=500||
 ["broker_http","bridge_unavailable","broker_transport","unavailable"].includes(error);
export function dispatchState(action,state,error,status){
 if(state==="confirmed"&&["pause","listen","sleep"].includes(action))return "staged";
 if(state==="failed"&&error!=="read_unavailable"&&ambiguousTransport(error,status))return "uncertain";
 return state;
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

// Observe has its own Host cache for Observatory metrics. The local view
// must be regenerated under the current lease even on a repeated read.
export const readKey=action=>action?.action!=="observe"&&isContinuityRead(action)?observationKey(action):null;

function observationValue(action,result){
 if(action.action==="observe"&&result&&typeof result==="object"){
   // The local view is supplied automatically at the next decision boundary.
   // Acquiring a different asOf by itself is not evidence of advancing work.
   const {asOf,cognitiveView,...metrics}=result;
   return metrics;
 }
 if(action.action==="github")return {status:responseStatus(result),data:result?.value?.data};
 if(action.action==="memory"&&result?.memory){
   const {strength,...memory}=result.memory;
   return {...result,memory};
 }
 if(action.action==="memory"&&Array.isArray(result?.memories)){
   // The export checksum also changes with passive decay.
   const {sha256,memories,...rest}=result;
   return {...rest,memories:memories.map(({strength,...memory})=>memory)};
 }
 if(action.action==="memory"&&Array.isArray(result?.matches)){
   // Decay and ranking can move between equivalent reads. Revisions and content
   // are the meaningful changes for continuity.
   return {matches:result.matches.map(({strength,score,...row})=>row)
     .sort((a,b)=>String(a.id).localeCompare(String(b.id)))};
 }
 return result;
}

// Experience contains the activity of reading Experience itself. Within the
// current wake its execution bookkeeping is still available to the agent, but
// its arrival cannot establish independent evidence of work advancing.
function evidenceRows(action,result,wake,ownDialogue){
 if(action.action==="experience"&&Array.isArray(result?.items)){
   return result.items.filter(row=>!Number.isSafeInteger(wake)||row.wake!==wake||["input_accepted","external_action"].includes(row.kind))
     .map(row=>Number.isSafeInteger(row.sequence)?row.sequence:row.id).filter(id=>id!=null).map(id=>"experience:"+id);
 }
 // A work listing contains its own dispatch and all previous listings.
 // Only independently created or updated entries can advance that read.
 if(action.action==="work"&&action.op==="list"&&Array.isArray(result?.items)){
   return result.items.filter(row=>row.wake!==wake||row.action!=="work")
     .map(row=>"work:"+row.id+":"+row.state);
 }
 if(action.action==="history"&&Array.isArray(result)&&result.every(row=>Number.isSafeInteger(row?.seq))){
   return result.filter(row=>!ownDialogue.has(row.seq)).map(row=>"dialog:"+row.seq);
 }
 return null;
}

function communication(action,target,scope,defaultTarget,defaultPeer){
 const identifier=value=>String(value??scope).replace(/^telegram:(\d+)$/,"$1");
 if(["reply","send"].includes(action.action)){
   const peer=action.chat_id??defaultPeer??"owner";
   const event=target?.id??action.event_id??defaultTarget??scope;
   return {peer:String(peer),event:identifier(event),text:action.text};
 }
 if(action.action==="telegram"&&/^send/i.test(action.method)&&action.body?.chat_id!=null){
   return {peer:String(action.body.chat_id),event:identifier(defaultTarget),text:action.body.text??action.body.caption??canonical(action.body)};
 }
 return null;
}

async function digest(text){
 const data=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(text)));
 return Array.from(data,byte=>byte.toString(16).padStart(2,"0")).join("");
}

function counter(value){
 return Number.isSafeInteger(value)&&value>=0?Math.min(value,1_000_000_000):0;
}

function add(map,key,value,limit=historyLimit){
 map.delete(key);
 map.set(key,value);
 if(map.size>limit)map.delete(map.keys().next().value);
}

function readSummary({action,operation,kind,status}={}){
 if(typeof action!=="string"||!operationName.test(action)||![...readKinds,...effectKinds].includes(kind))return null;
 return {action,operation:typeof operation==="string"&&operationName.test(operation)?operation:undefined,kind,
   ...(Number.isInteger(status)&&status>=100&&status<=599?{status}:{})};
}

export function createProgress(saved={},options={}){
 const now=options.now??Date.now;
 const cache=new Map(), outcomes=new Map(),evidence=new Map(),effects=new Map(),communications=new Map(),ownDialogue=new Map();
 const scope=String(options.scope??saved?.scope??"background");
 const sameScope=saved?.scope===scope;
 let generation=sameScope?counter(saved?.generation):0;
 for(const name of sameScope&&Array.isArray(saved?.evidence)?saved.evidence.slice(-evidenceLimit):[])
   if(typeof name==="string"&&hexDigest.test(name))add(evidence,name,true,evidenceLimit);
 if(sameScope){
   for(const name of Array.isArray(saved?.effects)?saved.effects.slice(-effectLimit):[])
     if(typeof name==="string"&&hexDigest.test(name))add(effects,name,true,effectLimit);
   for(const [key,value] of (Array.isArray(saved?.communications)?saved.communications:[]).filter(pair=>Array.isArray(pair)&&pair.length===2).slice(-effectLimit))
     if(typeof key==="string"&&hexDigest.test(key)&&Number.isSafeInteger(value)&&value>=0)add(communications,key,value,effectLimit);
 }
 for(const seq of sameScope&&Array.isArray(saved?.ownDialogue)?saved.ownDialogue.slice(-evidenceLimit):[])
   if(Number.isSafeInteger(seq)&&seq>=0)add(ownDialogue,seq,true,evidenceLimit);
 const recent=Array.isArray(saved?.recentReads)?saved.recentReads.slice(-4)
   .map(item=>item&&readSummary(item)).filter(Boolean):[];
 const recentEffects=Array.isArray(saved?.recentEffects)?saved.recentEffects.slice(-4)
   .map(item=>item&&readSummary(item)).filter(Boolean):[];
 let advanced=false;
 let withoutProgress=sameScope?counter(saved?.withoutProgress):0;
 const counts=Object.fromEntries(counters.map(key=>[key,counter(saved?.[key])]));
 for(const pair of (sameScope||saved?.scope===undefined)&&Array.isArray(saved?.outcomes)?saved.outcomes.slice(-historyLimit):[]){
   if(Array.isArray(pair)&&pair.every(part=>typeof part==="string"&&hexDigest.test(part))&&pair.length===2){
     add(outcomes,pair[0],pair[1]);
   }
 }
 const view=()=>({withoutProgress,...counts,recentReads:recent.slice(),recentEffects:recentEffects.slice()});
 const advance=()=>{advanced=true;generation++;};

 function lookup(action){
   if(action?.fresh===true)return null;
   const cached=cache.get(readKey(action));
   if(!cached)return null;
   const ageMs=now()-cached.at;
   if(ageMs<0||ageMs>=cached.ttl)return null;
   return {result:cached.result,ageMs};
 }

 async function record(action,result,{ok,reused=false,target}={}){
   const stableRead=isObservation(action);
   if(!stableRead){
     if(!ok)return {kind:"none",stableRead};
     for(const row of result?.receipts??[])
       if(Number.isSafeInteger(row.dialogSeq))add(ownDialogue,row.dialogSeq,true,evidenceLimit);
     const delivery=communication(action,target,scope,options.defaultTarget,options.defaultPeer);
     const {fresh,...command}=action;
     const fingerprint=await digest(canonical(delivery??command));
     const repeated=effects.has(fingerprint);
     add(effects,fingerprint,true,effectLimit);
     let kind;
     if(delivery){
       const key=await digest(canonical({peer:delivery.peer,event:delivery.event}));
       if(communications.get(key)===generation){
         kind=repeated?"repeated_effect":"communication_continuation";
       }else{
         kind="effect";
         // One delivered communication can advance the work at this point in
         // its evidence history. The delivery itself does not create another
         // independent evidence revision. Further messages are unrestricted.
         advanced=true;
         add(communications,key,generation,effectLimit);
       }
     }else if(repeated)kind="repeated_effect";
     else{kind="effect";advance();}
     if(kind==="repeated_effect")counts.repeatedEffects++;
     if(kind==="communication_continuation")counts.communicationContinuations++;
     recentEffects.push(readSummary({action:action.action,operation:action.op,kind,status:responseStatus(result)}));
     if(recentEffects.length>4)recentEffects.shift();
     return {kind,stableRead};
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
     // Compare the full result even when caching its body would be expensive.
     const signature=value&&await digest(value);
     const rows=evidenceRows(action,result,options.wake,ownDialogue);
     let novel=false;
     if(ok&&rows!==null){
       for(const row of rows){
         const id=await digest(row);
         if(!evidence.has(id))novel=true;
         add(evidence,id,true,evidenceLimit);
       }
     }
     const unchanged=rows!==null?!novel:!!signature&&outcomes.get(key)===signature;
     if(signature)add(outcomes,key,signature);
     else outcomes.delete(key);
     if(unchanged)counts.repeatedReads++;
     if(ok&&!unchanged)advance();
     kind=ok&&rows?.length===0?"self_observation":unchanged?"unchanged":knownFailure?"known_failure":"changed";
     if(kind==="self_observation")counts.selfObservations++;
     if(reusableKey){
       cache.delete(reusableKey);
       const full=canonical(result);
       if(full&&encoder.encode(full).byteLength<=(options.cacheBytes??cacheBytes)){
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
   snapshot:()=>({...view(),scope,generation,outcomes:[...outcomes],evidence:[...evidence.keys()],effects:[...effects.keys()],
     communications:[...communications],ownDialogue:[...ownDialogue.keys()]}),
   view
 };
}
