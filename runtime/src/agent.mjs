import {rejectionDetail} from "./rejection-detail.mjs";
import {executionWindow,inferenceDeadline,subscriptionRequestBytes} from "./astra-route.mjs";
import {changeModels,consultation} from "./cognitive-resources.mjs";
import {defaultSubscription,readModelRoutes} from "./llm-router.mjs";
// This whole ES module can be replaced by its own running instance.
import {WorkerEntrypoint} from "cloudflare:workers";
import {buildContext,checkContextFidelity,contextCoverage,memoryExposures,currentEvents,decisionReferences,historyContext,recallQuery,checkpointReceipt,requestBody,resolveReply,workReceipt} from "./context-builder.mjs";
import {runJournal} from "./journal.mjs";
import {fields,decode,int,object,text} from "./tool-catalog.mjs";
import {decisionModes,decisionProfile,decisionRequest,readDecision,decisionInstruction as instruction} from "./decision-protocol.mjs";
import {evaluateWakePolicy,probeWakePolicy,routeEvent} from "./wake-policy.mjs";
import {ambiguousTransport,createProgress,isObservation} from "./progress.mjs";
import {verifyTools} from "./tool-verification.mjs";
import {allowedInference,protectInference,protectedReceipt,workspaceEvent,workspaceTool} from "./inference-policy.mjs";
export {decode};
export {routeEvent};

async function broker(env,command,signal){
 const backend=env.TOOLS&&!["worker","backup","crypto"].includes(command.action)?env.TOOLS:env.BROKER;
 const response=await backend.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify(command),signal});
 if(!response.ok)return {error:"broker_http",status:response.status};
 return response.json();
}
// Diagnostic RPC is optional and cannot supply model inputs.
async function mark(io,kind,data){
 try{await io.traceEvent(kind,data);}catch{}
}
async function journal(io,kind,data){
 try{await io.experienceEvent?.(kind,data);}catch(e){await mark(io,"experience_error",{kind,...fault(e)});}
}
async function committed(write){
 try{return await write()===true;}catch{return false;}
}
const fault=e=>({type:e?.name,status:e?.status});
async function model(env,io,r,system="",context="",signal){
 if(r.provider==="subscription"&&r.input&&io.subscriptionDecision)return io.subscriptionDecision(r.model,r.effort,system,context,r.iteration);
 if(r.provider==="subscription")return io.subscriptionModel?io.subscriptionModel(r.model,r.effort,system,context,
   r.sourceIds||r.path||r.offset!==undefined?{sourceIds:r.sourceIds,path:r.path,offset:r.offset}:undefined):{status:403,resource:"subscription_not_admitted"};
 if(r.profile||r.origin||r.handle){
   const body=protectInference(r.input??requestBody("custom",system,context,r.model));
   await mark(io,"custom_request",{model:r.model,body});
   const q=await broker(env,{...r,action:"api",method:r.method??"POST",body},signal);
   const data=q.value?.data;
   const raw=data?.choices?.[0]?.message?.content??data?.response??data;
   await mark(io,"custom_response",{status:q.value?.status,raw,error:q.error});
   return {status:q.value?.status,raw,data};
 }
 return io.model(r.provider,system,context,r.model,r.input,r.iteration);
}
export async function execute(env,io,d,meta={}){
 switch(d.action){
 case "world":return io.world(d);
 case "help":return io.help(d);
 case "runtime":return io.runtime(d);
 case "observe":return d.wake!=null?io.readTrace(d.wake,d.offset):io.observe(d.fresh===true,meta.restricted===true,{facet:d.facet,budget:d.budget});
 case "inventory":{
   const result=await broker(env,d,meta.signal);
   if(result?.value&&io.ownerContact)result.value={...result.value,ownerContact:await io.ownerContact()};
   return result;
 }
 case "event":return d.op==="read"?io.readEvent(d):io.settleEvent(d);
 case "work":return io.executionWork(d);
 case "journal":return runJournal(command=>broker(env,command,meta.signal),d);
 case "telegram":return io.telegram(d.method,d.body,d.files);
 case "config":case "model":{
   if(d.action==="model"&&d.op==="select"||meta.subscriptionOnly&&d.action==="config"&&d.id==="models"&&["set","delete"].includes(d.op)){
     if(!meta.subscriptionOnly)return {error:"primary_subscription_unavailable"};
     return changeModels(d,()=>io.subscriptionModel("list"),command=>broker(env,command,meta.signal));
   }
   if(d.action==="config")return broker(env,d,meta.signal);
   if(d.parallel)return io.subscriptionParallel(d.parallel.map(consultation));
   if(d.provider==="subscription"&&d.question){
     const q=consultation(d);
     return io.subscriptionModel(q.model,q.effort,q.system,q.context);
   }
   return model(env,io,d,d.system,d.context,meta.signal);
 }
 case "send":case "reply":return io.send(d.text,meta.eventId,d.chat_id,meta.actionId,d.preview);
 case "history":return io.history(d.before,d.limit);
 case "experience":{
   const {action,...filters}=d;
   return io.experience(filters);
 }
 case "remember":case "revise":case "memory":return io.memoryAction(d,{sourceIds:meta.sourceIds,restricted:meta.restricted});
 case "sql":return io.memorySql(d.sql,d.args??[],d.offset,d.limit);
 case "fetch":{
   const url=new URL(d.url);
   if(url.protocol!=="https:"||url.username||url.password)return {error:"https_required"};
   const r=await fetch(url,{method:d.method||"GET",body:d.body,headers:d.headers,redirect:"manual",signal:meta.signal});
   return {status:r.status,text:await r.text()};
 }
 case "patch":{
   const {value}=await broker(env,{action:"worker",op:"source"},meta.signal);
   if(typeof value!=="string"||!d.find||typeof d.replacement!=="string"||value.split(d.find).length!==2)return {error:"ambiguous_patch"};
   return broker(env,{action:"worker",op:"deploy",source:value.replace(d.find,()=>d.replacement)},meta.signal);
 }
 default:return broker(env,d,meta.signal);
 }
}
function failed(r){
 return r?.error||r?.ok===false||r?.success===false||r?.uncertain===true||r?.accepted===false||
   r?.notified===false||r?.stored===false||r?.removed===false||r?.closed===false||
   typeof r?.status==="number"&&(r.status<200||r.status>=300);
}
export function success(d,r){
 if(r==null||failed(r))return false;
 switch(d.action){
 case "journal":return d.op==="list"?Array.isArray(r.entries):d.op==="read"?!!r.entry:
   d.op==="delete"?r.deleted===true:typeof r.id==="string"&&Number.isSafeInteger(r.revision);
 case "event":return ["list","archive"].includes(d.op)?Array.isArray(r.items):r.id===d.id&&(d.op==="read"?!!r.eventExact:
   ["resolve","cancel"].includes(d.op)&&(r.already||r.items?.[0]?.already)?true:
   d.op==="resolve"?r.status==="resolved":d.op==="cancel"?["cancelled","resolved"].includes(r.status):
   d.op==="resume"?r.status==="resumed":r.status==="deferred");
 case "work":return d.op==="note"?!!r.workingNote:d.op==="list"?Array.isArray(r.items):d.op==="read"?!!r.item:r.status==="closed"&&r.id===d.id;
 case "reply":case "send":case "telegram":return r.ok===true;
 case "remember":case "revise":return text(r.id)&&int(r.revision);
 case "memory":return typeof r==="object";
 case "experience":return Array.isArray(r.items);
 case "sql":return Array.isArray(r)||Array.isArray(r.rows);
 case "history":return Array.isArray(r);
 case "fetch":return typeof r.status==="number";
 case "model":return r.results?r.results.every(item=>typeof item.raw==="string"):!!(r.data??r.raw);
 case "observe":case "runtime":case "help":return typeof r==="object";
 case "world":return typeof r==="object"&&!r.error;
 default:{
   if(!Object.hasOwn(r,"value"))return false;
   if(d.action==="config"&&d.op==="get")return true;
   const v=r.value;
   if(v==null||v===false||failed(v))return false;
   if(["github","api","cloudflare"].includes(d.action)&&typeof v.status!=="number")return false;
   if(d.action==="worker"&&d.op==="visibility")return v.public===d.public;
   if(d.action==="patch"||d.action==="worker"&&d.op==="deploy")return v.status==="published";
   if(d.action==="infisical"&&d.op==="restore"&&v.found===false)return false;
   if(d.action==="ackuna")return (!v.request||v.request===202)&&!v.verify&&(!v.saved||v.authorized===200&&v.reopened===200);
   return true;
 }
 }
}
const localActions=new Set(["event","work","history","experience","memory","remember","revise","sql","observe","world","pause","listen","sleep","none"]);
const executionVersion=9;
const providerRetryDelay=15_000;
const firstContextRetryDelay=2_000;
const futureRetry=value=>Number.isSafeInteger(value)&&value>Date.now()?value:Infinity;
function externalCost(action){
 return Number(!localActions.has(action.action));
}
async function withCallDeadline(segment,milliseconds,call){
 if(!segment)return call();
 const controller=new AbortController();
 let timer;
 try{
   return await Promise.race([call(controller.signal),new Promise((_,reject)=>{
     timer=setTimeout(()=>{
       const error=new Error("segment_call_deadline");
       error.name="SegmentDeadline";
       reject(error);
       controller.abort(error);
     },milliseconds);
   })]);
 }finally{clearTimeout(timer);}
}
export async function think(env,io,job){
 const stats={recalls:0,changes:0,programs:0,connected:0,disconnected:0,resources:0,customCalls:0,customTokens:0,customUsage:0,
   nativeDecisions:0,structuredDecisions:0,jsonDecisions:0,formatRejected:0,formatRecovered:0,
   externalUnits:0,modelAttempts:0,actionAttempts:0,reusedReads:0,repeatedReads:0,unavailableReads:0};
 function custom(d,r){
   if(!(d.profile||d.origin||d.handle))return;
   stats.customCalls++;
   const n=r?.data?.usage?.total_tokens??r?.data?.usageMetadata?.totalTokenCount;
   if(Number.isSafeInteger(n)&&n>=0){stats.customUsage++;stats.customTokens+=n;}
 }
 const segment=job.segment, resume=job.resume??{};
 if(segment&&!await committed(()=>io.beginSegment()))return {code:"decision_error",technicalFailure:true};
 let failures=resume.failures??0,partial=!!resume.partial,uncertain=!!resume.uncertain;
 const events=currentEvents(job.messages);
 let openWork=job.openWork;
 // A successful disposition updates every projection in the same decision
 // loop, including related inputs and previously settled idempotent targets.
 function applyDisposition(row){
   const id=row.id,status=row.priorOutcome&&row.already?row.priorOutcome:row.status;
   const closed=row.already&&row.priorOutcome!=null||["cancelled","resolved"].includes(status);
   const event=events.find(event=>event.inputId===id);
   if(event){
     event.delivery={...event.delivery,disposition:status};
     if(closed&&event.reply?.state==="pending")event.reply.state="resolved";
   }
   for(const turn of history)if(turn.inputId===id){
     turn.workOpen=!closed;
     turn.workState=status;
     if(closed&&turn.replyStatus==="open")turn.replyStatus="closed";
   }
   if(closed)openWork=openWork?.filter(item=>item.inputId!==id);
   else if(!row.already)openWork=openWork?.map(item=>item.inputId===id?
     {...item,workState:status,nextAt:row.nextAt}:item);
 }
 const query=recallQuery(events);
 const sourceIds=events.map(event=>event.experienceId).filter(Boolean);
 let history=[];
 try{
   const rows=io.contextHistory?await io.contextHistory():await io.history();
   history=historyContext(rows,events);
 }catch(e){await mark(io,"history_error",fault(e));}
 const continuityQuery=recallQuery(history.filter(row=>row.role==="owner"&&!row.providerRestricted).reverse());
 const historyRevision=JSON.stringify([events.map(event=>event.inputId??event.id),
   history.findLast(row=>row.role!=="lea")?.dialogSeq]);
 const sameRevision=resume.historyRevision===historyRevision;
 const repairStates=new Map(sameRevision?Object.entries(resume.repairStates??{}):[]);
 const capacityHints=new Map();
 const contextCaps=new Map(sameRevision?Object.entries(resume.contextCaps??{}):[]);
 let privateResults=!!resume.privateResults||!!job.messages?.some(workspaceEvent);
 const privateRoutes=new Set(job.privateInferenceRoutes??["cloudflare"]);
 const decisions=[...(resume.decisions??[])],receipts=[...(resume.receipts??[])];
 let lastPrimary=resume.lastPrimary;
 let route=resume.route,afterMs=resume.afterMs,listen=!!resume.listen,pause=!!resume.pause,acted=!!resume.acted,writes=0,
   quietInputIds=resume.quietInputIds??[];
 let scheduleActionId=resume.scheduleActionId;
 // The current Host value is authoritative across parked scopes and restarts.
 let workingNote=job.workingNote||undefined;
 let workingNotePrivate=job.workingNotePrivate===true;
 const providerDelay={...(resume.providerDelay??{})};
 let iteration=resume.iteration??0,completedIteration=resume.completedIteration??0;
 let iterationMaterial=!!resume.iterationMaterial;
 let completedPlan=!!resume.completedPlan,lastReceipt=resume.lastReceipt;
 let resuming=resume.pendingPlan;
 const preferredModes=new Map(Object.entries(resume.preferredModes??{}));
 const progress=createProgress(resume.progress,
   {wake:job.sequence,cacheBytes:job.subscriptionOnly?subscriptionRequestBytes:undefined,scope:JSON.stringify([job.scope??"background",historyRevision]),
     defaultTarget:events.length===1?events[0].inputId??events[0].id:undefined,
     defaultPeer:events.find(event=>event.role==="owner")?.reply?.chatId});
 let memories;
 const checkpoint=()=>{
   if(!segment)return true;
   const retained=[...new Set([receipts.findLast(r=>r.delivered),receipts.findLast(r=>r.observation?.kind==="effect"),
     ...receipts.slice(-5)].filter(Boolean))].sort((a,b)=>a.iteration-b.iteration||a.index-b.index)
     .map(checkpointReceipt);
   const retainedDecisions=decisions.slice(-8).map(decision=>({...decision,actions:decision.actions.map(
     ({actionId,action,op})=>({actionId,action,op,detailsOmitted:true}))}));
   return committed(()=>io.checkpoint(JSON.stringify({iteration,completedIteration,decisions:retainedDecisions,receipts:retained,
     progress:progress.snapshot(),preferredModes:Object.fromEntries(preferredModes),
     historyRevision,providerRevision:job.providerRevision??0,repairStates:Object.fromEntries(repairStates),contextCaps:Object.fromEntries(contextCaps),
     providerDelay,routeWaits:Object.fromEntries([...exhausted].filter(([,at])=>Number.isSafeInteger(at)&&at>Date.now())),
     privateResults,lastPrimary,route,afterMs,listen,pause,scheduleActionId,failures,partial,uncertain,acted,iterationMaterial,completedPlan,lastReceipt,quietInputIds})));
 };
 const boundary=(modelCost=0)=>{
   if(!segment)return null;
   // Only explicit resource budgets may limit counts. The local host
   // supplies an elapsed-time slice and no synthetic request quota.
   if(stats.modelAttempts+modelCost>segment.limits.models)return "model_budget";
   if(stats.actionAttempts>=segment.limits.actions)return "action_budget";
   return Date.now()-segment.startedAt>=segment.limits.milliseconds?"wall_time":null;
 };
 let routes,routeSource;
 const exhausted=new Map(Object.entries((resume.providerRevision??0)===(job.providerRevision??0)?resume.routeWaits??{}:{})
   .filter(([,at])=>Number.isSafeInteger(at)&&at>Date.now()));
 const readRoutes=()=>readModelRoutes(command=>broker(env,command),async error=>{
   failures++;
   await mark(io,"routes_error",fault(error));
 },job.groqModels,job.subscriptionOnly===true,source=>{routeSource=source;});
 const finish=(code,holdReason)=>{
   const technicalFailure=["decision_error","routes_unavailable"].includes(code);
   return {code:partial||acted&&(failures||technicalFailure)?"partial_failure":failures?"execution_error":uncertain?"uncertain":code,
     route,afterMs,listen,pause,scheduleActionId,writes,stats,failures,lifecycle:true,technicalFailure,
     holdOpen:!Number.isFinite(afterMs)&&!listen&&!pause,holdReason,
     providerDelay:Object.keys(providerDelay).length?providerDelay:undefined,
     segmentUsage:segment?{models:stats.modelAttempts,external:stats.externalUnits}:undefined,
     quietInputIds:!failures&&!partial&&!uncertain&&["no_action","acted"].includes(code)?quietInputIds:[]};
 };
 const terminal=()=>finish(pause?"agent_pause":acted?"acted":listen?"listening":afterMs!=null?"self_scheduled":"no_action");
 const clockControl=(action,delay,id,allowEarlyWake=true)=>{
   // Internal flags also decode a control staged by the preceding Agent.
   scheduleActionId=id;
   pause=action==="pause"||action==="sleep"&&!allowEarlyWake;
   listen=action==="listen"||action==="sleep"&&allowEarlyWake;
   afterMs=Number.isFinite(delay)?Math.round(delay):undefined;
 };
 const yieldWork=async(reason,resumeAt)=>{
   if(!await checkpoint())return finish("decision_error");
   await mark(io,"segment_yield",{iteration,reason,resumeAt,modelAttempts:stats.modelAttempts,externalUnits:stats.externalUnits,
     withoutProgress:progress.view().withoutProgress});
   return {...finish("decision_error"),continuation:true,continuationReason:reason,resumeAt,
     noProgress:reason==="provider_unavailable"};
 };
 if(completedPlan){
   await mark(io,"stop",{iteration,reason:"terminal_checkpoint"});
   return terminal();
 }
 for(;;){
   if(!resuming){
     const limit=boundary(1);
     if(limit)return yieldWork(limit);
     if(segment&&completedIteration>0&&(await io.segmentStatus())?.interrupt)return yieldWork("reactive_input");
     routes??=await readRoutes();
     iterationMaterial=false;
   }
   iteration=resuming?.iteration??Math.max(iteration,resume.iteration??0)+1;
   let plan=resuming?{...resuming,actions:resuming.steps.map(step=>step.action)}:undefined;
   let quietEligibleInputIds=resuming?.quietInputIds??[],rejection;
   let budgetRetryAt=Infinity,providerRetryAt=Infinity;
   if(resuming){
     route=resuming.route??route;
     privateResults||=resuming.privatePlan===true;
     for(const row of resuming.dispatched??[]){
       if(row.state==="staged")clockControl(row.action,row.intent?.minutes*60000,row.id,row.intent?.allowEarlyWake);
       else if(row.state==="confirmed")acted=true;
       if(lastReceipt?.iteration!==row.iteration||lastReceipt.index<row.index){
         if(row.state==="uncertain")uncertain=true;
         if(["failed","rejected"].includes(row.state))failures++;
         if(row.state==="partial")partial=true;
       }
       if(!receipts.some(receipt=>receipt.actionId===row.id)){
         receipts.push({actionId:row.id,iteration:row.iteration,index:row.index,action:row.action,state:row.state,
           eventId:row.receipt?.eventId,error:row.receipt?.error,delivered:row.receipt?.delivered,
           status:row.receipt?.result?.status,operation:row.intent?.op??row.intent?.method,
           arguments:row.privateArguments?undefined:row.arguments,result:row.result,resultDetailOmitted:row.result===undefined||undefined});
       }
     }
     await mark(io,"plan_resume",{iteration,remaining:resuming.steps.length});
   }
   let attempt=0,formatExhausted=0;
   // Read a fresh, locally authorized observation at each decision boundary.
   // Missing observations must never stop the established lifecycle or imply an empty world.
   let cognitiveSnapshot;
   if(!plan&&io.cognitiveSnapshot){
     try{cognitiveSnapshot=await withCallDeadline(segment,1500,()=>io.cognitiveSnapshot(privateResults));}
     catch(e){await mark(io,"observation_error",fault(e));}
   }
   // Only admitted, visible text can supply cues. A note or observation can
   // change between decisions even if the input and dialogue did not.
   if(!plan){
     const result=receipts.findLast(r=>r.state==="confirmed"&&r.result&&!r.resultDetailOmitted)?.result;
     const cues=protectInference({
       input:query,dialogue:continuityQuery,
       world:iteration===1?recallQuery((cognitiveSnapshot?.world?.cards??[]).map(c=>({text:c.title}))):undefined,
       thought:workingNotePrivate&&!privateResults?undefined:workingNote,
       experience:[...(cognitiveSnapshot?.recentExperience??[]).map(row=>row.title),
         result?.item?.title,result?.title,result?.text].filter(x=>typeof x==="string").join(" ")
     });
     try{
       memories=io.contextMemory?await io.contextMemory(query,undefined,{excludeSourceIds:sourceIds,continuityQuery,cues,
         draw:iteration===1?job.recallDraw:undefined}):[];
       if(memories.length)stats.recalls++;
     }catch(e){memories=[];await mark(io,"memory_error",fault(e));}
   }else memories=[];
   await mark(io,"iteration",{iteration,history:history.length,memories:memories.length,privateResults});
   const personal=!!(events.length||history.length||memories.length||decisions.length||receipts.length||
     workingNote||job.openWork?.length||job.carry?.receipts.length||job.carry?.decisions.length);
   const stagedSchedule=pause||listen||afterMs!=null?{tool:"sleep",allowEarlyWake:!pause,minutes:afterMs===undefined?undefined:afterMs/60000,actionId:scheduleActionId}:undefined;
   const contextJob={...job,openWork,stagedSchedule,providerDelay:Object.keys(providerDelay).length?{...providerDelay}:undefined};
   const evidenceSystem=instruction("json");
   let unavailable=0;
   candidates:for(const candidate of plan?[]:routes){
     const candidateRoute=candidate.profile||candidate.origin||candidate.handle?"custom":candidate.provider;
     const ref={iteration,provider:candidate?.provider,model:candidate?.model};
     if(job.subscriptionOnly&&(!job.subscriptionMode||privateResults)||!allowedInference(candidateRoute,personal,privateResults,privateRoutes)){
       await mark(io,"skip",{...ref,reason:"private_policy"});continue;
     }
     const key=JSON.stringify(candidate);
     const priorRepair=repairStates.get(key);
     if(priorRepair?.count>=3){
       formatExhausted++;
       await mark(io,"skip",{...ref,reason:"protocol_stalled",repair:{reason:priorRepair.reason,issue:priorRepair.issue,
         rejectedTool:priorRepair.tool,rejectedOperation:priorRepair.operation,mode:priorRepair.mode,count:priorRepair.count}});continue;
     }
     if(exhausted.has(key)){
       budgetRetryAt=Math.min(budgetRetryAt,exhausted.get(key));
       await mark(io,"skip",{...ref,reason:"exhausted"});
       continue;
     }
     const verifiedFormats=job.decisionFormats?.[candidateRoute];
     const preferred=preferredModes.get(key);
     if(!candidate.decisionMode&&preferred&&verifiedFormats?.[preferred]!==true&&verifiedFormats?.json===true&&
        providerDelay[candidateRoute]?.reason==="provider_unavailable")preferredModes.set(key,"json");
     let modes=decisionModes(candidateRoute,candidate,verifiedFormats,preferredModes.get(key));
     if(priorRepair?.mode&&modes.length>1)modes=[...modes.filter(mode=>mode!==priorRepair.mode),...modes.filter(mode=>mode===priorRepair.mode)];
     let repair=priorRepair??rejection;
     const rememberRepair=(failure,mode)=>{
       const previous=repairStates.get(key);
       repair={reason:failure.reason,issue:failure.issue,tool:failure.tool,operation:failure.operation,
         diagnostic:failure.diagnostic,mode,count:(previous?.count??0)+1};
       repairStates.set(key,repair);
       rejection=repair;
     };
     for(let modeIndex=0;modeIndex<modes.length;modeIndex++){
       const mode=modes[modeIndex];
       const request={...ref,attempt:++attempt,mode};
       const system=instruction(mode,repair);
       const profile=decisionProfile(candidateRoute,mode,verifiedFormats);
       const serializeRequest=encoded=>decisionRequest(candidateRoute,mode,system,encoded,candidate.model,profile);
       if(candidateRoute==="subscription"&&!candidate.contextBytes&&!capacityHints.has(key)){
         let hint;
         try{hint=await io.subscriptionCapacity?.(candidate.model);}catch{}
         capacityHints.set(key,hint);
       }
       const capacity=contextCaps.get(key)??candidate.contextBytes??capacityHints.get(key);
       const subscriptionReader=candidateRoute==="subscription"?{requestedModel:candidate.model,requestedEffort:candidate.effort,
         source:routeSource,position:routes.indexOf(candidate),previousResponse:lastPrimary}:undefined;
       const context=buildContext({job:subscriptionReader?{...contextJob,subscriptionReader}:contextJob,evidenceSystem,restrictedContext:privateResults,
         // The observation contains private operational metadata. Routes that
         // are not admitted for personal evidence retain their ordinary clean context.
         cognitiveSnapshot:allowedInference(candidateRoute,true,privateResults,privateRoutes)?cognitiveSnapshot:undefined,
         cognitiveExpected:!!io.cognitiveSnapshot&&allowedInference(candidateRoute,true,privateResults,privateRoutes),
         cognitiveReader:{provider:candidateRoute,...(subscriptionReader?{requestedEffort:candidate.effort}:{}),...(candidate.model?{requestedModel:candidate.model}:{})},
         iteration,events,decisions,receipts,
         history:privateResults?history:history.filter(row=>!row.providerRestricted),
         memories:privateResults?memories:memories.filter(row=>!row.providerRestricted),system,
         candidate:capacity?{...candidate,contextBytes:capacity}:candidate,
         serializeRequest,progress:{...progress.view(),
           workingNote:workingNotePrivate&&!privateResults?undefined:workingNote}});
       const {encoded,inputBytes,maxRequestBytes,omitted}=context;
       await mark(io,"context",{...request,inputBytes,maxRequestBytes,evidenceCeiling:context.evidenceCeiling,
         wireOverhead:context.wireOverhead,capacityLimited:context.capacityLimited,omitted,events:events.length,
         decisions:decisions.length,receipts:receipts.length,fidelity:context.fidelity,coverage:contextCoverage(encoded)});
       if(inputBytes>maxRequestBytes){
         await mark(io,"reject",{...request,reason:"context_capacity"});
         continue;
       }
       if(candidateRoute==="groq"&&(omitted.events||context.fidelity.inputReferences||context.fidelity.noteCoverage==="omitted")){
         await mark(io,"reject",{...request,reason:"context_capacity"});
         continue;
       }
       const external=1;
       const limit=boundary(1);
       if(limit)return yieldWork(limit);
       stats.modelAttempts++;
       stats.externalUnits+=external;
       let result;
       try{
         result=await withCallDeadline(segment,job.subscriptionOnly?inferenceDeadline+2*executionWindow.cleanup:42_000,signal=>model(env,io,{...candidate,iteration,input:serializeRequest(encoded)},system,encoded,signal));
         if(candidateRoute==="subscription")lastPrimary={requestedModel:candidate.model,requestedEffort:candidate.effort,
           modelConfirmed:result?.model===candidate.model,effortConfirmed:result?.effortConfirmed===true,
           status:result?.status??(result?.raw?200:502),usage:result?.usage,ms:result?.ms};
         if(candidateRoute!=="subscription"&&(!result?.status||result.status>=200&&result.status<300)&&
           (typeof result?.raw==="string"||result?.data?.choices?.[0]?.message?.tool_calls?.length||
            result?.data?.tool_calls?.length||result?.data?.candidates?.[0]?.content?.parts?.length)){
           const presentation=crypto.randomUUID();
           for(const row of result.exposures??memoryExposures(JSON.parse(encoded)))await journal(io,"recall",{iteration,presentation,...row});
         }
         custom(candidate,result);
       }catch(e){
         custom(candidate);
         providerDelay[candidateRoute]={reason:"transport_exception",at:Date.now()};
         providerRetryAt=Math.min(providerRetryAt,Date.now()+providerRetryDelay);
         await mark(io,"reject",{...request,reason:"exception",...fault(e)});
         await journal(io,"decision_rejected",{...request,reason:"provider",status:"rejected"});
         continue candidates;
       }
       if(["groq","subscription"].includes(candidateRoute)&&(result?.status===413||result?.errorCode==="context_length_exceeded"||result?.errorCode==="context_capacity"||result?.resource==="context_length_exceeded")){
         await mark(io,"reject",{...request,reason:"context_capacity",status:result.status??413});
         const smaller=modes.findIndex((other,index)=>index>modeIndex&&other==="json");
         if(mode!=="json"&&smaller>=0){
           modes.splice(smaller,1);
           modes.splice(modeIndex+1,0,"json");
           await mark(io,"format_fallback",{...request,nextMode:"json",reason:"context_capacity"});
           continue;
         }
         const currentCap=Math.min(context.maxRequestBytes,context.inputBytes);
         const fixed=new TextEncoder().encode(JSON.stringify(serializeRequest(""))).length;
         const reduced=fixed+Math.floor((currentCap-fixed)/2);
         if(reduced<currentCap){
           contextCaps.set(key,reduced);
           providerRetryAt=Math.min(providerRetryAt,Date.now()+firstContextRetryDelay);
         }
         continue;
       }
       if(result?.status===401&&Number.isSafeInteger(result.retryAt)&&result.retryAt>Date.now()){
         providerRetryAt=Math.min(providerRetryAt,result.retryAt);
         continue candidates;
       }
       if([401,403,429].includes(result?.status)){
         const retryAt=result.status===429?(Number.isFinite(futureRetry(result.retryAt))?result.retryAt:Date.now()+providerRetryDelay):Infinity;
         providerDelay[candidateRoute]={status:result.status,at:Date.now(),reason:result.resource??"provider_status",
           retryAt:Number.isFinite(retryAt)?retryAt:undefined};
         budgetRetryAt=Math.min(budgetRetryAt,retryAt);
         exhausted.set(key,retryAt);
         await mark(io,"reject",{...request,reason:"exhausted",status:result.status});
         await journal(io,"decision_rejected",{...request,reason:"quota",status:"rejected",providerStatus:result.status});
         continue candidates;
       }
       if(job.subscriptionOnly&&result?.status===422&&result.resource==="subscription_model_effort_unavailable"){
         // A withdrawn catalog entry cannot be repaired by rewriting the prompt.
         // Keep the explicit order. If the entire list disappeared, expose the existing default.
         if(++unavailable===routes.length&&!routes.some(r=>r.model===defaultSubscription.model&&r.effort===defaultSubscription.effort)){
           routes.push(defaultSubscription);
           routeSource="configured_unavailable";
         }
         continue candidates;
       }
       if([400,415,422].includes(result?.status)){
         rememberRepair({reason:"provider_schema"},mode);
         stats.formatRejected++;
         await mark(io,"reject",{...request,reason:repair.reason,status:result.status});
         await journal(io,"decision_rejected",{...request,reason:repair.reason,status:"rejected",providerStatus:result.status});
         if(repair.count>=3){formatExhausted++;continue candidates;}
         continue;
       }
       if(failed(result)||(result?.raw==null&&result?.data==null)){
         if(result?.status===408||result?.status>=500&&result.status<=599){
           const retryAt=futureRetry(result.retryAt);
           providerDelay[candidateRoute]={status:result.status,at:Date.now(),reason:"provider_unavailable",
             retryAt:Number.isFinite(retryAt)?retryAt:undefined};
           providerRetryAt=Math.min(providerRetryAt,Number.isFinite(retryAt)?retryAt:Date.now()+providerRetryDelay);
         }
         await mark(io,"reject",{...request,reason:"empty",status:result?.status});
         await journal(io,"decision_rejected",{...request,reason:"provider",status:"rejected",providerStatus:result?.status});
         if((result?.status===408||result?.status>=500&&result.status<=599)&&verifiedFormats?.[mode]!==true){
           const alternative=modes.findIndex((other,index)=>index>modeIndex&&verifiedFormats?.[other]===true);
           if(alternative>=0){
             const [fallback]=modes.splice(alternative,1);
             modes.splice(modeIndex+1,0,fallback);
             preferredModes.set(key,fallback);
             await mark(io,"format_fallback",{...request,nextMode:fallback,reason:"provider_unavailable"});
             continue;
           }
         }
         continue candidates;
       }
       // Only recover an exact read of a Gmail notification offered to this model.
       // Mutations and unknown IDs always go through strict validation.
       const visible=new Set(context.visibleInputIds);
       const eventReadIds=new Map(job.messages?.filter(m=>m.kind==="gmail"&&typeof m.id==="string"&&
         m.inputId==="external:"+m.id&&visible.has(m.inputId)).map(m=>[m.id,m.inputId]));
       const decision=readDecision(mode,candidateRoute,result,eventReadIds,decisionReferences(encoded));
       route=candidateRoute;
       if(!decision.plan){
         rememberRepair(decision,mode);
         stats.formatRejected++;
         await mark(io,"reject",{...request,reason:repair.reason,issue:repair.issue,rejectedTool:repair.tool,
           rejectedOperation:repair.operation,diagnostic:repair.diagnostic,count:repair.count});
         await journal(io,"decision_rejected",{...request,reason:repair.reason,status:"rejected",...rejectionDetail(decision)});
         if(repair.count>=3){formatExhausted++;continue candidates;}
         continue;
       }
       plan=decision.plan;
       // Seal the complete pair, even if execution resumes on a different route.
       for(const action of plan.actions)if(action.action==="model"&&action.op==="select"){
         action.model??=candidate.model;
         action.effort??=candidate.effort;
       }
       repairStates.delete(key);
       delete providerDelay[candidateRoute];
       quietEligibleInputIds=plan.workingNote?[]:context.quietEligibleInputIds??[];
        // The authorized subscription context has already passed source selection.
        // On mixed routes the model may have seen material outside that grant.
        const subscriptionRaw=job.subscriptionRaw===true&&!privateResults&&!workingNotePrivate&&
          (job.subscriptionOnly&&candidateRoute==="subscription"||!workingNote&&
          events.every(event=>event.role==="owner")&&history.every(row=>row.role==="owner"&&!row.providerRestricted)&&
          !memories.length&&!decisions.length&&!receipts.length&&!job.openWork?.length&&
          !job.carry?.receipts.length&&!job.carry?.decisions.length&&!resume.progress);
       if(io.beginDecision&&!await committed(()=>io.beginDecision(iteration,route,plan.actions,context.visibleInputIds??[],quietEligibleInputIds,
         {again:plan.again,workingNote:plan.workingNote,privateNote:privateResults,privatePlan:privateResults,
           ...(subscriptionRaw?{subscriptionRaw:true}:{})}))){
         await mark(io,"stop",{iteration,reason:"decision_storage"});
         return finish("decision_error");
       }
       if(rejection)stats.formatRecovered++;
       preferredModes.set(key,mode);
       if(plan.workingNote!==undefined){
         workingNote=plan.workingNote||undefined;
         workingNotePrivate=!!workingNote&&privateResults;
         for(const receipt of receipts){
           if(receipt.action==="work"&&receipt.operation==="note"&&receipt.result?.workingNote){
             delete receipt.result;
             receipt.resultDetailOmitted=true;
           }
         }
       }
       stats[mode+"Decisions"]++;
       decisions.push({iteration,route,again:plan.again===true,
         actions:plan.actions.slice(0,24).map((args,index)=>({action:args.action,op:args.op,
           actionId:`${job.sequence}:${iteration}:${index}`,arguments:args})),
         omittedActions:Math.max(0,plan.actions.length-24)});
       await journal(io,"decision_accepted",{...request,route,dispatch:decision.dispatch,count:plan.actions.length,
         again:plan.again===true});
       await mark(io,"accepted",{...request,route,plan:decision.parsed,dispatch:decision.dispatch,ignored:[],
         canonicalizedEventReads:decision.canonicalizedEventReads});
       break candidates;
     }
   }
   if(!plan){
     if(job.subscriptionOnly&&(!job.subscriptionMode||privateResults))return finish("routes_unavailable","source_policy");
     // A ready route with a temporary failure can recover before another route's quota resets.
     if(segment&&providerRetryAt<budgetRetryAt)return yieldWork("provider_unavailable",providerRetryAt);
     if(segment&&Number.isFinite(budgetRetryAt))return yieldWork("provider_budget",budgetRetryAt);
     const reason=rejection||formatExhausted?"decision_error":"routes_unavailable";
     await mark(io,"stop",{iteration,reason});
     return finish(reason,formatExhausted||[...repairStates.values()].some(repair=>repair.count>=3)?"protocol":undefined);
   }
   const steps=resuming?.steps??plan.actions.map((action,index)=>({action,index}));
   const actionCount=resuming?.actionCount??plan.actions.filter(d=>d.action!=="none").length;
   quietInputIds=!plan.again&&plan.afterMs===undefined&&actionCount===0?quietEligibleInputIds:[];
   if(!await checkpoint())return finish("decision_error");
   for(const {action:d,index} of steps){
     const step={iteration,index};
     const actionId=`${job.sequence}:${iteration}:${step.index}`;
     if(!d||d.action==="none"){await mark(io,"ignored",{...step,entry:d});continue;}
     const hit=segment?progress.lookup(d):null;
     const external=hit?0:externalCost(d);
     const modelCost=d.action==="model"&&d.op!=="select"&&d.model!=="list"?(d.parallel?.length??1):0;
     // Yield to a fresh segment only if the group can actually fit in one.
     const oversize=segment&&modelCost>segment.limits.models;
     const limit=boundary(oversize?0:modelCost);
     if(limit)return yieldWork(limit);
     await mark(io,"tool_call",{...step,entry:d});
     if(Object.hasOwn(fields,d.action))stats[d.action]=(stats[d.action]||0)+1;
     const binding=d.action==="reply"?resolveReply(d,events):{};
     const {fresh,...args}=d;
     const effective=d.action==="reply"?{...args,chat_id:binding.chatId}:d.action==="observe"?d:args;
     const entry={...step,actionId,action:d.action,op:d.op??d.method,eventId:binding.target?.experienceId,
       causalId:binding.target?.experienceId??actionId};
     if(!binding.error)await journal(io,"action_attempt",entry);
     if(io.beginAction&&!await committed(()=>io.beginAction(actionId))){
       await mark(io,"stop",{...step,reason:"action_storage"});
       return finish("decision_error");
     }
     stats.externalUnits+=external;
     stats.actionAttempts++;
     if(!oversize)stats.modelAttempts+=modelCost;
     const control=["pause","listen","sleep"].includes(d.action);
     let result,original,receipt,error,thrown=false,ok=false,withheld;
     try{
       if(control){
         clockControl(d.action,d.minutes*60000,actionId,d.allowEarlyWake);
         result={allowEarlyWake:!pause,minutes:d.minutes};
       }else{
         const modelRoute=d.profile||d.origin||d.handle?"custom":d.provider;
         // Listing and exact source references carry no raw model-generated
         // payload. The Host reconstructs and proves the individual sources.
         const referencedSubscription=modelRoute==="subscription"&&(d.model==="list"||!!d.sourceIds||!!d.path||
           d.parallel?.every(item=>item.sourceIds||item.path));
         result=oversize?{error:"model_budget"}:binding.error?{error:binding.error}:job.subscriptionOnly&&d.action==="model"&&modelRoute!=="subscription"?{error:"subscription_only"}:d.action==="model"&&
           (referencedSubscription?!privateRoutes.has(modelRoute)&&d.model!=="list":
              !allowedInference(modelRoute,!!(d.input||d.context||d.system||d.question||d.parallel),privateResults,privateRoutes))?{error:"source_policy"}:
           hit?hit.result:await withCallDeadline(segment,d.action==="model"&&d.provider==="subscription"?inferenceDeadline+2*executionWindow.cleanup:d.action==="model"?42_000:executionWindow.tool,
             signal=>execute(env,io,effective,{sourceIds,subscriptionOnly:job.subscriptionOnly,restricted:privateResults,eventId:binding.target?.id,actionId:io.beginAction?actionId:undefined,signal}));
         if(result!=null&&(result.privateContext===true||workspaceTool(d,events,result)||d.action==="sql"&&result.privateContext!==false||d.action==="trace"||
           d.action==="work"&&((result.workExact||result.intentExact||result.item?.intent||result.item?.receipt)&&result.privateContext!==false||
             result.items?.some(row=>row.intent||row.receipt))||
           d.action==="experience"&&result.items?.some(row=>row.source?.providerRestricted)||
           d.action==="history"&&result.some?.(row=>row.providerRestricted)||
           d.action==="memory"&&(result.memory?.providerRestricted||result.memory?.sensitivity==="restricted"||
             result.matches?.some(row=>row.providerRestricted)||result.memories?.some(row=>row.providerRestricted||row.sensitivity==="restricted")))){
           // Seal inaccessible evidence for an authorized reader. Do not copy
           // it into a checkpoint, trace, cache or the next model request.
           if(job.subscriptionOnly){
             withheld=result;
             result=protectedReceipt(withheld,isObservation(d),success(d,withheld));
           }else privateResults=true;
         }
       }
       original=result;
       ok=control||(withheld!==undefined?result.contentWithheld===true:success(d,result));
       const status=result?.status??result?.value?.status;
       if(!ok&&isObservation(d)&&(status===429||ambiguousTransport(result?.error,status)||result?.uncertain||result?.value?.uncertain))result={...result,error:"read_unavailable",uncertain:false};
       if(ok&&d.action==="event"&&!isObservation(d)){
         for(const row of result.items??[result])applyDisposition(row);
       }
       receipt=workReceipt({actionId,...step},effective,result,ok,binding.target,!!binding.error);
       if(binding.target?.reply&&(ok||result?.sent>0||receipt.state==="uncertain"))
         binding.target.reply.state=receipt.state==="uncertain"?"uncertain":"served";
     }catch(e){
       error=e;
       thrown=true;
       ok=false;
       if(binding.target?.reply)binding.target.reply.state="uncertain";
       result=isObservation(d)?{error:"read_unavailable"}:{error:"unconfirmed",uncertain:true};
       receipt=workReceipt({actionId,...step},effective,result,false,binding.target);
     }
     if(hit)receipt.reused={ageMs:hit.ageMs};
     const {result:executionResult,attempted,delivered,...state}=receipt;
     const storedReceipt={...state,delivered:delivered?.text?.length<=1000?delivered:undefined,
       result:executionResult&&{ok:executionResult.ok,status:executionResult.status??executionResult.value?.status,
         id:executionResult.id,sent:executionResult.sent,revision:executionResult.revision,
         receiptCount:executionResult.receipts?.length,receipts:executionResult.receipts?.slice(0,8).map(({messageId,status})=>({messageId,status}))}};
     if(io.finishAction&&!await committed(()=>io.finishAction(actionId,JSON.stringify(storedReceipt),
       JSON.stringify({value:withheld??original,private:privateResults||withheld!==undefined})))){
       await mark(io,"stop",{...step,reason:"receipt_storage"});
       return finish("decision_error");
     }
     receipt.result=original;
     receipt.arguments=d;
     const material=ok&&result?.already!==true;
     const observed=await progress.record(effective,result,{ok:material&&!control,reused:!!hit,target:binding.target}).catch(()=>({kind:"none"}));
     receipt.observation=observed;
     receipts.push(receipt);
     lastReceipt=step;
     if(hit){stats.reusedReads++;await mark(io,"read_reused",{...step,ageMs:hit.ageMs});}
     if(["reused","unchanged"].includes(observed.kind))stats.repeatedReads++;
     if(observed.kind==="unavailable")stats.unavailableReads++;
     if(["changed","effect"].includes(observed.kind))iterationMaterial=true;
     if(!control&&!isObservation(d)&&(material||["uncertain","partial"].includes(receipt.state))){
       progress.invalidate();
       memories=undefined;
     }
     if(receipt.state==="partial")partial=true;
     if(receipt.state==="uncertain")uncertain=true;
     if(thrown){
       if(receipt.state!=="uncertain")failures++;
       await journal(io,"action_result",{...entry,status:receipt.state,reason:receipt.error});
       await mark(io,"tool_error",{...step,...fault(error),error:receipt.error});
     }else{
       if(ok&&!control&&result?.already!==true)acted=true;
       else{
         if(!ok&&!control&&receipt.state!=="uncertain")failures++;
         if(receipt.state!=="uncertain"&&(result?.sent>0||result?.notified===false))partial=true;
       }
       if(d.action==="model")custom(d,result);
       if(d.action==="memory"&&(result?.memory||result?.matches?.length||result?.memories?.length))stats.recalls++;
       if(d.action==="sql"&&/^\s*select\b[\s\S]*\bliving_memory\b/i.test(d.sql)&&(result?.rows??result)?.length)stats.recalls++;
       if(d.action==="worker"||d.action==="patch"){
         const status=result?.value?.status;
         if(["published","restored"].includes(status)){
           stats.changes++;
           if(d.name&&d.name!=="misslea-free-agent"&&status==="published")stats.programs++;
           if(d.bindings||d.migrations)stats.resources++;
         }
         if(status==="removed")stats.resources++;
       }
       if(d.action==="secret"&&result?.value?.status==="stored"&&d.op==="acquire")stats.connected++;
       if(d.action==="secret"&&result?.value?.status==="forgotten_locally")stats.disconnected++;
       if(d.action==="config"&&d.id==="models"||d.action==="model"&&d.op==="select"){
         preferredModes.clear();routes=undefined;
       }
       if(ok&&["remember","revise","memory"].includes(d.action)&&
           !["read","inspect"].includes(d.op)&&result?.id&&int(result.revision)){
         writes++;
         await journal(io,"memory_revision",{...entry,memoryId:result.id,revision:result.revision});
       }
       await journal(io,"action_result",{...entry,status:receipt.state,reason:receipt.error,
         selection:job.subscriptionOnly&&(d.action==="model"&&d.op==="select"||d.action==="config"&&d.id==="models"&&d.op!=="get")?
           result?.data??result?.value:undefined,
         providerStatus:result?.status??result?.value?.status,sent:result?.sent,memoryId:result?.id,revision:result?.revision});
       if(control)await mark(io,"control",{...step,...result});
       else await mark(io,"tool_result",{...step,ok,observation:observed,receipt:{action:d.action,result,eventId:binding.target?.id,
         state:receipt.state,delivered:receipt.delivered}});
     }
     if(!await checkpoint())return finish("decision_error");
   }
   if(resuming&&Number.isFinite(plan.afterMs)&&plan.afterMs>=0)clockControl("legacy",plan.afterMs,null);
   completedIteration=iteration;
   completedPlan=plan.again!==true;
   resuming=null;
   progress.finishIteration({material:iterationMaterial});
   if(iterationMaterial)repairStates.clear();
   if(!await checkpoint())return finish("decision_error");
   await mark(io,plan.again===true?"repeat":"stop",{iteration,reason:plan.again===true?"again":"plan_complete",afterMs,listen,pause,acted,writes});
   if(completedPlan)break;
 }
 return terminal();
}
export default class MissLea extends WorkerEntrypoint{
 async executionVersion(){return executionVersion;}
 async checkRouting(){
   return probeWakePolicy();
 }
 async onEvent(e){
   try{
     const response=await broker(this.env,{action:"config",op:"get",id:"wake"});
     if(response?.error||!Object.hasOwn(response??{},"value"))return {wake:false,reason:"policy_unavailable"};
     return evaluateWakePolicy(e,response.value);
   }catch{return {wake:false,reason:"policy_unavailable"};}
 }
 async wake(job,io){return think(this.env,io,job);}
 async verifyTools(phase,io){return verifyTools(phase,action=>execute(this.env,io,action));}
 async check(io){
   const info=await execute(this.env,io,{action:"inventory"});
   const db=io.memoryHealth?await io.memoryHealth():await this.env.MEMORY_DB.prepare("SELECT count(*) AS n FROM living_memory").first();
   const {plan}=decode('{"actions":[],"again":false}');
   const promptDigest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(instruction("json")))),
     byte=>byte.toString(16).padStart(2,"0")).join("");
   const journalCheck=await execute(this.env,io,{action:"journal",op:"list"}).catch(()=>null);
   return {vault:!!info.value,db:db===true||Number.isInteger(db?.n),rpc:await io.ping(),
     decisionContract:plan?.actions.length===0&&plan?.again===false,executionVersion,promptDigest,
     identityOpening:instruction("json").split("\n",1)[0]==="You are Miss Lea. Decisions about your goals and actions are yours.",
     contextFidelity:checkContextFidelity(),journalReady:Array.isArray(journalCheck?.entries)};
 }
}
