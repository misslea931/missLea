import {currentCognitiveSnapshot} from "./cognitive-view.mjs";
import {groqModels,subscriptionOnly} from "./llm-router.mjs";
import {hasLocalSubscription} from "./astra-route.mjs";
import {defaultWakeMs as idle,wakeCauses} from "./wake-policy.mjs";

const scope="runtime";
const timestamp=value=>Number.isSafeInteger(value)&&value>=0;
const digest=(value,length)=>typeof value==="string"&&new RegExp("^[0-9a-f]{"+length+"}$","i").test(value)?value:null;
const outcomes=new Set(["no_action","acted","unrecognized","decision_error","execution_error","partial_failure","uncertain",
 "listening","self_scheduled","agent_pause","routes_unavailable","wake_failed"]);
const routes=new Set(["cloudflare","gemini","groq","custom","subscription"]);
const platforms=new Set(["win32","linux","darwin","freebsd","openbsd","aix","sunos"]);
const modes=new Set(["foreground","wake"]);

// All fields below are allowlisted local observations. No text from dialogue,
// memory, remote results, editable configuration, or credentials can enter
// this view. The complete, scoped versions of those records remain in their
// existing channels. This snapshot asserts only what the host currently knows.
export function runtimeCognitiveSnapshot(env,state,{asOf,instance,subscriptionMode=null,workspace=false,restrictedContext=false,
 retained=null,mail=null,earlierWakes=[]}){
 const current=state?.pending;
 if(!timestamp(asOf)||state?.mode!=="active"||current?.running!==true||!timestamp(current.sequence)||
    !timestamp(current.index)||typeof instance!=="string"||!/^[a-zA-Z0-9._:-]{1,80}$/.test(instance))return undefined;
 const revision=timestamp(state.segmentGeneration)?state.segmentGeneration:current.index;
 const rows=[];
 function add(facet,key,value,source,at=asOf){
   rows.push({id:"r:"+key+":"+asOf,facet,key,value,source,at,seen:asOf,scope});
 }
 const local=env.MIGRATION_LOCAL_IMPORT==="yes";
 const platform=platforms.has(env.LOCAL_RUNTIME_PLATFORM)?env.LOCAL_RUNTIME_PLATFORM:null;
 add("self","identity","Miss Lea","host");
 add("self","instance",instance,"host");
 add("self","placement",local?"Owner-local portable runtime"+(platform?" ("+platform+")":""):"Cloud runtime contract","host");
 const release=digest(env.DEMO_SOURCE_SHA,40);
 add("self","installedRelease",release??"unattested","host");
 if(local){
   add("self","loadedHost",digest(env.LOCAL_HOST_REVISION,64)??"unattested","host");
   add("self","loadedAgent",digest(env.LOCAL_AGENT_REVISION,64)??"unattested","host");
 }else add("self","loadedAgent","Active revision not attested in this snapshot","host");
 const last=state.lastExecution;
 const hasCurrentWake=timestamp(last?.wake)&&last.wake<current.sequence&&timestamp(last?.at)&&last.at<=asOf&&outcomes.has(last.outcome);
 function wakeRow(sequence,at,outcome,route){
   return {id:"w:"+sequence+":"+at,scope,facet:"past",key:"lastCompletedWake",
     at,seen:at,source:"receipt",value:JSON.stringify({sequence,outcome,route:routes.has(route)?route:"unreported"})};
 }
 if(hasCurrentWake){
   const route=routes.has(state.lastRoute)?state.lastRoute:"unreported";
   rows.push(wakeRow(last.wake,last.at,last.outcome,route));
 }
 add("present","execution",JSON.stringify({wake:current.sequence,segment:current.index,mode:state.mode,
   ...(wakeCauses.includes(current.logicalTrigger?.cause)?{trigger:current.logicalTrigger.cause}:{})}),"host");
 add("present","schedule",JSON.stringify({fallbackMs:timestamp(state.fallbackMs)?state.fallbackMs:idle,
   retryMs:timestamp(state.retryMs)?state.retryMs:idle,
   meaning:"fallbackMs applies to idle, listen and pause unless timed explicitly. During execution the alarm is a deadline or retry."}),"host");
 if(retained&&timestamp(retained.at)&&retained.at<=asOf&&timestamp(retained.memories)&&timestamp(retained.experience)){
   add("present","retainedRecords",JSON.stringify({livingMemory:retained.memories,experience:retained.experience,
     meaning:"Record counts, not recall coverage"}),"host",retained.at);
 }else add("present","retainedRecords","Retained counts not sampled in this view","host");
 add("world","localBindings",JSON.stringify({memory:!!env.MEMORY_DB,agent:!!env.AGENT,remoteBroker:!!env.BROKER,
   remoteTools:!!env.TOOLS,telegramConfigured:!!env.TELEGRAM_BOT_TOKEN&&/^\d+$/.test(String(env.TELEGRAM_OWNER_ID??""))}),"sensor");
 add("world","observationCoverage","Local state and bindings sampled; remote service health and contents not observed.","sensor");
 if(mail&&timestamp(mail.at)&&mail.at<=asOf&&typeof mail.enabled==="boolean"&&typeof mail.ok==="boolean"){
   add("world","mailWatcher",JSON.stringify({enabled:mail.enabled,lastCheckStatus:mail.ok?"ok":"unverified_or_failed",
     lastSuccessfulPollStartedAt:timestamp(mail.checked)&&mail.checked>0&&mail.checked<=mail.at?mail.checked:null,
     meaning:"Recorded watcher state; mailbox contents unobserved"}),"sensor",mail.at);
 }else add("world","mailWatcher","Watcher state not sampled in this view","sensor");
 const cf=!!env.AI&&env.FREE_CLOUDFLARE_VERIFIED==="yes",gemini=!!env.GEMINI_FREE_KEY&&!!env.GEMINI_FREE_MODEL,
   groq=groqModels(env);
 const restricted=workspace||restrictedContext;
 add("access","freeInference",subscriptionOnly(env)?"Disabled by owner-selected subscription-only routing":JSON.stringify({
   cloudflare:cf?"free-admitted binding":"free admission or binding unavailable",
   gemini:restricted?"excluded by source policy":gemini?(env.GEMINI_PRIVATE_FREE_VERIFIED==="yes"?"configured, private verified":"configured, private use unverified"):"unconfigured",
   groq:restricted?"excluded by source policy":groq.length?groq:"private route unavailable",
   limits:"Admission, quotas and service response checked on request"
 }),"grant");
 const subscription=hasLocalSubscription(env);
 add("access","subscription",subscription?
   (!workspace&&modes.has(subscriptionMode)?
     "Host scope admitted for "+subscriptionMode+(subscriptionOnly(env)?" primary subscription cognition. Component verifies authorization and entitlement; ":" consultation. Component verifies authorization and entitlement; ")+
       (subscriptionOnly(env)?"model select and config models control routing. The default is GPT-6.3 Astra low. See experience kind=cognition for receipts":restricted?"only eligible reference sources":"eligible reference sources or separately approved clean context")+"."
     :
     "Local subscription component bound; this execution scope is not admitted"):
   "Local subscription binding unavailable","grant");
 add("access","ownAgent",local&&digest(env.LOCAL_AGENT_REVISION,64)?
   "Local Agent source, versions, publish and restore via worker operations; activation at idle. Local Host recovery is owner-managed.":
   "Worker operations subject to broker grants; active revision and deployment service-dependent","grant");
 const snapshot=currentCognitiveSnapshot(rows,{asOf,scope,revision});
 if(!snapshot||!hasCurrentWake)return snapshot;
 // The current wake receipt comes directly from the latest completed Host
 // state. Wake log history cannot manufacture a new head after its removal.
 const times=new Set([last.at]),sequences=new Set([last.wake]);
 for(const prior of earlierWakes.slice(0,2)){
   if(!timestamp(prior?.sequence)||prior.sequence>=last.wake||sequences.has(prior.sequence)||!timestamp(prior.at)||
      !timestamp(prior.wallMs)||!outcomes.has(prior.outcome))continue;
   const completedAt=prior.at+prior.wallMs;
   if(!timestamp(completedAt)||completedAt>=last.at||times.has(completedAt))continue;
   snapshot.rows.push(wakeRow(prior.sequence,completedAt,prior.outcome,prior.route));
   times.add(completedAt);sequences.add(prior.sequence);
 }
 return snapshot;
}
