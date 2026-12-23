import {recentExperience} from "./experience.mjs";
import {defaultGemma as gemmaModel,groqModels,infer,privateInferenceRoutes,subscriptionOnly} from "./llm-router.mjs";
import {executionWindow,inferenceDeadline,astraOwnerInput,partitionSubscriptionInputs,autonomousDue,hasLocalSubscription,historicalSubscriptionInput,localAstraWake,localSubscriptionCall,subscriptionEvidence,subscriptionProvider,subscriptionSources} from "./astra-route.mjs";
import {benchmarkAdmission} from "./benchmark-admission.mjs";
export {infer} from "./llm-router.mjs";
import {archive,traceName,setupArchive,purge,append,readArchive,reader,recorder,scrub,derivePrivateKey} from "./trace.mjs";
import {enqueue,publish} from "./publish.mjs";
import {snapshot,setup,metrics,memory,reading} from "./observatory.mjs";
import {requestBody,memoryExposures,contextCoverage} from "./context-builder.mjs";
import {projectCognitiveView} from "./cognitive-view.mjs";
import {runtimeCognitiveSnapshot} from "./cognitive-sources.mjs";
import {deliveredWorld,inspectWorld,recordWorld,sourceStatus,worldAction} from "./world.mjs";
import {feedKeys,profileKey,refreshFeeds} from "./world-feeds.mjs";
import {selectPage} from "./read-interface.mjs";
import {inferenceScopes,inferenceSecrets,protectInference,workspaceEvent} from "./inference-policy.mjs";
import {decisionProbe} from "./decision-protocol.mjs";
import {cognition,setupExperience,journalEvent,flushExperience,readExperience,initialRetention} from "./experience.mjs";
import {contextRecall,recallOpportunity,searchMemory,memoryAction} from "./living-memory.mjs";
import {Dreaming,commitDream} from "./dreaming.mjs";
import {setupLifecycle,claimInputs,classifyPriorInputs,recoverInterrupted,recoverSegment,finishInputScope,finishLifecycle,recoveryDelay,lifecycleCounts,
 persistDecision,startAction,completeAction,settleInput,lastWork,inspectWork,recoverAuditedInputs,retireLifecycle,
 sealIntents,readSealedIntent,openIntent,readInput,readWaitingTelegram,sealCheckpoint,persistCheckpoint,resumeExecution,
 sealWorkingNote,readWorkingNote,workingNotePage,unseenWakeInputs,handoffLifetime,inputLifetime,inputView,sealResult,openResult,readSealedResult,pageWork,
 openIntentJson,expandWork,claimDelivery,switchExecutionScope,supersedeScope} from "./lifecycle.mjs";
import {defaultWakeMs as idle,claimWakeClock,rearmLegacyWait,claimWakeRouteRetries,discardDequeuedWakeRoutes,expectedWakeAlarm,finishWakeRouteRetry,finishWakeSchedule,
 isDirectTelegramMessage,pruneWakeIngress,queueWakeRouteRetry,resolveWakeRoute,routeAcceptedWake,saveWakeIngress,scheduleWake,
 setupWakeIngress,takeWakeTrigger,wakeIngress,wakeRouteRetryAt} from "./wake-policy.mjs";
import {accountCloudflareInference,gemmaNeurons,reserveCloudflareInference} from "./inference-budget.mjs";
import {DurableObject,RpcTarget,WorkerEntrypoint} from "cloudflare:workers";
import {migrationAuthority,migrationCommit,migrationFreeze,migrationHandoff,migrationRecordAuthority,migrationRestore,migrationSnapshot,migrationStatus,migrationThaw,migrationWork,portableControl} from "./state-migration.mjs";
import {bridgeRequest,bufferIngress,claimIngress,ackIngress,drainRelay,ingressQueue} from "./migration-bridge.mjs";
export {Dreaming};

const instance="first-goal-free-v1",key="demo-v1-state";
const dialogRestricted="CASE WHEN role='lea' THEN coalesce(dialog_provenance.restricted,1) WHEN role='owner' THEN coalesce(dialog_provenance.restricted,0) ELSE 1 END";
const dialogPeer=`coalesce(json_extract(updates.payload,'$.message.chat.id'),json_extract(updates.payload,'$.business_message.chat.id'),
 json_extract(updates.payload,'$.edited_message.chat.id'),json_extract(updates.payload,'$.edited_business_message.chat.id'),
 json_extract(updates.payload,'$.callback_query.message.chat.id'),wake_replies.chat_id)`;
const formatKey="core-decision-formats-v1";
const intentKey=env=>derivePrivateKey(env.DEMO_ADMIN_TOKEN,"misslea-execution-intents-v1","ledger/aes-v1");
const mailDefault=120000;
const watchdogMs=executionWindow.watchdog;
const segmentLimits={milliseconds:watchdogMs-2*executionWindow.cleanup-executionWindow.tool};
const firstSegmentDelay=1500;
const maxSegmentDelay=300000;
const dayMs=86400000;
const segmentTimedOut=Symbol("segment_watchdog");
const bytes=new TextEncoder();
// Optional owner-local readings must not delay the foreground decision when
// a database or auxiliary runtime object is unavailable. No provider request
// or external observation is made by these sampling functions.
async function localReading(read){
 let timer;
 try{return await Promise.race([
   Promise.resolve().then(read).catch(()=>null),
   new Promise(resolve=>{timer=setTimeout(()=>resolve(null),250);})
 ]);}
 finally{clearTimeout(timer);}
}
function estimateGemma(input){
 const requested=input?.max_completion_tokens??input?.max_tokens;
 const cap=Number.isSafeInteger(requested)&&requested>0?Math.min(requested,32768):4096;
 return gemmaNeurons(Math.ceil(bytes.encode(JSON.stringify(input)).length/2),cap);
}
const addCounters=(a={},b={})=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])]
 .map(k=>[k,(Number.isSafeInteger(a[k])?a[k]:0)+(Number.isSafeInteger(b[k])?b[k]:0)]));
function captureUsage(usage,stats){
 return {...addCounters(usage,stats),calls:addCounters(usage?.calls,stats.calls)};
}
const liveSegment=(state,sequence,token)=>!!sequence&&state?.pending?.sequence===sequence&&
 (token===undefined||state.pending.token===token&&state.pending.running===true);
const providerWait=reason=>["provider_budget","provider_unavailable"].includes(reason);
const scopeTime=(pending,scope)=>pending.scopeTimes?.[scope.id]??0;
const emptyScope={id:"background",messages:[]};

function conversationFor(messages,scope){
 const first=messages[0];
 if(!first)return null;
 const chats=messages.map(({update})=>(update?.message??update?.business_message??update?.edited_message??
   update?.edited_business_message??update?.callback_query?.message)?.chat?.id);
 if(Number.isSafeInteger(chats[0])&&messages.every((message,index)=>(message.source??"telegram")==="telegram"&&chats[index]===chats[0]))
   return "peer:telegram:"+chats[0];
 const thread=first.data?.thread;
 if(workspaceEvent(first)&&typeof thread==="string"&&thread&&messages.every(message=>message.kind===first.kind&&message.data?.thread===thread))
   return first.kind+":thread:"+thread;
 return scope;
}

function chooseInferenceScope(sql,pending,messages,now,resuming){
 const scopes=inferenceScopes(messages),previous=pending.scope;
 if(resuming&&!pending.scoped){
   // Before scopes existed, an accepted action must keep its original lease.
   const visible=new Set(sql.exec("SELECT id FROM execution_inputs WHERE lease=? AND visible>0",pending.sequence).toArray().map(row=>row.id));
   const original=messages.filter(message=>visible.has(message.inputId));
   const accepted=sql.exec("SELECT 1 FROM execution_decisions WHERE wake=? LIMIT 1",pending.sequence).toArray().length>0;
   const legacy=accepted?{id:"legacy",messages:original.length?original:messages}:
     scopes.find(scope=>scope.messages.some(workspaceEvent))??scopes[0]??emptyScope;
   if(accepted){
     pending.legacyIds=legacy.messages.map(message=>message.inputId);
     const ids=new Set(legacy.messages.map(message=>message.inputId));
     for(const scope of scopes)scope.messages=scope.messages.filter(message=>!ids.has(message.inputId));
     scopes.splice(0,scopes.length,legacy,...scopes.filter(scope=>scope.messages.length));
   }else if(!scopes.length)scopes.push(legacy);
   pending.scope=legacy.id;
   pending.scopeIds=legacy.messages.map(message=>message.inputId);
   const due=pending.previousSegment?.resumeAt;
   if(!accepted&&scopes.length>1&&providerWait(pending.previousSegment?.reason)&&due>now)
     pending.scopeTimes={...pending.scopeTimes,[legacy.id]:due};
 }
 pending.scoped=true;
 if(previous==="legacy"&&pending.legacyIds){
   const ids=new Set(pending.legacyIds);
   for(const scope of scopes)scope.messages=scope.messages.filter(message=>!ids.has(message.inputId));
   scopes.splice(0,scopes.length,{id:"legacy",messages:messages.filter(message=>ids.has(message.inputId))},
     ...scopes.filter(scope=>scope.messages.length));
 }
 for(const [id,members] of Object.entries(pending.scopeMembers??{})){
   const scope=scopes.find(scope=>scope.messages.some(message=>members.includes(message.inputId)));
   if(scope)scope.id=id;
 }
 if(pending.scope){
   const active=scopes.find(scope=>scope.id===pending.scope||
     scope.messages.some(event=>pending.scopeIds?.includes(event.inputId)));
   if(active)active.id=pending.scope;
   else scopes.unshift({id:pending.scope,messages:[]});
 }
 if(!scopes.length)scopes.push(emptyScope);
 const ready=scopes.filter(scope=>scopeTime(pending,scope)<=now);
 const active=ready.find(scope=>scope.id===pending.scope);
 const selected=active??ready[0];
 if(!selected)return {due:Math.min(...scopes.map(scope=>scopeTime(pending,scope)))};
 switchExecutionScope(sql,pending.sequence,pending.scope,selected.id);
 pending.scope=selected.id;
 pending.scopeIds=selected.messages.map(message=>message.inputId);
 if(scopes.length>1)pending.scopeMembers=Object.fromEntries(scopes.map(scope=>[scope.id,scope.messages.map(message=>message.inputId)]));
 const others=scopes.filter(scope=>scope.id!==selected.id);
 return {selected,otherAt:others.length?Math.min(...others.map(scope=>scopeTime(pending,scope))):null};
}
function rememberWakeInput(state,source,id){
 state.wakeEventIds=[...new Set([...(state.wakeEventIds??[]),source+":"+String(id)])];
}
function executionWatchdog(){
 let timer,expire;
 const timeout=new Promise(resolve=>{expire=resolve;});
 return {timeout,clear:()=>clearTimeout(timer),arm(due){
   if(!Number.isSafeInteger(due))return;
   clearTimeout(timer);
   timer=setTimeout(()=>expire(segmentTimedOut),Math.max(1,due-Date.now()));
 }};
}
const executionCode=r=>["no_action","acted","unrecognized","decision_error","execution_error","partial_failure","uncertain","listening","self_scheduled","agent_pause","routes_unavailable"].includes(r?.code)?r.code:"wake_failed";
const json=(v,status=200)=>Response.json(v,{status,headers:{"cache-control":"no-store"}});
function matches(a,b){
 if(!a||!b||a.length!==b.length)return false;
 let x=0;
 for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);
 return !x;
}
export function event(update,owner){
 if(!Number.isSafeInteger(update?.update_id)||!owner)return null;
 const m=update.message;
 const trusted=m?.chat?.type==="private"&&m.from?.is_bot===false&&String(m.from.id)===owner&&String(m.chat.id)===owner;
 const value=m?.text??m?.caption;
 const text=trusted&&typeof value==="string"?(value.startsWith("/demo ")?value.slice(6):value):JSON.stringify(update);
 return {id:update.update_id,text,role:trusted?"owner":"telegram",update};
}
export function* chunks(text){
 let part="";
 for(const c of text){
   if(part.length+c.length>4096){yield part;part="";}
   part+=c;
 }
 if(part)yield part;
}
const webhook="https://misslea-first-demo.misslea931.workers.dev/telegram";
function binary(bytes){
 let str="";
 for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(str);
}
export async function telegram(env,method,body={},files=[]){
 if(typeof method!=="string"||!(/^[a-zA-Z][a-zA-Z0-9]*$/).test(method))return {ok:false,error:"method"};
 const key=method.toLowerCase();
 if(key==="download"){
   const path=body.file_path;
   if(typeof path!=="string"||!/^[a-zA-Z0-9._/-]+$/.test(path)||path.split("/").includes(".."))return {ok:false};
   const r=await fetch("https://api.telegram.org/file/bot"+env.TELEGRAM_BOT_TOKEN+"/"+path,{redirect:"manual"});
   return {ok:r.ok,status:r.status,base64:r.ok?binary(new Uint8Array(await r.arrayBuffer())):undefined};
 }
 if(key==="setwebhook"&&body.url===webhook)body={...body,secret_token:env.TELEGRAM_WEBHOOK_SECRET};
 let form;
 if(files.length){
   form=new FormData();
   for(const [k,v] of Object.entries(body))form.set(k,typeof v==="string"?v:JSON.stringify(v));
   for(const f of files)form.set(f.field,new Blob([Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0))],{type:f.type}),f.name);
 }

 const r=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/"+method,{
   method:"POST",headers:form?{}:{"content-type":"application/json"},body:form??JSON.stringify(body),redirect:"manual"});
 const raw=await r.text();
 if([env.TELEGRAM_BOT_TOKEN,env.TELEGRAM_WEBHOOK_SECRET].some(v=>v&&raw.includes(v)))return {ok:false,error:"redacted"};
 if(!r.ok)return {ok:false,status:r.status,retryAfter:r.headers.get("retry-after")};
 return JSON.parse(raw);
}
async function sendPart(env,text){
 return telegram(env,"sendMessage",{chat_id:env.TELEGRAM_OWNER_ID,text,link_preview_options:{is_disabled:true}});
}
// RPC grants methods, never an environment or a credential.
class Channel extends RpcTarget{
 #host;#sequence;#token;#key;#watch;#scope;#inputIds;#workspace;#privatePlan;#conversation;#subscriptionMode;#subscriptionRaw;#subscriptionRawPlan;
 #note;#actionId;
 constructor(host,sequence,note=()=>{},token,watch,job){
   super();this.#host=host;this.#sequence=sequence;this.#note=note;this.#token=token;
   this.#watch=watch;
   this.#scope=job?.scope;
   this.#conversation=job?.conversation;
   this.#inputIds=job?new Set(job.messages.map(message=>message.inputId)):undefined;
   this.#workspace=job?.messages.some(workspaceEvent);
   this.#subscriptionMode=job?.subscriptionMode;
   this.#subscriptionRaw=job?.subscriptionRaw===true;
   this.#privatePlan=this.#workspace||job?.resume?.pendingPlan?.privatePlan===true;
   this.#subscriptionRawPlan=!this.#privatePlan&&job?.resume?.pendingPlan?.subscriptionRaw===true;
 }
 #intentKey(){return this.#key??=intentKey(this.#host.env);}
 #execute(run){return this.#host.execution(this.#sequence,run,this.#token);}
 async beginSegment(){
   const due=await this.#host.beginExecutionSegment(this.#sequence,this.#token);
   if(!due)return false;
   this.#watch?.arm(due);
   return true;
 }
 async segmentStatus(){return this.#host.executionSegmentStatus(this.#sequence,this.#token);}
 async checkpoint(encoded){
   if(typeof encoded!=="string"||!await this.#host.channelActive(this.#sequence,this.#token))return false;
   const blob=await sealCheckpoint(await this.#intentKey(),this.#sequence,encoded);
   return !!blob&&await this.#execute(sql=>persistCheckpoint(sql,this.#sequence,blob,Date.now()));
 }
 traceEvent(kind,data){this.#note("agent",{kind,data},kind==="tool_call"||kind==="iteration");}
 async readTrace(wake,offset=0){
   const state=await this.#host.ctx.storage.get(key);
   if(!liveSegment(state,this.#sequence,this.#token)||!Number.isSafeInteger(wake)||wake<1||wake>state.wakes||!Number.isSafeInteger(offset)||offset<0)return {error:"trace_range"};
   if(wake===state.wakes)await this.#note.drain?.();
   let cursor=0,skip=offset,trace;
   do{
     trace=await archive(this.#host.env).traceRead(wake,cursor);
     if(!trace?.events)return {error:"trace_unavailable"};
     if(skip<trace.events.length||trace.nextCursor==null)break;
     skip-=trace.events.length;cursor=trace.nextCursor;
   }while(true);
   // The private trace can contain other people's data. Expose lifecycle metadata only.
   const events=trace.events.slice(skip,skip+50).map(({kind,at,data})=>({kind,at,
     ...(kind==="agent"?{step:data?.kind}:{}),...(kind==="finish"?{code:data?.code}:{})}));
   const next=offset+events.length;
   this.#note("trace_read",{wake,offset,count:events.length},true);
   return {wake,complete:trace.complete,asOf:Date.now(),events,nextOffset:skip+events.length<trace.events.length||trace.nextCursor!=null?next:null};
 }
 stats={calls:{gemma:0,gemini:0,otherCF:0,otherGoogle:0,groq:0},tokens:0,reported:0,sent:0};
 cognitiveSnapshot(restrictedContext=false){
   return this.#host.cognitiveSnapshot(this.#sequence,this.#token,this.#subscriptionMode,this.#workspace,
     this.#privatePlan===true||restrictedContext===true);
 }
 async observe(fresh=false,restrictedContext=false,options={}){
   const metrics=await this.#host.observe(fresh===true);
   // The existing Observatory keeps its original timestamp and API. The
   // cognitive view has its own current observation time and live lease.
   try{
     const current=await this.cognitiveSnapshot(restrictedContext===true);
     const cognitiveView=current&&projectCognitiveView(current,{budget:options.budget??Number.MAX_SAFE_INTEGER,facet:options.facet});
     if(cognitiveView)return {...metrics,cognitiveView};
   }catch{}
   return metrics;
 }
 async help(d){
   if(!await this.#host.reserve(this.#sequence,"help",this.#token))return {error:"expired"};
   return this.#host.help(d);
 }
 async runtime(d){
   const result=await this.#host.runtime(this.#sequence,d,this.#token);
   if(d?.op==="set"&&d.retryMs!==undefined&&!result?.error){
     const status=await this.segmentStatus();
     if(status.active&&status.opted)this.#watch?.arm(status.expires);
   }
   return result;
 }
 ping(){return true;}
 ownerContact(){
   const address=this.#host.env.OWNER_CONTACT_EMAIL;
   const email=typeof address==="string"&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)?
     {address,verified:true,status:"owner_confirmed"}:{verified:false,status:"unconfigured"};
   return {telegram:{recipient:"owner",verified:/^\d+$/.test(String(this.#host.env.TELEGRAM_OWNER_ID??""))},email};
 }
 memoryHealth(){return this.#host.memoryHealth();}
 contextHistory(before,limit){return this.#host.contextHistory(before,limit,this.#conversation,this.#inputIds?[...this.#inputIds]:[]);}
 contextMemory(query,limit,options){return this.#host.contextMemory(query,limit,options);}
 async experience(filters){return this.#host.channelExperience(this.#sequence,filters,this.#token);}
 async world(d){
   if(this.#workspace||this.#privatePlan)return {error:"source_policy"};
   return this.#host.channelWorld(this.#sequence,this.#token,this.#subscriptionMode,d);
 }
 async experienceEvent(kind,data){return this.#host.channelEvent(this.#sequence,kind,data,this.#token);}
 async memoryAction(d,options){return this.#host.channelMemory(this.#sequence,d,{...options,restricted:this.#workspace||options?.restricted},this.#token);}
 async memorySql(statement,args,offset,limit){return this.#host.channelSql(this.#sequence,statement,args,this.#token,offset,limit);}
 async beginDecision(iteration,route,actions,visibleIds,quietIds,controls){
   if(!Array.isArray(actions)||!await this.#host.channelActive(this.#sequence,this.#token))return false;
   const restricted=this.#workspace||controls?.privatePlan===true;
   const sealed=actions.some(action=>action?.action!=="none")?
     await sealIntents(await this.#intentKey(),this.#sequence,iteration,actions):undefined;
   const note=typeof controls?.workingNote==="string"?
     await sealWorkingNote(await this.#intentKey(),controls.workingNote,restricted||controls.privateNote===true):undefined;
   if(note===null)return false;
   this.#privatePlan=restricted;
   this.#subscriptionRawPlan=!restricted&&controls?.subscriptionRaw===true;
   return this.#execute(sql=>persistDecision(sql,this.#host.env,this.#sequence,iteration,route,actions,visibleIds,
     Date.now(),quietIds,sealed,controls&&{...controls,privatePlan:this.#privatePlan},note,this.#scope,this.#conversation));
 }
 async beginAction(id){
   const started=await this.#execute(sql=>startAction(sql,this.#sequence,id,Date.now()));
   this.#actionId=started?id:undefined;
   return started;
 }
 async finishAction(id,encoded,exact){
   if(typeof encoded!=="string")return false;
   let receipt;
   try{receipt=JSON.parse(encoded);}catch{return false;}
   const noteRead=receipt?.action==="work"&&receipt.operation==="note";
   const sealed=!noteRead&&typeof exact==="string"?await sealResult(await this.#intentKey(),id,exact):undefined;
   return this.#execute(sql=>completeAction(sql,this.#host.env,this.#sequence,id,receipt,Date.now(),sealed));
 }
 async settleEvent(d){
   return this.#host.channelEventDisposition(this.#sequence,this.#token,this.#conversation,this.#scope,
     this.#inputIds?[...this.#inputIds]:[],d);
 }
 async readEvent(d){
   const page=await this.#execute(sql=>{
     const current=this.#inputIds?.has(d?.id),row=this.#host.relatedInput(this.#conversation,this.#scope,d?.id);
     if(!current&&!row)return {error:"event_not_current"};
     return readInput(sql,this.#sequence,d?.id,d?.offset,Date.now(),!!row);
   });
   if(!page)return {error:"expired"};
   if(page.error)return page;
   const {id,...eventExact}=page;
   const related=this.#host.relatedInput(this.#conversation,this.#scope,id);
   return {id,eventExact,...(related?.restricted?{privateContext:true}:{})};
 }
 async executionWork(d){
   if(d?.op==="note"){
     if(!await this.#host.channelActive(this.#sequence,this.#token))return {error:"expired"};
     const note=await readWorkingNote(this.#host.sql,await this.#intentKey());
     if(!await this.#host.channelActive(this.#sequence,this.#token))return {error:"expired"};
     if(note?.private&&!this.#privatePlan&&!this.#workspace)return {error:"source_policy"};
     return workingNotePage(note,d.offset);
   }
   const view=await this.#execute(sql=>{
     const result=inspectWork(sql,this.#sequence,d,Date.now(),this.#conversation);
     const sealed=d?.op==="read"&&result.item?readSealedIntent(sql,this.#sequence,d.id):null;
     const sealedResult=d?.op==="read"&&result.item?readSealedResult(sql,this.#sequence,d.id):null;
     const origin=result.item&&sql.exec("SELECT restricted FROM execution_decision_contexts WHERE wake=? AND iteration=?",
       result.item.wake,result.item.iteration).toArray()[0];
     return {result,sealed,sealedResult,privateIntent:origin?.restricted!==0};
   });
   if(!view)return {error:"expired"};
   if(!view.sealed&&!view.sealedResult)return view.result;
   try{
     const key=await this.#intentKey();
     if(view.sealedResult||!["planned","staged"].includes(view.result.item.state)){
       const content=view.sealedResult?JSON.parse(await openResult(key,d.id,view.sealedResult)):null;
       const original=view.sealed?JSON.parse(await openIntentJson(key,d.id,view.sealed)):undefined;
       const page=pageWork(JSON.stringify({arguments:original,result:content?.value}),d.offset);
       if(!await this.#host.channelActive(this.#sequence,this.#token))return {error:"expired"};
       return page.error?page:{workExact:page,privateContext:view.privateIntent||content?.private!==false,...view.result};
     }
     const intentExact=await openIntent(key,d.id,view.sealed,d.offset);
     if(!await this.#host.channelActive(this.#sequence,this.#token))return {error:"expired"};
     if(intentExact.error)return intentExact;
     return {intentExact,privateContext:view.privateIntent,...view.result};
   }catch{return {error:"intent_unavailable"};}
 }
 async telegram(method,body,files){
   if(!await this.#host.reserve(this.#sequence,"telegram",this.#token))return {ok:false};
   try{
     const r=await telegram(this.#host.env,method,body,files);
     if(r.ok&&/^send/i.test(method))for(const m of [].concat(r.result||[])){
       if(!m?.message_id||!Number.isSafeInteger(m.chat?.id))continue;
       this.stats.sent++;
       try{this.#host.sql.exec("INSERT INTO obs_sent VALUES(?,?)",Date.now(),m.chat.id);}catch{}
       this.#host.journal("telegram_delivery",{wake:this.#sequence,origin:"telegram",status:"confirmed",
         messageId:m.message_id,parts:1,material:false,eligible:true,mode:"send"});
     }
     return r;
   }catch{return {ok:false,uncertain:true};}
 }
 async subscriptionCapacity(model){
   if(!subscriptionOnly(this.#host.env)||this.#workspace||
      !await this.#host.subscriptionAdmission(this.#sequence,this.#token,this.#subscriptionMode))return null;
   const result=await localSubscriptionCall(this.#host.env,this.#subscriptionMode,{model:"list",cached:true},AbortSignal.timeout(executionWindow.cleanup));
   // Conservative one-byte-per-token packing estimate. A reported wire limit takes precedence.
   return result.data?.models?.find(row=>row.model===model)?.inputTokens??null;
 }
 async #renewSubscription(raw,count=1){
   const due=await this.#host.reserveSubscription(this.#sequence,this.#token,this.#subscriptionMode,raw,count);
   if(due)this.#watch?.arm(due);
   return !!due;
 }
 #record(purpose,request,result,meta){
   const data=cognition(purpose,request,result);
   this.#host.journal("cognition",{...data,...meta,wake:this.#sequence,origin:"host"});
   this.#note("response",{...data,...meta,model:request.model,effort:request.effort,
     status:data.providerStatus,usage:result.usage,resource:result.resource},true);
   if(Number.isSafeInteger(result.usage)){this.stats.tokens+=result.usage;this.stats.reported++;}
 }
 async subscriptionDecision(model,effort,system,context,iteration){
   if(!subscriptionOnly(this.#host.env)||this.#workspace||!await this.#renewSubscription(false))return {status:403,resource:"subscription_not_admitted"};
   const known=inferenceSecrets(this.#host.env);
   const request={model,effort,system:protectInference(system,known),context:protectInference(context,known)};
   const requestBytes=bytes.encode(request.system).byteLength+bytes.encode(request.context).byteLength;
   const result=await localSubscriptionCall(this.#host.env,this.#subscriptionMode,request,AbortSignal.timeout(inferenceDeadline+executionWindow.cleanup));
   if(!await this.#host.subscriptionAdmission(this.#sequence,this.#token,this.#subscriptionMode))return {status:403,resource:"subscription_expired"};
   this.stats.calls.subscription=(this.stats.calls.subscription??0)+1;
   const presentation=crypto.randomUUID();
   this.#record("primary",request,result,{iteration,requestBytes,presentation});
   if(typeof result.raw==="string"&&result.model===model){
     try{
       const delivered=JSON.parse(request.context);
       const exposed=memoryExposures(delivered);
       for(const entry of exposed)this.#host.journal("recall",{wake:this.#sequence,iteration,origin:"host",presentation,...entry});
       this.#note("exposure",{iteration,presentation,coverage:contextCoverage(request.context),
         forms:exposed.map(({via,form,characters})=>({via,form,characters}))},true);
       const cards=deliveredWorld(request.context);
       if(cards.length)await this.#host.presented(this.#sequence,this.#token,this.#subscriptionMode,iteration,cards,presentation);
     }catch{this.#note("world_receipt_unavailable",{iteration},true);}
   }
   return result;
 }
 #admitted(raw){
   return this.#subscriptionMode&&!this.#workspace&&this.#host.subscriptionAdmission(this.#sequence,this.#token,this.#subscriptionMode,raw);
 }
 async #rawAllowed(){
   return this.#subscriptionRaw&&this.#subscriptionRawPlan===true&&this.#privatePlan===false&&await this.#admitted(true);
 }
 async subscriptionModel(model,effort,system,context,references){
   if(model!=="list")return this.#consult([{model,effort,system,context,references}],false);
   if(!await this.#admitted(false))return {data:{available:false,models:[]}};
   const result=await localSubscriptionCall(this.#host.env,this.#subscriptionMode,{model},AbortSignal.timeout(inferenceDeadline+executionWindow.cleanup));
   if(!await this.#admitted(false))return {status:403,resource:"subscription_expired"};
   if(result.data){
     const page=this.#host.subscriptionOwnerPage(references?.offset??0);
     const sources=subscriptionSources(page.items,this.#host.env.TELEGRAM_OWNER_ID,this.#host.env.DEMO_SOURCE_SHA);
     sources.nextOffset=page.nextOffset;
     result.data.sources={...sources,currentOwnerInputIds:sources.ownerInputIds.filter(id=>this.#inputIds?.has(id)),rawContext:await this.#rawAllowed()};
   }
   return result;
 }
 async subscriptionParallel(queries){return this.#consult(queries,true);}
 async #consult(queries,group){
   if(!Array.isArray(queries)||!queries.length||!await this.#admitted(false))return {status:403,resource:"subscription_not_admitted"};
   const rawAllowed=await this.#rawAllowed(),known=inferenceSecrets(this.#host.env);
   const results=[];
   const prepared=await Promise.all(queries.map(async(query,index)=>{
     let {model,effort,system,context,references}=query,sourceReceipt;
     if(!references&&!rawAllowed||references&&(system||context)){
       results[index]={status:403,resource:"subscription_evidence_required"};return;
     }
     if(references){
       const selected=await subscriptionEvidence(references,this.#host.subscriptionOwnerInputs(references.sourceIds??[]),this.#host.env.TELEGRAM_OWNER_ID,
         this.#host.env.DEMO_SOURCE_SHA,(url,init)=>fetch(url,init),AbortSignal.timeout(8_000));
       if(!selected){results[index]={status:403,resource:"subscription_source_not_admitted"};return;}
       ({system,context,sourceReceipt}=selected);
     }
     return {index,sourceReceipt,request:{model,effort,system:protectInference(system,known),context:protectInference(context,known)}};
   }));
   const accepted=prepared.filter(Boolean);
   if(accepted.length){
     const raw=accepted.some(entry=>!entry.sourceReceipt);
     if(!await this.#renewSubscription(raw,accepted.length))return {status:403,resource:"expired"};
     const body=group?{parallel:accepted.map(item=>item.request)}:{...accepted[0].request,consultation:true};
     const response=await localSubscriptionCall(this.#host.env,this.#subscriptionMode,body,AbortSignal.timeout(inferenceDeadline+executionWindow.cleanup));
     if(!await this.#admitted(raw))return {status:403,resource:"subscription_expired"};
     this.stats.calls.subscription=(this.stats.calls.subscription??0)+accepted.length;
     for(const [i,{index,sourceReceipt}] of accepted.entries()){
       const result=response.results?.[i]??response;
       results[index]={...result,...(sourceReceipt&&result.raw?{evidence:sourceReceipt}:{})};
     }
   }
   for(const [index,result] of results.entries()){
     const query=queries[index];
     this.#record(group?"parallel":"consultation",query,result,{index,actionId:this.#actionId,
       iteration:Number(this.#actionId?.split(":")[1])});
     if(group)Object.assign(result,{requestedModel:query.model,requestedEffort:query.effort});
   }
   return group?{results}:results[0];
 }
 async model(route,system="",context="",model,input,iteration){
   if(subscriptionOnly(this.#host.env))return {status:403,resource:"subscription_only"};
   if(!["cloudflare","gemini","groq"].includes(route)||typeof system!=="string"||typeof context!=="string")return {};
   if(this.#workspace&&route!=="cloudflare")return {status:403,resource:"source_policy"};
   if(route==="cloudflare"&&this.#host.env.FREE_CLOUDFLARE_VERIFIED!=="yes")return {status:403,resource:"cloudflare_free_admission"};
   if(route==="groq"&&!groqModels(this.#host.env).includes(model??groqModels(this.#host.env)[0]))return {status:403};
   const priced=route==="cloudflare"&&(!model||model===gemmaModel);
   const estimate=priced?estimateGemma(input??requestBody(route,system,context,model)):0;
   const name=model==="list"?null:route==="groq"?"groq":route==="cloudflare"?(!model||model===gemmaModel?"gemma":"otherCF"):
     (!model||model===this.#host.env.GEMINI_FREE_MODEL?"gemini":"otherGoogle");
   const reserved=await this.#host.reserveInference(this.#sequence,this.#token,route,estimate,name);
   if(!reserved?.day){
     if(reserved?.resource)this.#note("resource_accounting",{route,name,accounting:"not_admitted",...reserved},true);
     return reserved||{};
   }
   const r=await infer(this.#host.env,route,system,context,model,input,this.#note);
   const accounting=await this.#host.accountInference(this.#sequence,this.#token,reserved,route,priced,r,name!==null);
   if(accounting)this.#note("resource_accounting",{route,name,...accounting},true);
   if(name){
     this.stats.calls[name]++;
     if(Number.isSafeInteger(r.usage)&&r.usage>=0){this.stats.reported++;this.stats.tokens+=r.usage;}
   }
   delete r.usage;
   if(Number.isSafeInteger(iteration)&&input&&(!r.status||r.status>=200&&r.status<300)){
     // The decision request passes through the same host secret filter in infer.
     const delivered=protectInference(context,inferenceSecrets(this.#host.env));
     try{r.exposures=memoryExposures(JSON.parse(delivered));}catch{r.exposures=[];}
   }
   return r;
 }
 async send(text,eventId,chatId,actionId,preview=false){
   if(eventId==null&&chatId==null)return {ok:false,error:"recipient_required"};
   if(chatId==="owner")chatId=this.#host.env.TELEGRAM_OWNER_ID;
   if(typeof text!=="string"||!text)return {ok:false};
   const claim=actionId!=null?await this.#host.claimCommunication(this.#sequence,actionId,eventId,chatId,this.#token,this.#inputIds):
     eventId==null?null:await this.#host.claimReply(this.#sequence,eventId,chatId,this.#token);
   if((actionId!=null||eventId!=null)&&!claim?.ok)return {ok:false,error:claim?.error??"reply_not_current"};
   const env=this.#host.env,target=claim?.chatId??chatId;
   const receipts=[];
   const done=async(value)=>{
     if(eventId!=null&&claim){
       const status=receipts.length>0?"confirmed":value.uncertain?"uncertain":"failed";
       if(actionId==null)await this.#host.settleReply(this.#sequence,eventId,status,this.#token);
       else await this.#host.recordReplyStatus(this.#sequence,eventId,target,status,this.#token);
     }
     return {...value,sent:receipts.length,receipts};
   };
   for(const part of chunks(text)){
     if(!await this.#host.reserve(this.#sequence,"reply",this.#token))return done({ok:false,error:"expired"});
     try{
       const r=await telegram(env,"sendMessage",{chat_id:target,text:part,link_preview_options:{is_disabled:!preview}});
       const messageId=r.result?.message_id;
       this.#note("send_part",{actionId,part:receipts.length+1,ok:r.ok,status:r.status,messageId,eventId});
       if(!r.ok)return done({ok:false,status:r.status,uncertain:r.status>=500||r.error==="redacted"});
       if(!Number.isSafeInteger(messageId))return done({ok:false,uncertain:true});
       const receipt={messageId,chars:part.length,status:"confirmed"};
       receipts.push(receipt);
       this.stats.sent++;
       try{
         receipt.dialogSeq=await this.#host.record(part,this.#sequence,eventId,target,messageId,receipts.length===1,
           this.#workspace||this.#privatePlan!==false);
       }catch{this.#note("experience_error",{kind:"telegram_delivery"});}
     }catch{return done({ok:false,uncertain:true});}
   }
   return done({ok:true});
 }
 history(before,limit){return this.#host.history(before,limit);}
}
export class FirstDemo extends DurableObject {
 constructor(ctx,env){
   super(ctx,env);
   if(this.isArchive()){setupArchive(ctx.storage.sql);return;}
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS obs_outbox(sequence INTEGER PRIMARY KEY,reading TEXT NOT NULL,clock INTEGER)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS wake_log(sequence INTEGER PRIMARY KEY,receipt TEXT)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS obs_sent(at INTEGER,peer INTEGER)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS dialog(seq INTEGER PRIMARY KEY, update_id INTEGER UNIQUE, role TEXT, text TEXT, at INTEGER, waiting INTEGER)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS dialog_provenance (seq INTEGER PRIMARY KEY, restricted INTEGER NOT NULL, FOREIGN KEY(seq) REFERENCES dialog(seq) ON DELETE CASCADE)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS mail_seen(id TEXT PRIMARY KEY)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS event_inbox(id TEXT PRIMARY KEY,body TEXT)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS updates(update_id INTEGER PRIMARY KEY,payload TEXT)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS wake_replies(update_id INTEGER PRIMARY KEY,sequence INTEGER NOT NULL,chat_id INTEGER NOT NULL,status TEXT NOT NULL)");
   ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS owner_transport_commands(update_id INTEGER PRIMARY KEY,status TEXT NOT NULL,at INTEGER NOT NULL)");
   setupExperience(ctx.storage.sql);
   setupLifecycle(ctx.storage.sql);
   setupWakeIngress(ctx.storage.sql);
 }
 isArchive(){return this.ctx.id.toString()===this.env.FirstDemo.idFromName(traceName).toString();}
 isRelay(){return this.ctx.id.toString()===this.env.FirstDemo.idFromName("migration-ingress-v1").toString();}
 migrationStatus(){return migrationStatus(this);}
 migrationAuthority(){return migrationAuthority(this);}
 migrationRecordAuthority(id,generation){return migrationRecordAuthority(this,id,generation);}
 migrationFreeze(id){return migrationFreeze(this,id,async()=>!(await this.ctx.storage.get(key))?.pending?.running);}
 migrationCommit(id){return migrationCommit(this,id);}
 migrationHandoff(id,previous){return migrationHandoff(this,id,previous);}
 migrationSnapshot(id){return migrationSnapshot(this,id);}
 migrationRestore(id,snapshot){return migrationRestore(this,id,snapshot,this.env.MIGRATION_LOCAL_IMPORT);}
 migrationThaw(id){
   return migrationThaw(this,id,async(t,alarm)=>{
     const state=await t.get(key);
     if(state)retireLifecycle(this.sql,Date.now(),state.pending?.sequence);
     if(!rearmLegacyWait(state,Date.now(),idle))return alarm;
     await t.put(key,state);
     return expectedWakeAlarm(this.sql,state);
   });
 }
 async migrationBuffer(kind,payload){
   const result=await bufferIngress(this.ctx.storage,kind,payload);
   if(kind==="event"&&!await this.env.FirstDemo.getByName(instance).migrationStatus())await this.ctx.storage.setAlarm(Date.now()+1);
   return result;
 }
 migrationClaim(){return claimIngress(this.ctx.storage);}
 migrationAck(ids){return ackIngress(this.ctx.storage,ids);}
 migrationDrain(){return drainRelay(this.env,this.ctx.storage);}
 async receiveTelegram(update){return migrationWork(this,()=>this.#receiveTelegram(update),()=>({accepted:false,migrationFrozen:true}));}
 async #receiveTelegram(update){
   const env=this.env,item=event(update,env.TELEGRAM_OWNER_ID);
   const help=item?.role==="owner"&&item.text.match(/^\/help_(ready|done|decline|retry) ([a-f0-9-]{36})$/);
   const browserDone=item?.role==="owner"&&/^\/browser_done [A-Za-z0-9_-]+$/.test(item.text);
   if(item?.role==="owner"&&(item.text==="/help_github"||help||browserDone)){
     // Telegram may repeat a transport command when either the HTTP or relay
     // acknowledgement was lost. Keep its claim before any external effect.
     const claimed=this.sql.exec("INSERT OR IGNORE INTO owner_transport_commands VALUES(?,'claimed',?)",item.id,Date.now()).rowsWritten;
     if(!claimed)return {accepted:false,duplicate:true};
   }
   const finish=receipt=>{
     this.sql.exec("UPDATE owner_transport_commands SET status='finished' WHERE update_id=?",item.id);
     return receipt;
   };
   if(item?.role==="owner"&&item.text==="/help_github"){
     const r=await this.githubHelp();
     await sendPart(env,r.active?"GitHub · misslea931-create\nCloudflare → Browser Run → Live Sessions → Open. Only sign in at https://github.com/login. Do not send codes here. Return to the GitHub home page, then send\n/help_done "+r.id+"\nCancel with /help_decline "+r.id:"Browser unavailable. Check the free quota.").catch(()=>{});
     return finish({accepted:!!r.active});
   }
   if(help){
     const result=await this.resolveHelp(help[2],help[1]);
     if(help[1]==="done")await sendPart(env,result.wrongAccount?
       "GitHub account not confirmed. Open https://github.com/ as misslea931-create and retry.":result.accepted?
       (result.cookies?"Confirmed. Browser profile saved.":"Confirmed without a browser profile."):"Not confirmed. Check the session.").catch(()=>{});
     if(help[1]==="ready")await sendPart(env,result.active?
       "Cloudflare → Browser Run → Live Sessions → Open. After verification send /help_done "+help[2]+". For an expired session send /help_retry "+help[2]:
       "Session unavailable. Check the ticket and free capacity.").catch(()=>{});
     return finish(result);
   }
   if(browserDone){
     const id=item.text.split(" ")[1],done=await env.OWNER_RETURN.release(id);
     if(done)await this.enqueue({id:crypto.randomUUID(),source:"external",kind:"browser_return",role:"external",data:{id}});
     return finish({accepted:done});
   }
   return item?this.enqueue(item):{accepted:false};
 }
 async traceAppend(wake,seq,expires,events){
   if(!this.isArchive())throw Error("scope");
   return migrationWork(this,()=>append(this.ctx,this.env,wake,seq,expires,events));
 }
 async traceRead(wake,cursor=0){
   if(!this.isArchive())throw Error("scope");
   return readArchive(this.ctx,this.env,wake,cursor);
 }
 get sql(){return this.ctx.storage.sql;}
 history(before,limit){
   return this.sql.exec(`SELECT dialog.seq,update_id,role,text,at,payload,${dialogRestricted} AS providerRestricted
     FROM dialog LEFT JOIN updates USING(update_id) LEFT JOIN dialog_provenance USING(seq) WHERE dialog.seq<? ORDER BY dialog.seq DESC LIMIT ?`,
     Number.isSafeInteger(before)?before:Number.MAX_SAFE_INTEGER,Math.max(1,Number.isSafeInteger(limit)?limit:40)).toArray().reverse();
 }
 contextHistory(before,limit,conversation,activeIds=[]){
   const end=Number.isSafeInteger(before)?before:Number.MAX_SAFE_INTEGER;
   const count=Number.isSafeInteger(limit)&&limit>0?limit:40;
   if(conversation?.startsWith("peer:telegram:")){
     const peer=Number(conversation.slice("peer:telegram:".length)),owner=Number(this.env.TELEGRAM_OWNER_ID);
     if(Number.isSafeInteger(peer))return this.sql.exec(`WITH inputs AS ${inputView}
       SELECT dialog.seq,update_id,role,text,at,wake_replies.status replyStatus,
       ${dialogRestricted} AS providerRestricted,
       EXISTS(SELECT 1 FROM inputs WHERE dialog_seq=dialog.seq AND settled_at IS NULL AND next_at<=?
         AND coalesce(disposition,'') NOT LIKE 'archived_%') AS workOpen,
       (SELECT disposition FROM inputs WHERE dialog_seq=dialog.seq) AS workState,
       dialog.seq>coalesce((SELECT max(dialog_seq) FROM execution_inputs WHERE id IN (SELECT value FROM json_each(?))),dialog.seq) AS later
       FROM dialog LEFT JOIN updates USING(update_id) LEFT JOIN wake_replies USING(update_id) LEFT JOIN dialog_provenance USING(seq)
       WHERE length(text)>0 AND dialog.seq<?
       AND (CASE WHEN role='lea' THEN ? ELSE ${dialogPeer} END)=?
       ORDER BY dialog.seq DESC LIMIT ?`,Date.now()-handoffLifetime,Date.now(),JSON.stringify(activeIds),end,owner,peer,count).toArray().reverse();
   }
   return this.sql.exec(`SELECT dialog.seq,update_id,role,text,at,wake_replies.status replyStatus,${dialogRestricted} AS providerRestricted
     FROM dialog LEFT JOIN wake_replies USING(update_id) LEFT JOIN dialog_provenance USING(seq) WHERE waiting=0 AND length(text)>0 AND dialog.seq<?
     AND NOT EXISTS(SELECT 1 FROM ${inputView} WHERE dialog_seq=dialog.seq AND settled_at IS NULL
       AND coalesce(disposition,'') NOT LIKE 'archived_%')
     ORDER BY dialog.seq DESC LIMIT ?`,
     end,Date.now()-handoffLifetime,count).toArray().reverse();
 }
 journal(kind,data,now=Date.now()){
   return journalEvent(this.sql,kind,data,now,this.experiencePressure,this.env.MIGRATION_LOCAL_IMPORT==="yes");
 }
 async memoryHealth(){
   try{return (await this.env.MEMORY_DB.prepare("SELECT id FROM experience_meta WHERE id=1").first())?.id===1;}catch{return false;}
 }
 async contextMemory(query,limit,options){
   if(options?.cues)return contextRecall(this.env.MEMORY_DB,{cues:options.cues,
     excludeSourceIds:options.excludeSourceIds,draw:options.draw});
   return searchMemory(this.env.MEMORY_DB,{query,limit,...options,wholeRecords:true});
 }
 relatedInput(conversation,scope,id){
   if(typeof id!=="string")return null;
   const peer=conversation?.startsWith("peer:telegram:")?Number(conversation.slice("peer:telegram:".length)):null;
   if(!Number.isSafeInteger(peer)&&scope!=="background")return null;
   return this.sql.exec(`SELECT i.id,i.source,i.lease,i.visible,i.outcome,i.settled_at,${dialogPeer} AS peer,
     CASE WHEN i.source='external' AND json_extract(i.payload,'$.kind') IN ('gmail','drive')
        OR i.source='telegram' AND dialog.role<>'owner' THEN 1 ELSE 0 END restricted
     FROM execution_inputs i LEFT JOIN dialog ON dialog.seq=i.dialog_seq LEFT JOIN updates USING(update_id)
     LEFT JOIN wake_replies USING(update_id) WHERE i.id=? AND (? OR i.source='telegram' AND ${dialogPeer}=?)`,
     id,Number(scope==="background"),peer).toArray()[0]??null;
 }
 pendingInputs(conversation,scope,activeIds,d={}){
   const now=Date.now();
   const peer=conversation?.startsWith("peer:telegram:")?Number(conversation.slice("peer:telegram:".length)):null;
   const limit=Number.isSafeInteger(d.limit)?Math.max(1,d.limit):12;
   const before=Number.isSafeInteger(d.before)?d.before:Number.MAX_SAFE_INTEGER;
   const rows=this.sql.exec(`SELECT i.ordinal,i.id AS inputId,i.source,dialog.role,
     json_extract(i.payload,'$.kind') AS kind,i.disposition AS workState,i.received_at AS receivedAt,
     i.next_at AS nextAt,wake_replies.status AS replyStatus,
     CASE WHEN i.source='telegram' THEN substr(dialog.text,1,240) END preview,
     CASE WHEN i.source='telegram' THEN length(dialog.text)>240 END previewTruncated,
     CASE WHEN i.source='external' AND json_extract(i.payload,'$.kind') IN ('gmail','drive')
        OR i.source='telegram' AND dialog.role<>'owner' THEN 1 ELSE 0 END restricted
     FROM ${inputView} i LEFT JOIN dialog ON dialog.seq=i.dialog_seq LEFT JOIN updates USING(update_id)
     LEFT JOIN wake_replies USING(update_id) WHERE i.ordinal<?
       AND ${d.op==="archive"?
         "i.disposition LIKE 'archived_%' AND coalesce(i.settled_at,coalesce(i.claimed_at,i.received_at)+?)>?":
         "i.settled_at IS NULL AND coalesce(i.disposition,'') NOT LIKE 'archived_%' AND i.next_at<=?"}
       AND (? OR i.id IN (SELECT value FROM json_each(?)) OR i.source='telegram' AND ${dialogPeer}=?)
       AND (NOT ? OR i.id NOT IN (SELECT value FROM json_each(?)))
     ORDER BY i.ordinal DESC LIMIT ?`,now-handoffLifetime,before,
     ...(d.op==="archive"?[handoffLifetime,now-inputLifetime]:[d.op==="list"?Number.MAX_SAFE_INTEGER:now]),
     Number(scope==="background"),JSON.stringify(activeIds),peer,
     Number(d.excludeActive===true),JSON.stringify(activeIds),limit+1).toArray();
   const items=rows.slice(0,limit).map(({restricted,...row})=>row);
   return {items,before:rows.length>limit?rows[limit-1].ordinal:null,privateContext:rows.slice(0,limit).some(row=>row.restricted===1)};
 }
 async channelEventDisposition(sequence,token,conversation,scope,activeIds,d){
   return this.mutate((s,now)=>{
     if(!liveSegment(s,sequence,token))return {error:"expired"};
     if(d?.op==="list"||d?.op==="archive")return this.pendingInputs(conversation,scope,activeIds,d);
     if(d?.relatedIds!==undefined){
       if(d.op!=="cancel"||!Array.isArray(d.relatedIds)||d.relatedIds.length<1)
         return {error:"event_arguments"};
       const ids=[d.id,...d.relatedIds];
       if(ids.some(id=>typeof id!=="string"||!/^(telegram:[0-9]+|external:[^\s]{1,200})$/.test(id))||new Set(ids).size!==ids.length)
         return {error:"event_arguments"};
       const rows=ids.map(id=>{
         const current=activeIds.includes(id);
         const row=this.relatedInput(conversation,scope,id)??(current?this.sql.exec(
           "SELECT id,source,lease,visible,settled_at FROM execution_inputs WHERE id=?",id).toArray()[0]:null);
         return {id,current,row};
       });
       if(rows.some(({current,row})=>!row||current&&row.settled_at===null&&(row.lease!==sequence||row.visible<=0)))
         return {error:"event_not_current"};
       if(scope==="background"&&!rows.every(item=>item.current)){
         const peer=rows[0].row?.peer;
         if(!Number.isSafeInteger(peer)||rows.some(item=>item.row?.source!=="telegram"||item.row.peer!==peer))
           return {error:"event_not_current"};
       }
       // Establish authority for all candidates before applying any disposition.
       // Current inputs whose terminal disposition already exists are idempotent.
       const results=rows.map(({id,current})=>this.#disposition(s,sequence,activeIds,{op:"cancel",id},now,!current));
       if(results.some(result=>result.error))throw Error("event_batch_state");
       return {id:d.id,status:results[0].status,items:results,
         ...(results.every(item=>item.already)?{already:true}:{}),...(rows.some(item=>item.row?.restricted)?{privateContext:true}:{})};
     }
     const current=activeIds.includes(d?.id);
     if(!current&&!this.relatedInput(conversation,scope,d?.id))return {error:"event_not_current"};
     return this.#disposition(s,sequence,activeIds,d,now,!current);
   });
 }
 #disposition(s,sequence,activeIds,d,now,related){
     const current=activeIds.includes(d?.id);
     const result=settleInput(this.sql,sequence,d?.id,d?.op,d?.afterMs,now,related);
     if(result.error||result.already)return result;
     const pending=s.pending;
     if(["resolved","cancelled"].includes(result.status)&&d.id.startsWith("telegram:"))
       this.sql.exec("UPDATE wake_replies SET status='closed' WHERE update_id=? AND status='open'",Number(d.id.slice(9)));
     if(!current){
       const entry=Object.entries(pending.scopeMembers??{}).find(([name,ids])=>name!==pending.scope&&ids.includes(d.id));
       if(entry){
         const [name,ids]=entry;
         delete pending.scopeTimes?.[name];
         if(result.status!=="resumed"){
           supersedeScope(this.sql,sequence,name,now);
           const remaining=ids.filter(id=>id!==d.id);
           if(remaining.length)pending.scopeMembers[name]=remaining;
           else{delete pending.scopeMembers[name];delete pending.scopeContexts?.[name];}
         }
       }
       if(result.status==="resumed"&&(result.reopened||result.priorOutcome?.startsWith("held"))){
         const name=entry?.[0]??d.id;
         supersedeScope(this.sql,sequence,name,now);
         pending.reopenedScopes={...pending.reopenedScopes,[name]:true};
       }
     }
     if(result.status==="resumed"){
       if(result.reopened&&d.id.startsWith("telegram:"))this.sql.exec(
         "UPDATE wake_replies SET status='open' WHERE update_id=? AND status='closed'",Number(d.id.slice(9)));
       pending.finishedInputIds=(pending.finishedInputIds??[]).filter(id=>id!==d.id);
       s.wakeEventIds=[...new Set([...(s.wakeEventIds??[]),d.id])];
       s.interruptWake??={cause:"backlog",dueAt:now+firstSegmentDelay,coalesced:0};
     }
     return result;
 }
 async channelActive(sequence,token){
   return liveSegment(await this.ctx.storage.get(key),sequence,token);
 }
 async execution(sequence,run,token){
   if(!await this.channelActive(sequence,token))return false;
   return this.ctx.storage.transactionSync(()=>run(this.sql));
 }
 async beginExecutionSegment(sequence,token){
   if(!token||!await this.channelActive(sequence,token))return false;
   return this.mutate((s,now)=>{
     if(!liveSegment(s,sequence,token))return false;
     const pending=s.pending;
     if(!pending.opted||pending.expires>now+watchdogMs){
       pending.opted=true;
       const due=Math.min(pending.expires,now+watchdogMs);
       scheduleWake(s,due,"retry");
       pending.expires=due;
     }
     return pending.expires;
   });
 }
 async executionSegmentStatus(sequence,token){
   const state=await this.ctx.storage.get(key);
   if(!liveSegment(state,sequence,token))return {active:false};
   return {active:true,interrupt:!!state.interruptWake,opted:state.pending.opted===true,expires:state.pending.expires};
 }
 async channelExperience(sequence,filters,token){
   if(!await this.channelActive(sequence,token))return {error:"expired"};
   await flushExperience(this);
   return readExperience(this,filters);
 }
 async worldRefresh(){
   if(this.env.MIGRATION_LOCAL_IMPORT!=="yes"||!subscriptionOnly(this.env))return {polled:0};
   return migrationWork(this,async()=>{
     const state=await this.ctx.storage.get(key);
     if(!["active","listening","agent_paused"].includes(state?.mode))return {polled:0};
     return refreshFeeds(this.ctx.storage);
   },()=>({frozen:true}));
 }
 async worldStatus(){
   const snapshot=await this.ctx.storage.get([profileKey,...feedKeys]);
   const {sources}=sourceStatus(snapshot,Date.now());
   return sources.map(({source,enabled,objects,versions,checked,attempt,due,stale})=>
     ({source,enabled,objects,versions,checked,attempt,due,stale}));
 }
 worldSelf(state,at,limit){
   const last=state.lastExecution;
   // Describe actual decisions and their outcomes, without reading sealed arguments or conversation.
   const actions=this.sql.exec(`SELECT id,action,state,updated_at AS at,CASE WHEN json_valid(intent) THEN json_extract(intent,'$.op') END AS op
     FROM execution_actions WHERE wake<? ORDER BY ordinal DESC LIMIT ?`,state.pending.sequence,limit).toArray()
     .map(({id,action,state,at,op})=>({id,action,state,at,...(/^[a-zA-Z]+$/.test(op??"")?{op}:{})}));
   return {previous:last?{wake:last.wake,outcome:last.outcome,elapsedMs:Math.max(0,at-last.at)}:null,actions};
 }
 async channelWorld(sequence,token,mode,d){
   const state=await this.ctx.storage.get(key);
   if(!subscriptionOnly(this.env)||this.env.MIGRATION_LOCAL_IMPORT!=="yes"||
      !this.#subscriptionAdmitted(state,sequence,token,mode,false))return {error:"source_policy"};
   const now=Date.now();
   return worldAction(this.ctx.storage,d,now,d.view==="self"?this.worldSelf(state,now,12):undefined,
     async tx=>this.#subscriptionAdmitted(await tx.get(key),sequence,token,mode,false),sequence);
 }
 async presented(sequence,token,mode,iteration,cards,presentation){
   const now=Date.now();
   const added=await this.ctx.storage.transaction(async tx=>{
     if(!this.#subscriptionAdmitted(await tx.get(key),sequence,token,mode,false))return [];
     const {profile,newCards}=recordWorld(await tx.get(profileKey),cards,sequence,now,mode==="wake");
     if(newCards.length)await tx.put(profileKey,profile);
     return newCards;
   });
   for(const card of added)this.journal("perception",{wake:sequence,iteration,origin:"host",card,presentation,eligible:card.lane==="read",actionId:card.actionId},now);
 }
 async channelEvent(sequence,kind,data,token){
   if(!["decision_rejected","decision_accepted","action_attempt","action_result","memory_revision","recall"].includes(kind)||
      !await this.channelActive(sequence,token))return false;
   if(kind==="recall")return !!this.journal("recall",{wake:sequence,iteration:data.iteration,origin:"host",
     memoryId:data.memoryId,revision:data.revision,mode:"context",via:data.via,form:data.form,characters:data.characters,presentation:data.presentation});
   if(kind==="action_result"&&data?.selection?.stored===true&&data.status==="confirmed"){
     const routes=data.selection.configured;
     for(const [index,entry] of (Array.isArray(routes)?routes:[null]).entries())
       this.journal("cognition",{wake:sequence,iteration:data.iteration,actionId:data.actionId,origin:"agent_action",
         purpose:entry?"selection":"reset",route:"subscription",index,stored:true,status:"confirmed",
         requestedModel:entry?.model,requestedEffort:entry?.effort,dreaming:entry?.dreaming});
   }
   return !!this.journal(kind,{...data,wake:sequence,origin:"agent_action"});
 }
 async channelMemory(sequence,d,options,token){
   if(!await this.channelActive(sequence,token))return {error:"expired"};
   const explicit=Array.isArray(d?.sourceIds)?d.sourceIds:options?.sourceIds;
   if(explicit?.length){
     await flushExperience(this);
     if(!await this.channelActive(sequence,token))return {error:"expired"};
   }
   const result=await memoryAction(this.env.MEMORY_DB,d,{sourceIds:explicit,restricted:options?.restricted===true});
   for(const row of result.matches??result.memories??(result.memory?[result.memory]:[])){
     this.journal("recall",{wake:sequence,origin:"agent_action",memoryId:row.id,revision:row.revision,
       mode:d.op,eligible:d.op!=="export"&&!row.providerRestricted});
   }
   return result;
 }
 async channelSql(sequence,statement,args,token,offset,limit){
   if(!await this.channelActive(sequence,token))return {error:"expired"};
   const result=await selectPage(this.env.MEMORY_DB,statement,args,offset,limit,true);
   if(/\bliving_memory\b/i.test(statement))for(const row of result.rows??[]){
     if(row.content)this.journal("recall",{wake:sequence,origin:"agent_action",memoryId:row.id,revision:row.revision,mode:"sql"});
   }
   return result;
 }
 experienceDialog(ref){
   if(typeof ref!=="string"||!/^dialog:[1-9]\d{0,14}$/.test(ref))return null;
   const row=this.sql.exec(`SELECT role,text,${dialogRestricted} AS providerRestricted FROM dialog LEFT JOIN dialog_provenance USING(seq) WHERE dialog.seq=?`,Number(ref.slice(7))).toArray()[0];
   if(!row?.text)return null;
   const {data,redactions}=scrub(row.text,this.env);
   return {...row,text:data,redacted:redactions>0};
 }
 dreamSources(refs,token){
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN)||!Array.isArray(refs))return {};
   const result={};
   const secrets=inferenceSecrets(this.env);
   for(const ref of refs){
     if(typeof ref!=="string"||!/^dialog:[1-9]\d{0,14}$/.test(ref))continue;
     const row=this.sql.exec(`SELECT role,text,${dialogRestricted} AS restricted FROM dialog LEFT JOIN dialog_provenance USING(seq) WHERE dialog.seq=?`,Number(ref.slice(7))).toArray()[0];
     if(row&& !row.restricted&&protectInference(row.text,secrets)===row.text)result[ref]=row;
   }
   return result;
 }
 async claimReply(sequence,eventId,chatId,token){
   if(!Number.isSafeInteger(eventId)||!await this.channelActive(sequence,token))return {error:"reply_not_current"};
   return this.ctx.storage.transactionSync(()=>{
     const claim=this.sql.exec("SELECT chat_id,status FROM wake_replies WHERE update_id=? AND sequence=?",eventId,sequence).toArray()[0];
     if(!claim||claim.status!=="open")return {error:"reply_not_current"};
     const delivery=this.sql.exec("SELECT visible,lease,settled_at FROM execution_inputs WHERE id=?","telegram:"+eventId).toArray()[0];
     const guarded=this.sql.exec("SELECT 1 FROM execution_decisions WHERE wake=? LIMIT 1",sequence).toArray().length>0;
     if(delivery&&(delivery.lease!==sequence||delivery.settled_at!==null||delivery.visible===-1||
       guarded&&delivery.visible<1))return {error:"reply_not_current"};
     if(chatId!=null&&String(chatId)!==String(claim.chat_id))return {error:"reply_peer_mismatch"};
     this.sql.exec("UPDATE wake_replies SET status='dispatching' WHERE update_id=?",eventId);
     return {ok:true,chatId:claim.chat_id};
   });
 }
 async claimCommunication(sequence,id,eventId,chatId,token,scopeIds){
   if(!await this.channelActive(sequence,token))return {error:"expired"};
   return this.ctx.storage.transactionSync(()=>{
     let peer=chatId;
     if(eventId!=null){
       if(!Number.isSafeInteger(eventId))return {error:"reply_event_required"};
       if(scopeIds&&!scopeIds.has("telegram:"+eventId)&&this.sql.exec(
         "SELECT 1 FROM execution_inputs WHERE id=? AND lease=? AND settled_at IS NULL","telegram:"+eventId,sequence).toArray().length)
         return {error:"reply_event_not_in_scope"};
       const row=this.sql.exec(`SELECT role,payload,chat_id FROM dialog LEFT JOIN updates USING(update_id)
         LEFT JOIN wake_replies ON wake_replies.update_id=dialog.update_id
         WHERE dialog.update_id=? AND role IN ('owner','telegram')`,eventId).toArray()[0];
       if(!row)return {error:"reply_event_required"};
       const update=JSON.parse(row.payload??"null");
       const message=update?.message??update?.business_message??update?.callback_query?.message;
       peer=message?.chat?.id??row.chat_id;
       if(!Number.isSafeInteger(peer))return {error:"reply_event_unavailable"};
       if(chatId!=null&&String(chatId)!==String(peer))return {error:"reply_chat_mismatch"};
     }
     if(!claimDelivery(this.sql,sequence,id,eventId==null?"send":"reply"))return {error:"delivery_already_claimed"};
     if(eventId!=null)this.sql.exec(`UPDATE wake_replies SET status='dispatching',sequence=?
       WHERE update_id=? AND status='open'`,sequence,eventId);
     return {ok:true,chatId:peer};
   });
 }
 async recordReplyStatus(sequence,eventId,chatId,status,token){
   if(!await this.channelActive(sequence,token))return;
   if(status==="failed")return this.sql.exec(`UPDATE wake_replies SET status='open'
     WHERE update_id=? AND sequence=? AND status='dispatching'`,eventId,sequence).rowsWritten;
   this.sql.exec(`INSERT INTO wake_replies VALUES(?,?,?,?)
     ON CONFLICT(update_id) DO UPDATE SET status=CASE WHEN wake_replies.status='confirmed' THEN 'confirmed' ELSE excluded.status END`,
     eventId,sequence,chatId,status);
 }
 async settleReply(sequence,eventId,status,token){
   if(!await this.channelActive(sequence,token))return false;
   this.ctx.storage.transactionSync(()=>{
     this.sql.exec("UPDATE wake_replies SET status=? WHERE update_id=? AND sequence=? AND status='dispatching'",
       status==="failed"?"open":status,eventId,sequence);
   });
 }
 async recoverInputs(sequence,ids){
   if(!Number.isSafeInteger(sequence)||sequence<1||!Array.isArray(ids)||ids.length===0||ids.length>16||
      !ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)return {error:"recovery_arguments"};
   const prior=this.sql.exec("SELECT receipt FROM wake_log WHERE sequence=?",sequence).toArray()[0];
   if(!prior)return {error:"recovery_receipt"};
   const {wake,code}=JSON.parse(prior.receipt);
   if(code!=="unrecognized")return {error:"recovery_receipt"};
   const proof=await archive(this.env).traceRead(wake);
   const started=proof?.events?.find(e=>e.kind==="start")?.data?.job;
   if(!proof?.complete||started?.sequence!==sequence||
      proof.events.some(e=>e.kind==="send_part"||e.kind==="agent"&&["accepted","tool_call"].includes(e.data?.kind))||
      !ids.every(id=>started.messages.some(m=>m.id===id&&m.role==="owner")))return {error:"recovery_proof"};
   return this.mutate((s,now)=>s.pending?{error:"active"}:recoverAuditedInputs(this.sql,sequence,ids,now));
 }
 dreamStub(){return this.env.DREAMING?.getByName("memory-v1");}
 #dreamAvailability(state,now){
   const queued=subscriptionOnly(this.env)?this.sql.exec("SELECT count(*) n FROM dialog WHERE waiting=1 AND role='owner'").one().n:state.queue.length+this.sql.exec("SELECT (SELECT count(*) FROM event_inbox)+(SELECT count(*) FROM dialog WHERE waiting=1) n").one().n;
   const nextAt=expectedWakeAlarm(this.sql,state);
   const active=state.pending?.running??!!state.pending;
   return {allowed:!active&&(!queued||state.mode==="listening")&&["active","listening","agent_paused"].includes(state.mode)&&
      (nextAt===null||nextAt-now>=90000),nextAt,queued,active,generation:state.sequence+(state.segmentGeneration??0),
      cloudflareCalls:state.daily.date===new Date(now).toISOString().slice(0,10)?state.daily.cloudflare??0:0,
      geminiCalls:state.daily.date===new Date(now).toISOString().slice(0,10)?state.daily.gemini??0:0,
      groqCalls:state.daily.date===new Date(now).toISOString().slice(0,10)?state.daily.groq??0:0};
 }
 async dreamCognition(token,data){
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN)||await migrationStatus(this))return false;
   this.journal("cognition",{...data,origin:"dream"});
   return flushExperience(this);
 }
 async dreamAdmission(token){
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN))return {allowed:false};
   if(await migrationStatus(this))return {allowed:false,active:true};
   return this.#dreamAvailability(await this.ctx.storage.get(key),Date.now());
 }
 async reserveDreamInference(token,estimate,generation){
   if(subscriptionOnly(this.env))return {status:403,resource:"subscription_only"};
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN)||this.env.FREE_CLOUDFLARE_VERIFIED!=="yes")
     return {status:403,resource:"cloudflare_free_admission"};
   if(typeof estimate!=="number"||!Number.isFinite(estimate)||estimate<0)return {status:400,resource:"invalid_reservation"};
   const reservation=crypto.randomUUID();
   return this.mutate((s,now)=>{
     const current=this.#dreamAvailability(s,now);
     if(!current.allowed||generation!==undefined&&generation!==current.generation)return {status:409,resource:"foreground"};
     const hold=reserveCloudflareInference(s.daily,now,reservation,estimate,"dream");
     if(hold.status)return hold;
     s.daily.dreamCloudflare=(s.daily.dreamCloudflare??0)+1;
     return {day:s.daily.date,reservation};
   });
 }
 async accountDreamInference(token,day,reservation,result){
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN)||typeof reservation!=="string")return false;
   return this.mutate((s,now)=>s.daily.date===day?
     accountCloudflareInference(s.daily,now,reservation,result,true,"dream"):undefined);
 }
 async #reserveFormatProbe(state,body){
   if(this.env.FREE_CLOUDFLARE_VERIFIED!=="yes")return {status:403,resource:"cloudflare_free_admission"};
   const reservation=crypto.randomUUID(),estimate=estimateGemma(body);
   return this.mutate((s,now)=>{
     // Keep the commissioning probe's existing quiet-window requirement
     // and fence it against a newly started foreground segment.
     if(s.pending&&s.pending.running!==false||s.sequence!==state.sequence||s.segmentGeneration!==state.segmentGeneration||
        s.nextAt!=null&&s.nextAt-now<90000)return {status:409,resource:"foreground"};
     const hold=reserveCloudflareInference(s.daily,now,reservation,estimate,"probe");
     if(hold.status)return hold;
     s.daily.probeCloudflare=(s.daily.probeCloudflare??0)+1;
     return {day:s.daily.date,reservation};
   });
 }
 async #accountFormatProbe(hold,result){
   return this.mutate((s,now)=>s.daily.date===hold.day?
     accountCloudflareInference(s.daily,now,hold.reservation,result,true,"probe"):undefined);
 }
 async benchmarkInference(request){return migrationWork(this,()=>this.#benchmarkInference(request),()=>({status:409,resource:"migration_frozen"}));}
 async #benchmarkInference(request){
   const admitted=benchmarkAdmission(request,this.env);
   if(admitted.status)return admitted;
   const state=await this.ctx.storage.get(key),now=Date.now();
   if(!state||!this.#dreamAvailability(state,now).allowed)return {status:429,resource:"foreground",retryAt:now+30_000};
   let hold;
   if(admitted.provider==="cloudflare"){
     hold=await this.#reserveFormatProbe(state,admitted.input);
     if(!hold.day)return hold.status===409?{status:429,resource:"foreground",retryAt:Date.now()+30_000}:hold;
   }
   let result;
   try{
     result=await infer(this.env,admitted.provider,"","",admitted.model,admitted.input);
   }finally{
     if(hold?.day){
       const receipt=await this.#accountFormatProbe(hold,result??{status:503});
       if(result&&receipt)result.receipt=receipt;
     }
   }
   return result;
 }
 async dreamCommit(basis,selections,token){return migrationWork(this,()=>this.#dreamCommit(basis,selections,token),()=>({status:"deferred"}));}
 async #dreamCommit(basis,selections,token){
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN))return {status:"deferred"};
   return this.ctx.blockConcurrencyWhile(async()=>{
     const admission=await this.dreamAdmission(token);
     if(!admission.allowed||basis.hostGeneration!==admission.generation)return {status:"deferred"};
     const result=await commitDream(this.env.MEMORY_DB,basis,selections);
     const count=result?.retained??0;
     if(Number.isSafeInteger(count)&&count>0){
       this.journal("memory_revision",{origin:"dream",count,status:"confirmed"});
       this.ctx.waitUntil(migrationWork(this,()=>flushExperience(this)));
     }
     return result;
   });
 }
 async dreamMaintain(token){return migrationWork(this,()=>this.#dreamMaintain(token),()=>({ok:false}));}
 async #dreamMaintain(token){
   if(!matches(token,this.env.DEMO_ADMIN_TOKEN))return {ok:false};
   const drained=await flushExperience(this);
   const now=Date.now();
   await this.ctx.storage.transaction(async t=>{
     const state=await t.get(key);
     retireLifecycle(this.sql,now,state?.pending?.sequence);
     pruneWakeIngress(this.sql,now);
     const due=this.env.MIGRATION_LOCAL_IMPORT==="yes"?[]:this.sql.exec(`SELECT seq FROM experience_dialog JOIN dialog USING(seq) WHERE retire_at<=? AND waiting=0
       AND NOT EXISTS(SELECT 1 FROM execution_inputs WHERE dialog_seq=dialog.seq AND settled_at IS NULL)
       ORDER BY retire_at LIMIT 100`,now).toArray();
     for(const {seq} of due){
       // Keep receipt identities and dates for deduplication and the public aggregates.
       this.sql.exec("UPDATE updates SET payload=CASE WHEN json_type(payload,'$.message')='object' THEN json_object('message',json_object('from',json_object('id',json_extract(payload,'$.message.from.id')))) ELSE '{}' END WHERE update_id=(SELECT update_id FROM dialog WHERE seq=?)",seq);
       this.sql.exec("UPDATE dialog SET text='' WHERE seq=?",seq);
       this.sql.exec("DELETE FROM experience_dialog WHERE seq=?",seq);
     }
     const cutoff=(this.sql.exec("SELECT max(sequence) n FROM wake_replies").one().n??0)-5;
     this.sql.exec(`DELETE FROM wake_replies WHERE sequence<?
       AND NOT EXISTS(SELECT 1 FROM execution_inputs WHERE id='telegram:'||wake_replies.update_id)`,cutoff);
   });
   return {ok:drained};
 }
 async kickMemory(signal={}){return migrationWork(this,()=>this.#kickMemory(signal),()=>false);}
 async #kickMemory(signal={}){
   const drained=await flushExperience(this);
   const dream=this.dreamStub();
   if(dream)await dream.nudge({...signal,deliveryPending:!drained});
   return drained;
 }
 async startMemory(){return migrationWork(this,()=>this.#startMemory(),()=>({ready:false}));}
 async #startMemory(){
   if(!await this.memoryHealth())return {ready:false};
   const state=await this.ctx.storage.get(key);
   if(state.pending)return {ready:false,busy:true};
   const backfilled=this.ctx.storage.transactionSync(()=>{
     let imported=0;
     this.sql.exec("CREATE TABLE IF NOT EXISTS experience_bootstrap (name TEXT PRIMARY KEY)");
     if(this.sql.exec("SELECT 1 FROM experience_bootstrap WHERE name='historical-dialogue-v1'").toArray().length)return 0;
     // Only observed dialogue is eligible for the initial historical handoff.
     const rows=this.sql.exec("SELECT seq,at,role,length(text) length FROM dialog WHERE waiting=0 AND role IN ('owner','lea') AND seq NOT IN (SELECT seq FROM experience_dialog) ORDER BY seq DESC LIMIT 200").toArray().reverse();
     for(const row of rows){
       const owner=row.role==="owner";
       if(this.journal(owner?"input_accepted":"telegram_delivery",{at:row.at,origin:owner?"owner":"telegram",
         historic:true,eligible:owner&&row.length>0,status:owner?undefined:"confirmed",
         sourceRef:"dialog:"+row.seq,mode:owner?undefined:"send"}))imported++;
     }
     this.sql.exec("INSERT OR IGNORE INTO experience_bootstrap VALUES('historical-dialogue-v1')");
     return imported;
   });
   const drained=await this.kickMemory({now:Date.now(),nextAt:state.nextAt});
   return {ready:true,backfilled,drained};
 }
 async mutate(fn){
   return this.ctx.storage.transaction(async t=>{
     if(await t.get("portable-migration-v1"))throw Error("migration_frozen");
     const s=await t.get(key);
     if(!s)throw Error("existing_state_required");
     // This marker authorizes free-form consultation content only. Restored
     // and mixed state can still use independently sourced consultations.
     if(hasLocalSubscription(this.env)&&s.subscriptionOwnerOnly===undefined){
       const emptyHost=s.sequence===0&&s.wakes===0&&s.memoryWrites===0&&!s.pending&&
         !this.sql.exec("SELECT 1 FROM dialog UNION ALL SELECT 1 FROM event_inbox LIMIT 1").toArray().length;
       s.subscriptionOwnerOnly=emptyHost&&await this.env.MEMORY_DB.prepare(
         "SELECT 1 FROM living_memory UNION ALL SELECT 1 FROM experience_stream LIMIT 1").first().then(row=>row===null,()=>false);
     }
     const now=Date.now(),date=new Date(now).toISOString().slice(0,10);
     if(s.daily.date!==date)s.daily={date,wakes:0,cloudflare:0,gemini:0,ingress:0};
     const result=fn(s,now);
     const next=expectedWakeAlarm(this.sql,s);
     await t.put(key,s);
     if(next===null)await t.deleteAlarm();else await t.setAlarm(next);
     return result;
   });
 }
 async observe(fresh=false){
   if(fresh!==true&&this.cached?.asOf>Date.now()-240000)return this.cached;
   return this.cached=await snapshot(this,await this.ctx.storage.get(key));
 }
 async cognitiveSnapshot(sequence,token,mode,workspace,restrictedContext){
   if(!Number.isSafeInteger(sequence)||typeof token!=="string"||!token)return undefined;
   let state=await this.ctx.storage.get(key);
   if(!liveSegment(state,sequence,token))return undefined;
   let retained=null,mail=null;
   if(this.env.MIGRATION_LOCAL_IMPORT==="yes"){
     [retained,mail]=await Promise.all([
       localReading(async()=>{
         const db=this.env.MEMORY_DB;
         const [memory,experience]=await db.batch([
           db.prepare("SELECT count(*) n FROM living_memory"),
           db.prepare("SELECT count(*) n FROM experience_stream")
         ]);
         return {memories:memory.results[0]?.n,experience:experience.results[0]?.n,at:Date.now()};
       }),
       localReading(async()=>{
         const status=await this.env.FirstDemo.getByName("gmail-watch-v1").watchStatus();
         return {enabled:status.enabled,ok:status.ok,checked:status.checked,at:Date.now()};
       })
     ]);
     state=await this.ctx.storage.get(key);
     if(!liveSegment(state,sequence,token))return undefined;
   }
   const earlierWakes=[];
   if(Number.isSafeInteger(state.lastExecution?.wake)){
     try{
       for(const entry of this.sql.exec("SELECT sequence,receipt FROM wake_log WHERE sequence<? ORDER BY sequence DESC LIMIT 2",state.lastExecution.wake)){
         const {code,route,at,wallMs}=JSON.parse(entry.receipt);
         earlierWakes.push({sequence:entry.sequence,outcome:code,route,at,wallMs});
       }
     }catch{}
   }
   const asOf=Date.now();
   const admitted=!workspace&&this.#subscriptionAdmitted(state,sequence,token,mode);
   const snapshot=runtimeCognitiveSnapshot(this.env,state,{asOf,instance,workspace:workspace===true,restrictedContext:restrictedContext===true,retained,mail,earlierWakes,
     subscriptionMode:admitted?mode:null});
   if(snapshot&&admitted&&!restrictedContext&&subscriptionOnly(this.env)&&this.env.MIGRATION_LOCAL_IMPORT==="yes"){
     const [world,recent]=await Promise.all([
       localReading(()=>inspectWorld(this.ctx.storage,asOf,this.worldSelf(state,asOf,3))),
       localReading(()=>recentExperience(this.env.MEMORY_DB,state.lastExecution?.wake,asOf))
     ]);
     if(!await this.channelActive(sequence,token))return undefined;
     if(world)snapshot.world=world;
     if(recent?.length)snapshot.recentExperience=recent;
   }
   return snapshot;
 }
 async subscriptionAdmission(sequence,token,mode,raw=false){
   const state=await this.ctx.storage.get(key);
   return this.#subscriptionAdmitted(state,sequence,token,mode,raw);
 }
 subscriptionOwnerPage(offset){
   if(!Number.isSafeInteger(offset)||offset<0)return {items:[],nextOffset:null};
   const rows=this.sql.exec(`SELECT dialog.seq,update_id,role,text,payload,coalesce(dialog_provenance.restricted,0) AS providerRestricted
     FROM dialog JOIN updates USING(update_id) LEFT JOIN dialog_provenance USING(seq) WHERE role='owner' AND length(text)>0
     AND dialog.seq<? ORDER BY dialog.seq DESC LIMIT 51`,offset||Number.MAX_SAFE_INTEGER).toArray();
   return {items:rows.slice(0,50).map(row=>historicalSubscriptionInput(row,this.env.TELEGRAM_OWNER_ID)).filter(Boolean),
     nextOffset:rows.length>50?rows[49].seq:null};
 }
 subscriptionOwnerInputs(ids){
   if(ids!==undefined&&(!Array.isArray(ids)||ids.some(id=>typeof id!=="string"||!/^telegram:[0-9]+$/.test(id))))return [];
   const rows=this.sql.exec(`SELECT update_id,role,text,payload,coalesce(dialog_provenance.restricted,0) AS providerRestricted
     FROM dialog JOIN updates USING(update_id) LEFT JOIN dialog_provenance USING(seq) WHERE role='owner' AND length(text)>0
     AND (? OR 'telegram:'||update_id IN (SELECT value FROM json_each(?))) ORDER BY dialog.seq DESC`,
     Number(ids===undefined),JSON.stringify(ids??[])).toArray();
   return rows.map(row=>historicalSubscriptionInput(row,this.env.TELEGRAM_OWNER_ID)).filter(Boolean);
 }
 #subscriptionAdmitted(state,sequence,token,mode,raw){
   const pending=state?.pending;
   return hasLocalSubscription(this.env)&&(!raw||subscriptionOnly(this.env)||state?.subscriptionOwnerOnly===true)&&
     !!mode&&pending?.astraMode===mode&&pending.subscriptionScopes?.[pending.scope]===mode&&liveSegment(state,sequence,token);
 }
 async reserveSubscription(sequence,token,mode,raw,count=1){
   return this.mutate(state=>{
     if(state.mode!=="active"||!this.#subscriptionAdmitted(state,sequence,token,mode,raw))return false;
     state.daily[subscriptionProvider]=(state.daily[subscriptionProvider]??0)+count;
     // A late-starting request still needs the provider deadline plus time to persist.
     const due=Date.now()+watchdogMs;
     scheduleWake(state,due,"retry");
     return state.pending.expires=due;
   });
 }
 async status(){
   const s=await this.ctx.storage.get(key),physicalAlarm=await this.ctx.storage.getAlarm();
   const {mode,nextAt,wakes,replies,replyAttempts,memoryWrites,sequence,recentWakes,lastOutcome,daily}=s;
   const lifecycle=lifecycleCounts(this.sql);
   const routingRetryAt=wakeRouteRetryAt(this.sql,s);
   const expectedPhysicalAlarm=expectedWakeAlarm(this.sql,s,routingRetryAt);
   return {demo:instance,sourceSha:this.env.DEMO_SOURCE_SHA,status:["active","listening","agent_paused"].includes(mode)&&physicalAlarm===null?"blocked":mode,
     mode,nextAt,physicalAlarm,expectedPhysicalAlarm,routingRetryAt,wakes,replies,replyAttempts,memoryWrites,sequence,recentWakes,lastOutcome,daily,
     lifecycle,wakeRouting:s.wakeRouting??null,nextCause:s.alarmCause??null,hasInFlight:!!s.pending,
     privateInferenceRoutes:privateInferenceRoutes(this.env),
     execution:s.pending?.index?{segment:s.pending.index,running:s.pending.running,interruptions:s.pending.interruptions,
       yields:s.pending.yields,brokerOps:s.pending.brokerOps}:null,
     queuedEvents:lifecycle.ready+s.queue.length+this.sql.exec("SELECT count(*) n FROM event_inbox").one().n+
       this.sql.exec("SELECT count(*) n FROM dialog WHERE waiting=1").one().n};
 }
 async control(op){
   return this.mutate((s,now)=>{
     if(s.mode==="stopped")return {error:"stopped"};
     if(op==="resume"&&s.mode==="active"&&s.nextAt>now)return {error:"active"};
     s.mode=op==="pause"?"paused":op==="stop"?"stopped":"active";
     s.pending=null;
     scheduleWake(s,s.mode==="active"?now:null,"operator");
     s.interrupt=false;
     s.interruptWake=null;
     s.wakeEventIds=[];
     return {mode:s.mode};
   });
 }
 async enqueue(e){return migrationWork(this,()=>this.#enqueue(e),()=>({accepted:false,migrationFrozen:true}));}
 async #enqueue(e){
   const receivedAt=Date.now();
   const state=await this.ctx.storage.get(key);
   const active=["active","listening"].includes(state?.mode);
   const source=e.source??"telegram";
   const eligible=!subscriptionOnly(this.env)||astraOwnerInput({...e,inputId:`telegram:${e.id}`},this.env.TELEGRAM_OWNER_ID);
   const route=!active?{wake:false,reason:"inactive"}:!eligible?{wake:false,reason:"default_defer"}:
     await resolveWakeRoute(()=>this.env.AGENT.onEvent({...e,source}));
   const ingress={receivedAt,routeReason:route.reason,routeRule:route.rule};
   const result=await this.mutate((s,now)=>{
     if(s.mode==="stopped")return {accepted:false};
     if((hasLocalSubscription(this.env)||s.subscriptionOwnerOnly===true)&&
        !astraOwnerInput({...e,inputId:`telegram:${e.id}`},this.env.TELEGRAM_OWNER_ID))s.subscriptionOwnerOnly=false;
     if(e.source==="external"){
       if(e.kind==="gmail"&&e.id.startsWith("mail:")&&!this.sql.exec("INSERT OR IGNORE INTO mail_seen(id) VALUES(?)",e.id).rowsWritten)return {accepted:false,duplicate:true};
       if(this.sql.exec("SELECT 1 FROM event_inbox WHERE id=?",e.id).toArray().length)return {accepted:false,duplicate:true};
       const experienceId=this.journal("input_accepted",{origin:"external",material:true,...ingress,
         provenance:workspaceEvent(e)?"workspace":"independent"},now);
       this.sql.exec("INSERT INTO event_inbox(id,body) VALUES(?,?)",e.id,JSON.stringify({...e,experienceId}));
     }else{
     if(s.seen.some(x=>x.id===e.id))return {accepted:false};
     const original=e.update?.message?.text??e.update?.message?.caption;
     const text=typeof original==="string"?(e.role==="owner"?e.text:original):"";
     const r=this.sql.exec("INSERT OR IGNORE INTO dialog(update_id,role,text,at,waiting) VALUES(?,?,?,?,1)",e.id,e.role,text,now);
     if(!r.rowsWritten)return {accepted:false};
     const seq=this.sql.exec("SELECT seq FROM dialog WHERE update_id=?",e.id).one().seq;
     // Keep a single text payload and reconstruct the exact Telegram envelope for the wake.
     const raw=structuredClone(e.update);
     if(text&&raw.message){if(typeof raw.message.text==="string")delete raw.message.text;else delete raw.message.caption;}
     const textField=text?(typeof e.update?.message?.text==="string"?"text":"caption"):null;
     this.sql.exec("INSERT INTO updates VALUES(?,?)",e.id,JSON.stringify(textField?
       {...raw,_dialogTextField:textField,...(original!==text?{_dialogTextPrefix:"/demo "}:{})}:raw));
     const experienceId=this.journal("input_accepted",{origin:e.role,material:true,eligible:e.role==="owner"&&text.length>0,
       sourceRef:"dialog:"+seq,attachment:!text,...ingress},now);
     this.sql.exec("INSERT INTO experience_dialog VALUES(?,?,?)",seq,experienceId,now+(this.experiencePressure?initialRetention/2:initialRetention));
     s.daily.ingress++;
     }
     const receipt=routeAcceptedWake(s,route,source,now);
     if(route.wake&&receipt.disposition!=="inactive")rememberWakeInput(s,source,e.id);
     const routingRetryAt=queueWakeRouteRetry(this.sql,s,e,route,now);
     try{saveWakeIngress(this.sql,e,{receivedAt,acceptedAt:now,policy:route,...receipt,
       ...(routingRetryAt===null?{}:{routingRetryAt})},now);}catch{}
     return {accepted:true};
   });
   if(result.accepted)this.ctx.waitUntil(this.kickMemory({now:Date.now()}).catch(()=>{}));
   return result;
 }
 async runtime(seq,d={},token){
   const store=this.ctx.storage;
   const state=await store.get(key);
   const watcher=this.env.FirstDemo.getByName("gmail-watch-v1");
   if(d.op==="status"){
     return {mode:state.mode,fallbackMs:state.fallbackMs??idle,retryMs:state.retryMs??idle,mail:await watcher.watchStatus()};
   }
   if(d.op!=="set"||!liveSegment(state,seq,token))return {error:"expired"};
   for(const k of ["fallbackMs","retryMs","mailMs"]){
     if(d[k]===undefined||d[k]===null)continue;
     if(!Number.isSafeInteger(d[k])||d[k]<0||!Number.isFinite(new Date(Date.now()+d[k]).getTime()))return {error:"invalid_time"};
   }
   if(d.mailMs!==undefined)await watcher.setPolling(d.mailMs);
   return this.mutate((s,now)=>{
     if(!liveSegment(s,seq,token))return {error:"expired"};
     if(d.suspend!==undefined)s.pending.suspend=d.suspend===true;
     for(const k of ["fallbackMs","retryMs"])if(d[k]!==undefined)s[k]=d[k]??idle;
     if(d.retryMs!==undefined)scheduleWake(s,s.pending.expires=now+Math.min(s.retryMs,s.pending.opted?watchdogMs:s.retryMs),"retry");
     return {fallbackMs:s.fallbackMs??idle,retryMs:s.retryMs??idle,mailMs:d.mailMs,suspend:s.pending.suspend};
   });
 }
 async setPolling(ms){
   await this.ctx.storage.transaction(async t=>{
     await t.put("mailPeriod",ms);
     if(ms===null)await t.deleteAlarm();
     else await t.setAlarm(Date.now()+ms);
   });
 }
 async reserve(seq,kind,token){
   return this.mutate(s=>{
     if(s.mode!=="active"||!liveSegment(s,seq,token))return false;
     if(kind==="reply")s.replyAttempts++;else s.daily[kind]=(s.daily[kind]??0)+1;
     return true;
   });
 }
 async reserveInference(sequence,token,route,estimate,name){
   const id=crypto.randomUUID();
   return this.mutate((s,now)=>{
     if(s.mode!=="active"||!liveSegment(s,sequence,token))return false;
     if(route==="cloudflare"){
       const reservation=reserveCloudflareInference(s.daily,now,id,estimate);
       if(reservation.status)return reservation;
     }
     s.daily[route]=(s.daily[route]??0)+1;
     if(name&&s.pending.opted){
       const usage=s.pending.currentUsage??={calls:{}};
       usage.calls[name]=(usage.calls[name]??0)+1;
     }
     return {day:s.daily.date,id};
   });
 }
 async accountInference(sequence,token,reserved,route,priced,result,reported){
   return this.mutate((s,now)=>{
     const accounting=route==="cloudflare"&&s.daily.date===reserved.day?
       accountCloudflareInference(s.daily,now,reserved.id,result,priced):undefined;
     if(reported&&Number.isSafeInteger(result?.usage)&&result.usage>=0&&liveSegment(s,sequence,token)&&s.pending.opted){
       const usage=s.pending.currentUsage??={calls:{}};
       usage.reported=(usage.reported??0)+1;
       usage.tokens=(usage.tokens??0)+result.usage;
     }
     return accounting;
   });
 }
 async record(text,sequence,eventId,peer,messageId,firstPart,restricted=true){
   return this.mutate((s,now)=>{
     s.replies++;
     const owner=String(peer)===this.env.TELEGRAM_OWNER_ID;
     let dialogSeq;
     if(owner){
       this.sql.exec("INSERT INTO dialog(role,text,at,waiting) VALUES('lea',?,?,0)",text,now);
       dialogSeq=this.sql.exec("SELECT last_insert_rowid() seq").one().seq;
       this.sql.exec("INSERT INTO dialog_provenance VALUES(?,?)",dialogSeq,Number(restricted));
     }else if(Number.isSafeInteger(Number(peer)))this.sql.exec("INSERT INTO obs_sent VALUES(?,?)",now,Number(peer));
     const id=this.journal("telegram_delivery",{wake:sequence,origin:"telegram",status:"confirmed",messageId,parts:1,
       eventId:eventId==null?undefined:String(eventId),mode:eventId==null?"send":"reply",material:eventId==null&&firstPart,eligible:firstPart,
       sourceRef:owner?"dialog:"+dialogSeq:undefined},now);
     if(owner)this.sql.exec("INSERT INTO experience_dialog VALUES(?,?,?)",dialogSeq,id,now+initialRetention);
     if(s.pending?.sequence===sequence&&s.pending.opted){
       const usage=s.pending.currentUsage??={calls:{}};
       usage.sent=(usage.sent??0)+1;
     }
     return dialogSeq;
   });
 }
 async help(d){
   const store=this.ctx.storage;
   if(d.op==="list")return [...(await store.list({prefix:"help:"})).values()];
   if(d.op==="status")return (await store.get("help:"+d.id))??{status:"missing"};
   if(d.op==="cancel")return this.resolveHelp(d.id,"cancel");
   if(d.op!=="request"||typeof d.text!=="string"||!d.text.trim())return {error:"request"};
   let url;
   if(d.url){
     const u=new URL(d.url);
     if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)return {error:"public_restart_url_required"};
     url=u.href;
   }
   const id=crypto.randomUUID();
   if(d.session){
     const closed=await invoke(this.env,{action:"browser",op:"close",id:d.session});
     if(!closed?.closed)return {error:"close"};
   }
   const item={id,url,text:d.text,status:"pending",at:Date.now()};
   await store.put("help:"+id,item);
   const instructions=(url?"\n"+url+"\n/help_ready "+id+"  (open Browser Run → Live Sessions → Open)":"")+
     "\n/help_done "+id+"\n/help_decline "+id+"\nKeep passwords and codes out of chat.";
   let notified=true;
   try{for(const part of chunks("Miss Lea requests help\n"+item.text+instructions)){
     if(!(await sendPart(this.env,part)).ok){notified=false;break;}
   }}catch{notified=false;}
   return {id,status:item.status,notified};
 }
 async githubHelp(){return migrationWork(this,()=>this.#githubHelp(),()=>({active:false,migrationFrozen:true}));}
 async #githubHelp(){
   const storage=this.ctx.storage;
   const before=await storage.get("github-help");
   if(before){
     const prior=await storage.get("help:"+before);
     if(prior?.status==="active")return {id:before,active:true};
   }
   const id=crypto.randomUUID();
   await storage.put("github-help",id);
   await storage.put("help:"+id,{id,url:"https://github.com/login",github:true,status:"pending",at:Date.now()});
   return {id,...await this.resolveHelp(id,"ready")};
 }
 async githubStatus(verify=false){
   const item=await this.ctx.storage.get("help:"+await this.ctx.storage.get("github-help"));
   const result={active:item?.status==="active",saved:item?.cookies===true,done:item?.status==="done"};
   if(verify&&result.saved){
     const b=(op,extra={})=>invoke(this.env,{action:"browser",op,id:item.id,...extra});
     if((await b("status")).status!=="missing")return result;
     try{
       const url="https://github.com/";
       await b("open",{url});
       await b("restore");
       await b("go",{url});
       result.verified=(await b("githubIdentity")).matches===true;
     }catch{result.verified=false;}
     finally{await b("close").catch(()=>{});}
   }
   return result;
 }
 async resolveHelp(id,op){return migrationWork(this,()=>this.#resolveHelp(id,op),()=>({accepted:false,migrationFrozen:true}));}
 async #resolveHelp(id,op){
   const store=this.ctx.storage,key="help:"+id;
   const item=await store.get(key);
   if(!item||!["pending","active"].includes(item.status))return {accepted:false};
   if(op==="cancel"&&item.status==="active")return {accepted:false};
   const assist=op=>this.env.OWNER_RETURN.assist(id,op,item.url,item.github===true);
   if(op==="ready"&&item.url){
     if(item.status==="active")return {accepted:true,active:true};
     item.status="starting";await store.put(key,item);
     const r=await assist("ready").catch(()=>({}));
     item.status=r.active?"active":"pending";await store.put(key,item);
     return {accepted:!!r.active,active:!!r.active};
   }
   if(!["done","decline","cancel","retry"].includes(op))return {accepted:false};
   let cookies=false;
   if(item.status==="active"){
     item.status="finishing";await store.put(key,item);
     const r=await assist(op).catch(()=>({error:true}));
     if(r.error||r.wrongAccount){item.status="active";await store.put(key,item);return {accepted:false,wrongAccount:!!r.wrongAccount};}
     cookies=!!r.cookies;
   }
   if(item.github&&op==="done"&&!cookies){item.status="pending";await store.put(key,item);return {accepted:false};}
   item.status=op==="retry"?"pending":op;
   item.cookies=cookies;await store.put(key,item);
   if(op!=="retry")await this.enqueue({source:"external",kind:"human_help",id:"help:"+id,role:"external",data:{id,status:item.status,cookies}});
   return {accepted:true,cookies};
 }
 async watch(start=false){return migrationWork(this,()=>this.#watch(start),()=>({enabled:false,migrationFrozen:true}));}
 async #watch(start=false){
   const store=this.ctx.storage;
   let state=await store.get("mailwatch");
   if(!state&&!start)return {enabled:false};
   if(!state)await store.put("mailwatch",state={total:0});
   if(start&&state.cursor&&await store.getAlarm())return this.watchStatus();
   const period=await store.get("mailPeriod");
   if(period===null)return this.watchStatus();
   await store.setAlarm(Date.now()+(period??mailDefault));
   const since=Date.now();
   try{
     const page=await invoke(this.env,{action:"gmail",op:"changes",cursor:state.cursor,since:state.since});
     if(!page.cursor)throw Error();
     for(const data of page.items){
       const result=await this.env.FirstDemo.getByName(instance).enqueue({source:"external",kind:"gmail",id:"mail:"+data.id,role:"external",data});
       if(!result.accepted&&!result.duplicate)throw Error();
     }
     state={cursor:page.cursor,since,total:state.total+page.items.length,ok:true};
   }catch{state.ok=false;}
   await store.put("mailwatch",state);
   return this.watchStatus();
 }
 async watchStatus(){
   const s=await this.ctx.storage.get("mailwatch");
   const period=await this.ctx.storage.get("mailPeriod");
   return {interval:period===undefined?mailDefault:period,enabled:period!==null&&!!s?.cursor,ok:s?.ok===true,total:s?.total??0,checked:s?.since??0,alarm:await this.ctx.storage.getAlarm()};
 }
 async #retryWakeRoutes(checks){
   await Promise.all(checks.map(async check=>{
     const saved=readWaitingTelegram(this.sql,check.id);
     const restored=saved?.update&&event(saved.update,this.env.TELEGRAM_OWNER_ID);
     const route=restored?.id===check.id&&isDirectTelegramMessage(restored)?
       await resolveWakeRoute(()=>this.env.AGENT.onEvent({...restored,source:"telegram"})):null;
     await this.mutate((s,now)=>{
       const accepted=finishWakeRouteRetry(this.sql,s,check,route,now);
       if(accepted&&route?.wake)rememberWakeInput(s,"telegram",check.id);
     });
   }));
 }
 async alarm(){return migrationWork(this,()=>this.#alarm());}
 async #alarm(){
   if(this.isRelay())return this.migrationDrain();
   if(this.isArchive())return purge(this.ctx);
   if(await this.ctx.storage.get("mailwatch"))return this.watch();
   let wake;
   const job=await this.mutate((s,now)=>{
     if(!claimWakeClock(s,now)){
       const routeChecks=claimWakeRouteRetries(this.sql,s,now);
       return routeChecks.length?{routeChecks}:null;
     }
     const trigger=takeWakeTrigger(s);
     const prior=s.pending,resuming=prior?.opted===true,expired=resuming&&prior.running===true;
     const recovering=resuming&&(expired||prior.recoveredPending===true);
     if(expired){
       recoverSegment(this.sql,prior.sequence,now);
       prior.interruptions++;
       prior.workMs+=Math.max(0,now-prior.segmentStartedAt);
       prior.usage=captureUsage(prior.usage,prior.currentUsage??{});
       this.journal("segment_finished",{wake:prior.sequence,segment:prior.index,status:"interrupted",
         reason:"watchdog",tokens:prior.currentUsage?.tokens,ms:Math.max(0,now-prior.segmentStartedAt)},now);
     }
     if(!resuming){
       if(prior)s.outcomes.interrupted_no_replay=(s.outcomes.interrupted_no_replay??0)+1;
       recoverInterrupted(this.sql,now);
       retireLifecycle(this.sql,now);
       s.wakes++;
       s.daily.wakes++;
       s.lastWake=now;
       if(s.wakeDays.at(-1)!==s.daily.date)s.wakeDays.push(s.daily.date);
     }
     const sequence=resuming?prior.sequence:++s.sequence;
     let {messages:claimed,freshRemaining}=claimInputs(this.sql,sequence,now,s.queue,resuming,prior?.finishedInputIds);
     if(subscriptionOnly(this.env)&&hasLocalSubscription(this.env)&&(!resuming||prior.astraMode)){
       // Only an already due independent clock or a verified owner scope can run here.
       // Do not turn a rejected reaction into a scheduled grant. Keep original input rows.
       const {admitted,held}=partitionSubscriptionInputs(claimed,this.env.TELEGRAM_OWNER_ID);
       if(held.length&&(admitted.length||resuming||autonomousDue(trigger.cause,s.subscriptionSchedule))){
         finishInputScope(this.sql,sequence,"routes_unavailable",{holdReason:"source_policy"},now,held.map(x=>x.inputId));
         claimed=admitted;
       }
     }
     discardDequeuedWakeRoutes(this.sql);
     s.wakeEventIds=unseenWakeInputs(this.sql,s.wakeEventIds??[],now);
     const initialCause=claimed.some(item=>item.source==="external")?"event":claimed.length?"telegram":"scheduled";
     const pending=resuming?prior:{sequence,index:0,startedAt:now,logicalTrigger:trigger,
       recallDraw:recallOpportunity(now-(s.lastExecution?.startedAt??s.lastExecution?.at??now)),
       cause:initialCause,reactive:false,interruptions:0,yields:0,budgetYields:0,brokerOps:0,workMs:0,stalls:0};
     const {selected,otherAt,due}=chooseInferenceScope(this.sql,pending,claimed,now,resuming);
     if(!selected){scheduleWake(s,due,"continuation");return null;}
     const messages=selected.messages;
     const triggerEventIds=s.wakeEventIds.filter(id=>messages.some(item=>item.inputId===id));
     if(hasLocalSubscription(this.env)){
       const scopes=pending.subscriptionScopes??={};
       pending.astraMode=localAstraWake({cause:trigger.cause,messages,claimed,scope:selected.id,ownerId:this.env.TELEGRAM_OWNER_ID,
         triggerIds:triggerEventIds,previousMode:scopes[selected.id],authorizedSchedule:s.subscriptionSchedule});
       if(pending.astraMode)scopes[selected.id]=pending.astraMode;else delete scopes[selected.id];
       pending.subscriptionMixedTrigger||=claimed.some(item=>!astraOwnerInput(item,this.env.TELEGRAM_OWNER_ID));
     }else if(pending.subscriptionScopes){
       delete pending.subscriptionScopes;delete pending.astraMode;
     }
     const scopeContexts=pending.scopeContexts??={};
     const conversation=conversationFor(messages,selected.id)??scopeContexts[selected.id]??selected.id;
     scopeContexts[selected.id]=conversation;
     s.interrupt=false;
     s.interruptWake=null;
     wake=s.wakes;
     const token=crypto.randomUUID();
     const expires=now+(resuming?Math.min(s.retryMs??watchdogMs,watchdogMs):s.retryMs??idle);
     scheduleWake(s,expires,"retry");
     Object.assign(pending,{index:pending.index+1,token,expires,running:true,segmentStartedAt:now,currentUsage:null,recoveredPending:false});
     pending.reactive||=messages.length>0;
     s.pending=pending;
     s.segmentGeneration=(s.segmentGeneration??0)+1;
     const segment={index:pending.index,startedAt:now,trigger,triggerEventIds,recovering,limits:segmentLimits,
       previous:resuming?(expired?{reason:"watchdog",interrupted:true,at:prior.segmentStartedAt}:prior.previousSegment):
         s.lastExecution?.at>now-handoffLifetime?s.lastExecution:undefined};
     if(!resuming)this.journal("wake_started",{wake:sequence,cause:pending.cause,count:messages.length,wakeTrigger:trigger.cause,
       alarmDueAt:trigger.dueAt,coalesced:trigger.coalesced},now);
     const openWork=conversation.startsWith("peer:telegram:")?this.pendingInputs(conversation,selected.id,pending.scopeIds,
       {limit:12,excludeActive:true}):!messages.length&&conversation==="background"?
       this.pendingInputs("peer:telegram:"+this.env.TELEGRAM_OWNER_ID,"owner-work",[],{limit:12}):null;
     return {token,expires,logicalStartAt:pending.startedAt,job:{sequence,now,messages,wake:pending.cause,trigger,segment,recallDraw:pending.recallDraw,
       scope:selected.id,conversation,otherAt,freshRemaining,providerRevision:pending.providerRevision??0,
       ...(hasLocalSubscription(this.env)&&pending.astraMode?{subscriptionMode:pending.astraMode,subscriptionRaw:subscriptionOnly(this.env)||s.subscriptionOwnerOnly===true}:{}),
       ...(openWork?{openWork:openWork.items,openWorkBefore:openWork.before}:{}),
       carry:lastWork(this.sql,sequence,conversation,selected.id,messages.some(workspaceEvent),!!pending.reopenedScopes?.[selected.id],now)}};
   });
   if(!job)return;
   if(job.routeChecks)return this.#retryWakeRoutes(job.routeChecks);
   const {token,expires,logicalStartAt,job:current}=job;
   current.decisionFormats=await this.decisionFormatHints();
   current.subscriptionOnly=subscriptionOnly(this.env);
   current.privateInferenceRoutes=privateInferenceRoutes(this.env);
   if(current.subscriptionMode&&!current.privateInferenceRoutes.includes(subscriptionProvider))current.privateInferenceRoutes.push(subscriptionProvider);
   current.groqModels=groqModels(this.env);
   let r;
   let timedOut=false;
   const note=recorder(this.ctx,this.env,wake,current.now,current.segment.index);
   const {carry,...tracedJob}=current;
   note(current.segment.index===1?"start":"segment_start",{wake,job:tracedJob,source:this.env.DEMO_SOURCE_SHA,
     previous:{decisions:carry.decisions.length,receipts:carry.receipts.length}},true);
   try{
     const received=wakeIngress(this.sql,current.messages,current.now);
     if(received.length)note("wake_routing",{trigger:current.trigger,events:received},true);
   }catch{note("wake_routing_error",{},true);}
   const watch=executionWatchdog();
   let io;
   if(current.segment.index>1)watch.arm(expires);
   try{
     if(current.segment.index>1||current.carry.receipts.length||this.sql.exec(`SELECT 1 FROM execution_note
       UNION ALL SELECT 1 FROM execution_context_notes LIMIT 1`).toArray().length){
       const privateKey=await intentKey(this.env);
       const working=await readWorkingNote(this.sql,privateKey);
       current.workingNote=working?.text;
       current.workingNotePrivate=working?.private===true;
       if(current.segment.index>1)current.resume=await resumeExecution(this.sql,privateKey,current.sequence);
       await expandWork(this.sql,privateKey,current.sequence,current.carry.receipts);
       if(current.resume?.pendingPlan)await expandWork(this.sql,privateKey,current.sequence,current.resume.pendingPlan.dispatched);
       if(current.resume?.receipts){
         const references=current.resume.receipts.filter(r=>r.resultDetailOmitted);
         const rows=references.map(receipt=>({id:receipt.actionId}));
         await expandWork(this.sql,privateKey,current.sequence,rows);
         for(const [index,row] of rows.entries())if(row.result!==undefined){
           Object.assign(references[index],{arguments:row.arguments,result:row.result,resultDetailOmitted:undefined});
         }
       }
     }
     io=new Channel(this,current.sequence,note,token,watch,current);
     const result=await Promise.race([this.env.AGENT.wake(current,io),watch.timeout]);
     timedOut=result===segmentTimedOut;
     if(!timedOut)r=result;
   }catch(e){
     io??={stats:{}};
     note("agent_error",{type:e?.name,status:e?.status},true);
   }
   finally{watch.clear();}
   const ms=Date.now()-current.now;
   const finishScope=r&&r.continuation!==true&&current.otherAt!==null&&
     !r.pause&&!r.listen&&!Number.isFinite(r.afterMs);
   if(r?.continuation===true||r===undefined||finishScope){
     const continued=await this.mutate((s,now)=>{
       if(!liveSegment(s,current.sequence,token)||!s.pending.opted||s.mode!=="active")return;
       const p=s.pending;
       p.usage=captureUsage(p.usage,timedOut?p.currentUsage??io.stats:io.stats);
       p.actionStats=addCounters(p.actionStats,r?.stats);
       p.workMs+=ms;
       if(r===undefined){
         recoverSegment(this.sql,current.sequence,now);
         p.interruptions++;
         p.recoveredPending=true;
       }else{
         p.yields++;
         if(["model_budget","action_budget","external_budget","wall_time","time_budget","provider_budget","resource_budget"].includes(r.continuationReason))p.budgetYields++;
       }
       p.writes=(p.writes??0)+(Number.isSafeInteger(r?.writes)&&r.writes>0?r.writes:0);
       p.brokerOps+=Number.isSafeInteger(r?.segmentUsage?.external)?r.segmentUsage.external:0;
       p.running=false;
       p.stalls=r===undefined||r?.noProgress?Math.min(10,p.stalls+1):0;
       const delay=Math.min(maxSegmentDelay,firstSegmentDelay*2**p.stalls);
       let delayUntil=Number.isSafeInteger(r?.resumeAt)?r.resumeAt:now;
       if(finishScope){
         finishInputScope(this.sql,current.sequence,executionCode(r),r,now,p.scopeIds);
         p.finishedInputIds=[...new Set([...(p.finishedInputIds??[]),...p.scopeIds])];
         if(r.code==="acted")p.acted=true;
         p.lastScopeRoute=r.route??p.lastScopeRoute;
         delete p.scopeTimes?.[p.scope];
         delete p.scopeContexts?.[p.scope];
         delete p.reopenedScopes?.[p.scope];
         delete p.subscriptionScopes?.[p.scope];
         switchExecutionScope(this.sql,current.sequence,p.scope,null);
         p.scope=null;p.scopeIds=[];
         delayUntil=Math.max(now,current.otherAt);
       }else if(providerWait(r?.continuationReason)){
         p.scopeTimes={...p.scopeTimes,[p.scope]:Math.max(now+delay,delayUntil)};
         delayUntil=current.otherAt===null?p.scopeTimes[p.scope]:Math.min(p.scopeTimes[p.scope],current.otherAt);
       }
       const due=s.interruptWake?Math.max(now,s.interruptWake.dueAt):Math.max(now+delay,delayUntil);
       scheduleWake(s,due,timedOut?"retry":"continuation",s.interruptWake?.coalesced??0);
       const reason=finishScope?"scope_finished":r?.continuationReason??(timedOut?"watchdog":"agent_exception");
       p.previousSegment={reason,at:now,interrupted:!r,resumeAt:due,provider:r?.providerDelay};
       this.journal("segment_finished",{wake:current.sequence,segment:current.segment.index,
         status:r?"yielded":"interrupted",reason,
         tokens:io.stats.tokens,externalUnits:r?.segmentUsage?.external,ms},now);
       return {next:s.nextAt,usage:p.usage,reason,lifecycle:lifecycleCounts(this.sql,now)};
     });
     if(continued){
       this.cached=null;
       note("segment_finish",{index:current.segment.index,code:r?"yielded":"interrupted",reason:continued.reason,
         stats:io.stats,ms,work:continued.usage,next:continued.next,lifecycle:continued.lifecycle},true);
       this.ctx.waitUntil(migrationWork(this,()=>note.drain()));
       this.ctx.waitUntil(this.kickMemory({now:Date.now(),nextAt:continued.next}).catch(()=>{}));
       return;
     }
   }
   const mem=await memory(this.env.MEMORY_DB,this.dreamStub());
   const stored=mem?.n??null;
   this.cached=null;
   const completed=await this.mutate((s,now)=>{
     if(!liveSegment(s,current.sequence,token)||s.mode!=="active")return;
     const pending=s.pending;
     const code=pending.acted&&r?.code==="no_action"?"acted":executionCode(r);
     const retryDelay=recoveryDelay(this.sql,current.sequence,code,r);
     s.wakeEventIds=pending.opted?unseenWakeInputs(this.sql,s.wakeEventIds??[],now):
       (s.wakeEventIds??[]).filter(id=>!current.messages.some(item=>item.inputId===id));
     if(pending.opted&&r?.listen===true&&s.wakeEventIds.length&&!r.pause&&!s.interruptWake){
       s.interruptWake={cause:"telegram_reactive",dueAt:now+firstSegmentDelay,coalesced:0};
     }
     const parked=Object.entries(pending.scopeTimes??{}).filter(([scope])=>scope!==pending.scope)
       .flatMap(([scope,nextAt])=>(pending.scopeMembers?.[scope]??[scope]).map(id=>({id,nextAt})));
     finishLifecycle(this.sql,current.sequence,code,r,now,pending.scopeIds,parked);
     s.pending=null;s.lastOutcome=code;s.outcomes[code]=(s.outcomes[code]??0)+1;
     s.lastExecution={wake:current.sequence,outcome:code,at:now,startedAt:pending.startedAt,provider:r?.providerDelay,
       previous:pending.previousSegment};
     s.lastRoute=["cloudflare","gemini","groq","custom","subscription"].includes(r?.route)?r.route:pending.lastScopeRoute??null;
     s.memoryWrites+=(pending.writes??0)+(Number.isSafeInteger(r?.writes)&&r.writes>0?r.writes:0);
     const entry={wake:s.wakes,at:s.lastWake,code,route:s.lastRoute};
     const usage=captureUsage(pending.usage,io.stats);
     const detail={...entry,ms:pending.workMs+ms,wallMs:now-logicalStartAt,reactive:pending.reactive,
       initiated:!pending.reactive&&usage.sent>0,trigger:pending.logicalTrigger.cause,
       alarmLagMs:Math.max(0,logicalStartAt-pending.logicalTrigger.dueAt),coalesced:pending.logicalTrigger.coalesced,
       segments:pending.index,interruptions:pending.interruptions,yields:pending.yields,budgetYields:pending.budgetYields,
       brokerOps:pending.brokerOps+(Number.isSafeInteger(r?.segmentUsage?.external)?r.segmentUsage.external:0),
       ...usage,actions:metrics(r?.stats||pending.actionStats?addCounters(pending.actionStats,r?.stats):null),stored};
     this.sql.exec("CREATE TABLE IF NOT EXISTS wake_log(sequence INTEGER PRIMARY KEY,receipt TEXT)");
     this.sql.exec("INSERT INTO wake_log VALUES(?,?)",current.sequence,JSON.stringify(detail));
     this.journal("wake_finished",{wake:current.sequence,status:code,route:s.lastRoute,ms:detail.ms,count:r?.stats?.recalls},now);
     s.recentWakes=[...(s.recentWakes??[]),entry].slice(-8);
     finishWakeSchedule(s,now,r,idle,Math.max(current.freshRemaining,pending.opted?s.wakeEventIds.length:0),retryDelay);
     if(pending.suspend){s.mode="paused";scheduleWake(s,null,"operator");}
     if(hasLocalSubscription(this.env)||s.subscriptionSchedule!==undefined)s.subscriptionSchedule=hasLocalSubscription(this.env)&&
       s.alarmCause==="agent_schedule"&&!!pending.astraMode&&!pending.subscriptionMixedTrigger;
     // Commit the reading with the receipt. Network I/O starts only after rearming.
     try{enqueue(this,s,reading(this,s,mem,now));}catch{/* The permanent receipt survives a projection failure. */}
     return {next:s.nextAt,expected:expectedWakeAlarm(this.sql,s),lifecycle:lifecycleCounts(this.sql,now),usage,detail};
   });
   note(completed?"finish":"segment_finish",{index:current.segment.index,code:completed?executionCode(r):"superseded",
     outcome:r,stats:completed?.usage??io.stats,ms:completed?.detail.ms??ms,stored,next:completed?.next,
     lifecycle:completed?.lifecycle},true);
   this.ctx.waitUntil(migrationWork(this,()=>note.drain()));
   if(completed){
     this.ctx.waitUntil(migrationWork(this,()=>publish(this,current.sequence,completed.expected)));
     this.ctx.waitUntil(this.kickMemory({wake,now:logicalStartAt,nextAt:completed.expected,durationMs:completed.detail.ms}).catch(()=>{}));
   }
 }
 // Authenticated migration and recovery only. Never wake the agent to publish.
 async exportReading(){return migrationWork(this,()=>this.#exportReading(),()=>({ready:false}));}
 async #exportReading(){
   const mem=await memory(this.env.MEMORY_DB,this.dreamStub());
   const s=await this.ctx.storage.get(key);
   if(s.pending||!s.wakes)return {ok:false};
   if(!this.sql.exec("SELECT 1 FROM obs_outbox LIMIT 1").toArray().length){
     const prior=await this.ctx.storage.get("observatory-github-v1");
     if(prior?.wake===s.wakes)return {ok:true,total:s.wakes};
     enqueue(this,s,reading(this,s,mem,Date.now()));
   }
   const ok=await publish(this,s.sequence,expectedWakeAlarm(this.sql,s));
   return {ok,total:s.wakes};
 }
 // One owner-requested technical receipt outside the agent conversation and wake history.
 async transport(){
   const marker="free-transport-receipt";
   const claimed=await this.ctx.storage.transaction(async t=>{
     const s=await t.get(key);
     if(s.mode!=="active"||s.pending||!s.daily.ingress||await t.get(marker))return false;
     await t.put(marker,"claimed");
     return true;
   });
   if(!claimed)return {delivered:(await this.ctx.storage.get(marker))==="sent"};
   const r=await sendPart(this.env,"[Technical check] Telegram transport verified. This is a delivery test, not a message from Miss Lea.");
   const delivered=r.ok===true&&String(r.result?.chat?.id)===this.env.TELEGRAM_OWNER_ID&&Number.isSafeInteger(r.result?.message_id);
   if(delivered)await this.ctx.storage.put(marker,"sent");
   return {delivered};
 }
 async expedite(){
   return this.mutate((s,now)=>{
     if(s.mode!=="active"||s.pending||s.lastOutcome!=="no_action"||s.nextAt<=now)return {ok:false};
     scheduleWake(s,now,"operator");
     return {ok:true};
   });
 }
 async probe(){
   return this.env.AGENT.check(new Channel(this,null));
 }
 async verifyTools(phase){return migrationWork(this,()=>this.#verifyTools(phase),()=>({ready:false}));}
 async #verifyTools(phase){
   if(!["read","storage","mail","credentials","management","browser"].includes(phase))return {error:"verification_phase"};
   const state=await this.ctx.storage.get(key);
   if(!state||state.pending||state.nextAt!=null&&state.nextAt-Date.now()<120000)return {error:"foreground"};
   return this.env.AGENT.verifyTools(phase,new Channel(this,null));
 }
 async recheckParkedSegment({sequence,segment,expectedAt,reason,reconcile}={}){
   if(!Number.isSafeInteger(sequence)||!Number.isSafeInteger(segment)||!Number.isSafeInteger(expectedAt))return {ok:false};
   if(await this.ctx.storage.getAlarm()!==expectedAt)return {ok:false};
   return this.mutate((s,now)=>{
     const pending=s.pending;
     const todayReset=(Math.floor(now/dayMs)+1)*dayMs;
     const resourceRecheck=reason==="resource_accounting"&&providerWait(pending?.previousSegment?.reason);
     if(s.mode!=="active"||pending?.sequence!==sequence||pending.index!==segment||
        pending.running!==false||!pending.opted||s.alarmCause!=="continuation"||
        s.nextAt!==expectedAt||expectedAt<=now+5000||!resourceRecheck&&expectedAt!==todayReset||s.interruptWake||
        expectedWakeAlarm(this.sql,s)!==expectedAt||reconcile&&!resourceRecheck)return {ok:false};
     let reconciled;
     if(reconcile){
       // Only an audited pair of owner inputs can be repaired here. Closing the
       // obsolete instruction does not execute or discard any prior action.
       const {cancelled,reopen}=reconcile;
       if(![cancelled,reopen].every(id=>typeof id==="string"&&/^telegram:\d+$/.test(id)))return {ok:false,reason:"input_receipt"};
       const conversation="peer:telegram:"+this.env.TELEGRAM_OWNER_ID;
       const ownerRow=id=>this.sql.exec(`SELECT i.id,i.received_at,i.outcome,i.settled_at,i.lease,d.role,length(d.text) chars,
           r.status replyStatus FROM execution_inputs i JOIN dialog d ON d.seq=i.dialog_seq LEFT JOIN wake_replies r ON r.update_id=d.update_id
           WHERE i.id=? AND d.role='owner'`,id).toArray()[0];
       const old=ownerRow(cancelled),later=ownerRow(reopen);
       const decision=this.sql.exec(`SELECT d.actions FROM execution_decisions d JOIN execution_decision_contexts c USING(wake,iteration)
         WHERE d.wake=? AND c.scope=? AND c.context=? ORDER BY d.iteration DESC LIMIT 1`,sequence,reopen,conversation).toArray()[0];
       if(!old||!later||!this.relatedInput(conversation,"peer",cancelled)||!this.relatedInput(conversation,"peer",reopen)||
          old.received_at>=later.received_at||old.settled_at!==null||old.lease!==sequence||!later.chars||
          later.settled_at===null||later.outcome!=="quiet"||later.replyStatus!=="closed"||decision?.actions!==0)return {ok:false,reason:"input_receipt"};
       const names=Object.entries(pending.scopeMembers??{}).filter(([,ids])=>ids.includes(cancelled));
       if(pending.scope===cancelled||names.some(([name])=>name===pending.scope))return {ok:false,reason:"active_scope"};
       for(const name of new Set([cancelled,...names.map(([name])=>name)])){
         supersedeScope(this.sql,sequence,name,now);
         if(pending.scopeMembers?.[name]){
           const remaining=pending.scopeMembers[name].filter(id=>id!==cancelled);
           if(remaining.length)pending.scopeMembers[name]=remaining;
           else{delete pending.scopeMembers[name];delete pending.scopeContexts?.[name];}
         }
       }
       settleInput(this.sql,sequence,cancelled,"cancel",undefined,now,true);
       this.sql.exec("UPDATE wake_replies SET status='closed' WHERE update_id=? AND status='open'",Number(cancelled.slice(9)));
       this.sql.exec("UPDATE execution_inputs SET settled_at=NULL,outcome='held',lease=NULL,visible=0,next_at=? WHERE id=?",now,reopen);
       this.sql.exec("UPDATE wake_replies SET status='open' WHERE update_id=? AND status='closed'",Number(reopen.slice(9)));
       pending.finishedInputIds=[...new Set([...(pending.finishedInputIds??[]),cancelled])];
       reconciled={cancelled:1,reopenedHeld:1};
     }
     if(resourceRecheck){
       pending.scopeTimes={};pending.stalls=0;
       pending.providerRevision=(pending.providerRevision??0)+1;
     }else if(pending.scope&&pending.scopeTimes?.[pending.scope]===expectedAt&&Object.keys(pending.scopeMembers??{}).length<=1)
       delete pending.scopeTimes[pending.scope];
     scheduleWake(s,now+5000,"continuation");
     return {ok:true,sequence,segment,nextAt:s.nextAt,...(reconciled?{reconciled}:{}),...(resourceRecheck?{resourcesRechecked:true}:{})};
   });
 }
 async reconcileIntents({source,sequence,segment,expectedAt,cancellation}={}){
   if(source!==this.env.DEMO_SOURCE_SHA||!/^[a-f0-9]{40}$/.test(source)||!Number.isSafeInteger(sequence)||
      segment!==null&&!Number.isSafeInteger(segment)||expectedAt!==null&&!Number.isSafeInteger(expectedAt))
     return {ok:false,reason:"revision"};
   if(await this.ctx.storage.getAlarm()!==expectedAt)return {ok:false,reason:"alarm"};
   const {target,precedent,witness,effect}=cancellation??{};
   const evidence=[target,precedent,witness];
   if(evidence.some(ref=>typeof ref?.id!=="string"||!/^telegram:\d+$/.test(ref.id)||!/^[a-f0-9]{64}$/.test(ref.sha256??""))||
      new Set(evidence.map(ref=>ref.id)).size!==3||typeof effect!=="string"||!/^[1-9]\d{0,14}:[1-9]\d{0,14}:\d{1,15}$/.test(effect))
     return {ok:false,reason:"input_receipt"};
   const ownerRow=id=>this.sql.exec(`SELECT i.id,i.received_at,i.outcome,i.settled_at,i.lease,d.text
      FROM execution_inputs i JOIN dialog d ON d.seq=i.dialog_seq LEFT JOIN updates USING(update_id)
      LEFT JOIN wake_replies USING(update_id) WHERE d.role='owner' AND i.id=? AND ${dialogPeer}=?`,
      id,Number(this.env.TELEGRAM_OWNER_ID)).toArray()[0];
   const verifiedText=[];
   for(const ref of evidence){
     const row=ownerRow(ref.id);
     if(typeof row?.text!=="string")return {ok:false,reason:"input_receipt"};
     const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes.encode(row.text)));
     if(!matches(Array.from(digest,byte=>byte.toString(16).padStart(2,"0")).join(""),ref.sha256))
       return {ok:false,reason:"input_receipt"};
     verifiedText.push(row.text);
   }
   return this.mutate((s,now)=>{
     const pending=s.pending;
     if(s.sequence!==sequence||(pending?.index??null)!==segment||pending&&pending.running!==false||
        s.interruptWake||expectedWakeAlarm(this.sql,s)!==expectedAt||expectedAt!==null&&expectedAt<=now+5000)
       return {ok:false,reason:"state_changed"};
     const rows=evidence.map(ref=>ownerRow(ref.id));
     if(rows.some((row,index)=>row?.text!==verifiedText[index]))return {ok:false,reason:"input_receipt"};
     const [old,prior,later]=rows;
     const confirmed=this.sql.exec(`SELECT a.id FROM execution_actions a JOIN execution_decision_contexts c USING(wake,iteration)
       WHERE a.id=? AND a.action='gmail' AND a.state='confirmed' AND c.scope=? AND c.context=?`,
       effect,old.id,"peer:telegram:"+this.env.TELEGRAM_OWNER_ID).toArray()[0];
     if(!confirmed||old.received_at>=prior.received_at||prior.received_at>=later.received_at||
        prior.outcome!=="cancelled"||prior.settled_at===null||old.settled_at!==null&&old.outcome!=="cancelled"||
        old.lease!==null&&old.lease!==pending?.sequence)return {ok:false,reason:"input_receipt"};
     const idempotent=old.outcome==="cancelled"&&old.settled_at!==null;
     const classifications=classifyPriorInputs(this.sql);
     if(!idempotent){
       if(pending){
         const names=Object.entries(pending.scopeMembers??{}).filter(([,ids])=>ids.includes(old.id)).map(([name])=>name);
         if(pending.scopeIds?.includes(old.id)&&pending.scope)names.push(pending.scope);
         for(const name of new Set([old.id,...names])){
           const active=pending.scope===name;
           supersedeScope(this.sql,sequence,name,now,active);
           if(active){
             pending.scopeIds=(pending.scopeIds??[]).filter(id=>id!==old.id);
             if(!pending.scopeIds.length)pending.scope=null;
           }
           if(pending.scopeMembers?.[name]){
             const remaining=pending.scopeMembers[name].filter(id=>id!==old.id);
             if(remaining.length)pending.scopeMembers[name]=remaining;
             else delete pending.scopeMembers[name];
           }
           if(!pending.scopeMembers?.[name]?.length&&pending.scope!==name){
             delete pending.scopeTimes?.[name];
             delete pending.scopeContexts?.[name];
           }
         }
         pending.finishedInputIds=[...new Set([...(pending.finishedInputIds??[]),old.id])];
       }
       const disposed=settleInput(this.sql,sequence,old.id,"cancel",undefined,now,true);
       if(disposed.status!=="cancelled")throw Error("reconcile_disposition");
       this.sql.exec("UPDATE wake_replies SET status='closed' WHERE update_id=? AND status='open'",Number(old.id.slice(9)));
     }
     s.wakeEventIds=unseenWakeInputs(this.sql,s.wakeEventIds??[],now);
     this.cached=null;
     return {ok:true,classifications,cancelled:idempotent?0:1,idempotent,nextAt:s.nextAt};
   });
 }
 async recheckRejectedReply({sequence,expectedAt}={}){
   if(!Number.isSafeInteger(sequence)||!Number.isSafeInteger(expectedAt))return {ok:false};
   if(await this.ctx.storage.getAlarm()!==expectedAt)return {ok:false};
   return this.mutate((s,now)=>{
     if(s.mode!=="active"||s.pending||s.sequence!==sequence||s.lastOutcome!=="execution_error"||
        s.alarmCause!=="scheduled"||s.nextAt!==expectedAt||expectedAt<=now+5000||
        s.interruptWake||expectedWakeAlarm(this.sql,s)!==expectedAt)return {ok:false};
     // Admit a new decision on the existing input ledger, never the rejected action.
     const [action,other]=this.sql.exec(`SELECT a.action,a.state,a.receipt,c.scope FROM execution_actions a
       LEFT JOIN execution_decision_contexts c USING(wake,iteration)
       WHERE a.wake=? ORDER BY a.ordinal LIMIT 2`,sequence).toArray();
     if(other||action?.action!=="reply"||action.state!=="rejected"||
        JSON.parse(action.receipt??"{}").error!=="reply_event_required")return {ok:false};
     const scope=/^telegram:\d+$/.test(action.scope??"")?action.scope:null;
     const [input,additional]=this.sql.exec(`SELECT id FROM execution_inputs WHERE source='telegram' AND settled_at IS NULL
       AND lease IS NULL AND outcome IN ('execution_error','held_execution_error','held_review_execution_error',
         'held_review_execution_error_unverified') AND next_at<=?
       AND (? IS NULL OR id=?) ORDER BY ordinal LIMIT 2`,now,scope,scope).toArray();
     if(!input||additional||settleInput(this.sql,sequence,input.id,"resume",undefined,now,true).status!=="resumed")
       return {ok:false};
     s.wakeEventIds=[...new Set([...(s.wakeEventIds??[]),input.id])];
     scheduleWake(s,now+5000,"recovery");
     return {ok:true,sequence,nextAt:s.nextAt};
   });
 }
 async evaluateDecisionFormats(){return migrationWork(this,()=>this.#evaluateDecisionFormats(),()=>({ready:false}));}
 async #evaluateDecisionFormats(){
   if(subscriptionOnly(this.env)){
     const catalog=await localSubscriptionCall(this.env,"foreground",{model:"list"},AbortSignal.timeout(10000));
     if(catalog.data?.available!==true)return {ready:false,subscription:true,resource:catalog.resource,retryAt:catalog.retryAt};
     const state=await this.ctx.storage.get(key);
     if(!state||state.pending||state.nextAt!=null&&state.nextAt-Date.now()<90000)return {ready:false,reason:"foreground"};
     const probe=await localSubscriptionCall(this.env,"foreground",{model:"gpt-6.3-astra",effort:"low",
       system:"Return exactly one JSON object with an empty actions array.",context:"Synthetic owner transport check."},AbortSignal.timeout(40000));
     let ready=false;
     try{ready=Array.isArray(JSON.parse(probe.raw).actions)&&JSON.parse(probe.raw).actions.length===0;}catch{}
     return {ready,subscription:true,models:catalog.data.models,model:probe.model,effort:probe.effort,
       effortConfirmed:probe.effortConfirmed,usage:probe.usage,status:probe.status??200,resource:probe.resource,retryAt:probe.retryAt};
   }
   if(this.isArchive())return {ready:false,reason:"scope"};
   const state=await this.ctx.storage.get(key),now=Date.now();
   if(!state||state.pending&&state.pending.running!==false||state.nextAt!=null&&state.nextAt-now<90_000)return {ready:false,reason:"foreground"};
   const review=await this.ctx.storage.get(formatKey);
   if(review?.source===this.env.DEMO_SOURCE_SHA&&review.ready&&review.at>now-3600000)return review;
   const probe=async route=>decisionProbe(route,async(provider,body)=>{
     if(provider!=="cloudflare")return infer(this.env,provider,"","",undefined,body);
     const hold=await this.#reserveFormatProbe(state,body);
     if(!hold.day)return hold;
     const result=await infer(this.env,provider,"","",undefined,body);
     await this.#accountFormatProbe(hold,result);
     return result;
   })
     .catch(()=>({native:false,structured:false,reason:"probe_error"}));
   const cloudflare=await probe("cloudflare");
   // A quota fence is evidence about capacity, not a rejection of the JSON
   // grammar. Preserve the last successful JSON capability across this
   // release until it can be checked again, without claiming a fresh pass.
   const previousJsonAt=review?.cloudflare?.json===true?review.at:review?.cloudflare?.priorJsonAt;
   if(cloudflare.jsonStatus===429&&Number.isSafeInteger(previousJsonAt)&&previousJsonAt>=now-14*dayMs)
     cloudflare.priorJsonAt=previousJsonAt;
   const latest=await this.ctx.storage.get(key);
   if(latest?.pending&&latest.pending.running!==false||latest?.pending?.sequence!==state.pending?.sequence||
      latest?.pending?.index!==state.pending?.index||latest?.nextAt!=null&&latest.nextAt-Date.now()<60_000)return {ready:false,reason:"foreground"};
   const gemini=await probe("gemini");
   const result={ready:!!(cloudflare.native||cloudflare.structured||cloudflare.json||gemini.native||gemini.structured||gemini.json),
     source:this.env.DEMO_SOURCE_SHA,at:now,cloudflare,gemini};
   if(result.ready)await this.ctx.storage.put(formatKey,result);
   return result;
 }
 async decisionFormatHints(){
   const review=await this.ctx.storage.get(formatKey);
   if(!review?.ready||review.source!==this.env.DEMO_SOURCE_SHA||review.at<Date.now()-14*86400000)return undefined;
   return Object.fromEntries(["cloudflare","gemini"].map(route=>[route,Object.fromEntries(
     ["native","structured","json"].flatMap(mode=>{
       const result=review[route]??{};
       const profile=result[mode+"Profile"];
       if(result[mode]===true)return [[mode,true],...(["typed","compact"].includes(profile)?[[mode+"Profile",profile]]:[])];
       if(mode==="json"&&result.jsonStatus===429&&Number.isSafeInteger(result.priorJsonAt)&&result.priorJsonAt>=Date.now()-14*dayMs)
         return [[mode,true],["jsonEvidence","prior_verified_quota"]];
       return [400,415,422].includes(result[mode+"Status"])?[[mode,false]]:[];
     })
   )]));
 }
 async testGroqBinding(){
   if(subscriptionOnly(this.env))return {ready:false,reason:"subscription_only"};
   if(this.isArchive())return {ready:false,reason:"scope"};
   const state=await this.ctx.storage.get(key);
   if(!state||state.pending?.running||state.nextAt!=null&&state.nextAt-Date.now()<60_000)return {ready:false,reason:"foreground"};
   const model=groqModels(this.env)[0];
   if(!model)return {ready:false,reason:"unconfigured"};
   const system="Return a JSON object with the key ok set to true.",context="Synthetic broker transport check.";
   const input={...requestBody("groq",system,context,model),max_completion_tokens:256};
   const result=await infer(this.env,"groq",system,context,model,input);
   let ready=false;
   try{ready=JSON.parse(result.raw)?.ok===true;}catch{}
   return {ready,model,status:result.status??(ready?200:502),retryAt:result.retryAt};
 }
 async testLiveWakePolicy(){
   const person=Number(this.env.TELEGRAM_OWNER_ID);
   if(!Number.isSafeInteger(person))return {ready:false};
   const item=event({update_id:0,message:{from:{id:person,is_bot:false},chat:{id:person,type:"private"},text:""}},this.env.TELEGRAM_OWNER_ID);
   try{
     const preview=await this.env.AGENT.onEvent({...item,source:"telegram"});
     return typeof preview==="boolean"?{ready:true,wake:preview,reason:"legacy_hook"}:
       {ready:typeof preview?.wake==="boolean",wake:preview?.wake,reason:preview?.reason};
   }catch{return {ready:false,reason:"hook_unavailable"};}
 }
}
// This named service binding only submits untrusted data. No admin channel.
export class EventSink extends WorkerEntrypoint{
 async emit(kind,data){
   if(typeof kind!=="string"||!kind)return {accepted:false};
   const stub=this.env.FirstDemo.getByName(instance),item={id:crypto.randomUUID(),source:"external",kind,role:"external",data};
   const migration=await stub.migrationStatus();
   if(migration)return this.env.MIGRATION_LOCAL_IMPORT!=="yes"?
     ingressQueue(this.env).migrationBuffer("event",item):{accepted:false,retry:true};
   const receipt=await stub.enqueue(item);
   if(receipt.migrationFrozen&&this.env.MIGRATION_LOCAL_IMPORT!=="yes")return ingressQueue(this.env).migrationBuffer("event",item);
   return receipt;
 }
}
async function invoke(env,command){
 const r=await env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify(command)});
 const result=await r.json();
 if(result.error)throw Error(result.error);
 return result.value;
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 const tracePath=path.match(/^\/runtime-trace(?:\/(0|[1-9]\d{0,14})(?:\/(\d{1,16}))?)?$/);
 if(tracePath){
   if(!await reader(req,env))return json({},401);
   try{
     const item=await archive(env).traceRead(Number(tracePath[1]??0),Number(tracePath[2]??0));
     return item?json(item):json({},404);
   }catch{return json({},503);}
 }
 if(path==="/health")return json({demo:instance,sourceSha:env.DEMO_SOURCE_SHA});
 const stub=env.FirstDemo.getByName(instance);
 if(path==="/local-runtime/bridge")return bridgeRequest(req,env,stub);
 if(path==="/observatory"&&req.method==="GET")return Response.redirect("https://raw.githubusercontent.com/misslea931/misslea931.github.io/observatory/latest.json",302);
 if(path==="/telegram"&&req.method==="POST"){
   if(!matches(req.headers.get("x-telegram-bot-api-secret-token"),env.TELEGRAM_WEBHOOK_SECRET))return json({},401);
   const update=await req.json(),migration=await stub.migrationStatus();
   if(migration){
     if(migration.committed&&env.MIGRATION_LOCAL_IMPORT!=="yes")return json(await ingressQueue(env).migrationBuffer("telegram",update));
     return json({accepted:false,retry:true},503);
   }
   const receipt=await stub.receiveTelegram(update);
   return json(receipt,receipt.migrationFrozen?503:200);
 }
 if(!matches(req.headers.get("authorization"),"Bearer "+env.DEMO_ADMIN_TOKEN)||!env.DEMO_ADMIN_TOKEN)return json({},401);
 if(path.startsWith("/migration/")){
   const op=path.slice("/migration/".length);
   try{
     if(op==="status"&&req.method==="GET")return json(await portableControl(env,op,{}));
     if(req.method!=="POST")return json({},405);
     const body=await req.json();
     if(op==="ingress"&&env.MIGRATION_LOCAL_IMPORT==="yes"){
       if(body?.source!=="external"||typeof body.id!=="string")return json({},400);
       const receipt=await stub.enqueue(body);
       return json(receipt,receipt.migrationFrozen?503:200);
     }
     return json(await portableControl(env,op,body));
   }catch(error){return json({ready:false,error:/^migration_[a-z_]+$/.test(error?.message)?error.message:"migration_failure"},409);}
 }
 if(path==="/status")return json(await stub.status());
 if(path==="/world-status"&&req.method==="GET"&&env.MIGRATION_LOCAL_IMPORT==="yes")return json(await stub.worldStatus());
 if(path==="/core-status"&&req.method==="GET"){
   return json({actor:await stub.status(),formats:await stub.decisionFormatHints()});
 }
 if(path==="/memory-status"&&req.method==="GET"){
   const dream=env.DREAMING?.getByName("memory-v1");
   return json({memory:await memory(env.MEMORY_DB),dream:await dream?.status()});
 }
 if(await stub.migrationStatus())return json({error:"migration_frozen"},409);
 if(req.method!=="POST")return json({},405);
 if(path==="/core-evaluate")return json(await stub.evaluateDecisionFormats());
 if(path==="/world-refresh"&&env.MIGRATION_LOCAL_IMPORT==="yes")return json(await stub.worldRefresh());
 if(path==="/core-tool-verify"){
   let request;try{request=await req.json();}catch{return json({error:"verification_phase"},400);}
   return json(await stub.verifyTools(request?.phase));
 }
 if(path==="/core-benchmark-infer"){
   let request;try{request=await req.json();}catch{return json({status:400,resource:"benchmark_body"});}
   return json(await stub.benchmarkInference(request));
 }
 if(path==="/groq-binding-check")return json(await stub.testGroqBinding());
 if(path==="/core-wake-preview")return json(await stub.testLiveWakePolicy());
 if(path==="/core-recheck-parked"){
   let expected;
   try{expected=await req.json();}catch{return json({ok:false},400);}
   return json(await stub.recheckParkedSegment(expected??{}));
 }
 if(path==="/core-reconcile-intents"){
   let expected;
   try{expected=await req.json();}catch{return json({ok:false},400);}
   return json(await stub.reconcileIntents(expected??{}));
 }
 if(path==="/core-recheck-reply"){
   let expected;
   try{expected=await req.json();}catch{return json({ok:false},400);}
   return json(await stub.recheckRejectedReply(expected??{}));
 }
 if(path==="/recover-inputs"){
   let body;
   try{body=await req.json();}catch{return json({ok:false,reason:"body"},400);}
   if(!Number.isSafeInteger(body?.sequence)||!Array.isArray(body?.ids)||
      !body.ids.length||body.ids.length>12||!body.ids.every(Number.isSafeInteger))return json({ok:false,reason:"input"},400);
   return json(await stub.recoverInputs(body.sequence,body.ids));
 }
 if(["/pause","/resume","/stop"].includes(path))return json(await stub.control(path.slice(1)));
 if(path==="/publish-observatory")return json(await stub.exportReading());
 if(path==="/setup-observatory"){await setup(env.MEMORY_DB);return json({ready:!!await memory(env.MEMORY_DB)});}
 if(path==="/setup-memory")return json(await stub.startMemory());
 if(path==="/dream-evaluate")return json(await env.DREAMING.getByName("memory-v1").evaluate());
 if(path==="/mail-enable"||path==="/mail-status"){
   const watcher=env.FirstDemo.getByName("gmail-watch-v1");
   return json(path==="/mail-enable"?await watcher.watch(true):await watcher.watchStatus());
 }
 if(["/github-status","/github-check"].includes(path))return json(await stub.githubStatus(path==="/github-check"));
 if(path==="/user-check"){
   try{
   const call=(path,renew=false)=>invoke(env,{action:"github",api:true,asUser:true,path,renew});
   const user=await call("/user",true);
   const main=await call("/repos/misslea931/missLea");
   const site=await call("/repos/misslea931/misslea931.github.io");
   return json({renewed:user.data?.id===368320873&&user.data?.login==="misslea931-create",
     main:main.data?.id===1456436013,site:site.data?.owner?.id===368341043});
   }catch(e){
     return json({error:/^(github_\d+|scope|missing|not_enrolled|authorization_required|bad_refresh_token|incorrect_client_credentials|unsupported_grant_type)$/.test(e.message)?e.message:"unavailable"});
   }
 }
 if(path==="/machine-check"){
   const name="MISSLEA_CHECK_"+crypto.randomUUID().replaceAll("-","").toUpperCase();
   const local=op=>invoke(env,{action:"secret",op,id:name,origin:"https://misslea931.github.io"});
   const remote=op=>invoke(env,{action:"infisical",op,name,id:name});
   const tested={};
   let created=false;
   try{
     await local("generate");
     created=(await remote("create")).stored===true;
     tested.created=created;
     tested.listed=(await remote("list")).some(x=>x.name===name);
     const first=await remote("describe");
     await local("rotate");
     await remote("update");
     const second=await remote("describe");
     tested.changed=second.found&&first.found&&second.version>first.version;
     await local("forget");
     tested.recovered=(await remote("restore")).restored&&(await local("describe")).origin==="https://misslea931.github.io";
     await remote("delete");
     created=false;
     tested.removed=(await remote("describe")).found===false;
   }catch(e){tested.error=/^(infisical_(?:login_)?\d+|not_enrolled|missing|scope|conflict)$/.test(e.message)?e.message:"unavailable";}
   finally{
     if(created)await remote("delete").catch(()=>{tested.cleanup=false;});
     await local("forget");
   }
   return json(tested);
 }
 if(path==="/self-check")return json(await selfCheck(env,stub));
 if(path==="/independence")return json(await independence(env));
 if(["/signup-start","/signup-verify","/signup-use"].includes(path)){
   try{return json(await invoke(env,{action:"ackuna",op:path.slice(8)}));}
   catch(e){return json({error:["scope","sender","missing","conflict"].includes(e.message)?e.message:"unavailable"});}
 }
 if(path==="/digital")return json(await digital(env));
 if(path==="/mail-probe"){
   const call=async d=>(await env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify({action:"gmail",...d})})).json();
   const marker="mail-"+crypto.randomUUID().replace(/[-0-9]/g,"x");
   const created=await call({op:"draft",to:"misslea931@gmail.com",subject:marker,text:"Private draft check"});
   const id=created.value?.data?.id;
   if(!id)return json({created:false});
   const result={created:true};
   const path="drafts/"+id;
   try{
     const read=await call({path});
     result.read=read.value?.data?.message?.text?.trim()==="Private draft check";
   }finally{result.deleted=(await call({path,method:"DELETE"})).value?.status===204;}
   return json(result);
 }
 if(path==="/resources")return json(await resources(env));
 if(path==="/acceptance")return json(await acceptance(env));
 if(path==="/transport")return json(await stub.transport());
 if(path==="/expedite")return json(await stub.expedite());
 if(path==="/probe"){
   const probe=await stub.probe();
   const info=await telegram(env,"getWebhookInfo"),bot=await telegram(env,"getMe");
   const chat=await telegram(env,"getChat",{chat_id:env.TELEGRAM_OWNER_ID});
   return json({bot:bot.result?.username?.toLowerCase()==="missleademobot",webhook:info.result?.url==="https://misslea-first-demo.misslea931.workers.dev/telegram",
     chat:chat.result?.type==="private"&&String(chat.result.id)===env.TELEGRAM_OWNER_ID,status:info.status??200,db:probe.db===true,rpc:probe.rpc===true,
     vault:probe.vault===true,decisionContract:probe.decisionContract===true,journalReady:probe.journalReady===true,
     contextFidelity:probe.contextFidelity===true,identityOpening:probe.identityOpening===true,
     localSubscriptionBinding:hasLocalSubscription(env),promptDigest:probe.promptDigest,
     executionVersion:probe.executionVersion==="segments-v1"?"segments-v1":Number.isSafeInteger(probe.executionVersion)?probe.executionVersion:null});
 }
 return json({},404);
}};
async function acceptance(env){
 const call=async command=>{
   const r=await env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify(command)});
   return r.json();
 };
 const random=crypto.randomUUID();
 const name="independent-check-"+random;
 const secret=op=>call({action:"secret",op,id:random,origin:"https://github.com"});
 const checks={};
 checks.generated=(await secret("generate")).value?.status==="stored";
 checks.rotated=(await secret("rotate")).value?.status==="stored";
 await secret("forget");
 const inventory=(await call({action:"inventory"})).value;
 checks.forgotten=inventory?.handles?.includes(random)===false;
 checks.protected=(await call({action:"worker",op:"deploy",name:"misslea-secret-broker",source:""})).error==="scope";
 const gh=await call({action:"github",path:"/branches/main"});
 checks.github=gh.value?.status===200;
 const repos=await call({action:"github",api:true,path:"/installation/repositories"});
 checks.installation=repos.value?.data?.repositories?.some(x=>x.id===1456436013)===true;
 const profile={action:"config",id:random};
 try{
   await call({...profile,op:"set",value:{origin:"https://api.github.com",path:"/repos/misslea931/missLea",headers:{"user-agent":"MissLea"}}});
   const result=await call({action:"api",profile:random,select:["id"]});
   checks.anonymousGitHub=result.value?.status??result.error;
   await call({...profile,op:"set",value:{origin:"https://misslea931.github.io",path:"/missLea/data.mjs",format:"text"}});
   const atlas=await call({action:"api",profile:random});
   checks.atlas=atlas.value?.status??atlas.error;
   checks.profile=atlas.value?.data?.includes("misslea931/missLea")===true;
 }finally{await call({...profile,op:"delete"});}
 checks.deleted=(await call({action:"inventory"})).value?.config?.includes(random)===false;
 checks.models=(await infer(env,"gemini","","","list")).data?.models?.length>0;

 for(const service of ["drive","b2"]){
   const r=await call({action:"storage",service,op:"inspect"});
   checks[service]=r.value==="available"?"available":r.error??"unknown";
 }
 const source="export default {fetch(){return new Response('"+random+"')}}";
 const worker=op=>call({action:"worker",op,name,source});
 const result=await worker("deploy");
 checks.published=result.value?.status==="published"||result.error;
 try{
   checks.source=(await worker("source")).value===source;
   checks.listed=(await worker("list")).value?.includes(name)===true;
   checks.settings=(await call({action:"worker",op:"api",name,path:"/settings"})).value?.status===200;
 }finally{checks.removed=(await worker("remove")).value?.status==="removed";}
 const current=await call({action:"worker",op:"source"});
 checks.self=typeof current.value==="string"&&current.value.length>0;
 return checks;
}

// Separate owner diagnostic with fresh names. Remove only the objects just created.
async function resources(env){
 const call=async (service,op,d={})=>{
   const r=await env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify({action:"storage",service,op,...d})});
   return r.json();
 };
 const name="verification-"+crypto.randomUUID()+".json";
 const checks={};
 const drive=(path,method,data)=>call("drive","api",{path,method,data});
 const a=await drive("files?fields=id","POST",{name});
 const id=a.value?.data?.id;
 checks.driveCreate=!!id;
 if(id){
   try{
     const item=await drive("files/"+id+"?fields=name","GET");
     checks.driveRead=item.value?.data?.name===name;
   }finally{
     const r=await drive("files/"+id,"DELETE");
     checks.driveDelete=r.value?.status===204;
   }
 }
 const grant=(await call("b2","grant")).value;
 checks.readGrant=!!grant?.capabilities?.includes("readFiles");
 checks.listGrant=!!grant?.capabilities?.includes("listFiles");
 const saved=await call("b2","save",{name,data:{name}});
 checks.b2Write=saved.value?.fileId?true:saved.error??false;
 if(saved.value?.fileId){
   const fileId=saved.value.fileId;
   const deleted=await call("b2","delete",{name,fileId});
   checks.b2Delete=deleted.value?.fileId===fileId||deleted.error||false;
 }
 return checks;
}

// No model call, alarm mutation, outgoing chat, account registration or inbox read.
async function digital(env){
 const call=async command=>(await env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify(command)})).json();
 const id="check-"+crypto.randomUUID();
 const b=(op,opts={})=>call({action:"browser",id,op,...opts});
 const key=op=>call({action:"secret",op,id,origin:"https://misslea931.github.io"});
 const checks={routing:await env.AGENT.checkRouting()};
 const inventory=(await call({action:"inventory"})).value;
 checks.mail=inventory?.gmail?(await call({action:"gmail",op:"grant"})).value?.owner===true:"not_enrolled";
 try{
   checks.password=(await key("generate")).value?.status==="stored"&&(await key("rotate")).value?.status==="stored";
   const start=await b("open",{keepAlive:60000});
   checks.open=start.value?.status==="open"||start.error;
   if(start.error)return checks;
   const page=await b("go",{url:"https://misslea931.github.io/missLea/"});
   checks.browser=!!page.value?.view?.text||page.error||false;
   const form=await b("fill",{selector:"#search",text:"Cloudflare"});
   checks.form=form.value?.filled===true||form.error||false;
   const custody=await b("handoff");
   const denied=await b("read");
   const refused=await b("return");
   const returned=await env.OWNER_RETURN.release(id);
   checks.handoff=custody.value?.status==="human"&&denied.error==="human"&&refused.error==="scope"&&returned;
   const read=await b("read");
   checks.resumed=!!read.value?.view?.text||read.error||false;
 }finally{
   await key("forget");
   const end=await b("close");
   checks.closed=end.value?.closed===true||end.error||false;
 }
 return checks;
}

async function independence(env){
 const checks={},id="trial-"+crypto.randomUUID();
 const mail=d=>invoke(env,{action:"gmail",...d});
 const backup=op=>invoke(env,{action:"backup",op,id,keys:["key:"+id]});
 const key=op=>invoke(env,{action:"secret",op,id,origin:"https://misslea931.github.io"});
 const files=[],drafts=[];
 try{
   checks.settings=(await mail({op:"grant"})).settings&&(await mail({path:"settings/language"})).status===200;
   const mailDraft=await mail({op:"draft",to:"misslea931@gmail.com",subject:"Technical draft",text:"Disposable test",
      files:[{base64:btoa("sample"),name:"sample.txt",type:"text/plain"}]});
   if(!mailDraft.data?.id)return checks;
   drafts.push(mailDraft.data.id);
   const message=mailDraft.data.message.id;
   const parts=await mail({op:"parts",message});
   const part=parts.find(p=>p.attachment)??parts.filter(p=>p.mime==="text/plain").at(-1);
   const file=await mail({op:"attachment",message,attachment:part.attachment,part:part.part});
   files.push(file.file);
   checks.attachment=file.size===6&&(await mail({op:"fileRead",file:file.file,format:"text"})).text==="sample";
   const mime=await mail({op:"mime",message});files.push(mime.file);
   checks.mime=mime.size>6&&!!(await mail({op:"fileRead",file:mime.file})).base64;
   const copy=await mail({op:"draft",mimeFile:mime.file});
   if(copy.data?.id)drafts.push(copy.data.id);
   checks.copy=!!copy.data?.id;
   await key("generate");
   checks.checkpoint=(await backup("create")).saved>0;
   await key("forget");
   checks.restore=(await backup("restore")).keys.includes("key:"+id)&&(await key("list")).includes(id);
   checks.logic=(await invoke(env,{action:"worker",op:"source",name:"misslea-broker-logic"})).includes("VAULT");
 }catch(e){checks.error=["scope","missing","conflict"].includes(e.message)?e.message:"unavailable";}
 finally{
   let cleaned=true;
   for(const draft of drafts)if((await mail({path:"drafts/"+draft,method:"DELETE"}).catch(()=>({}))).status!==204)cleaned=false;
   for(const file of files)if(!(await mail({op:"fileDelete",file}).catch(()=>({}))).removed)cleaned=false;
   if(checks.checkpoint)await backup("delete");
   await key("forget");
   checks.cleaned=cleaned;
 }
 return checks;
}

// Disposable objects only. Never return configuration, ciphertext, file IDs or provider bodies.
async function selfCheck(env,stub){
 const probe={},id="trial-"+crypto.randomUUID(),candidate=id+"-candidate";
 const call=(action,op,extra={})=>invoke(env,{action,op,...extra});
 const backup=op=>call("backup",op,{id,keys:["key:"+id]});
 const secret=(op,name=id)=>call("secret",op,{id:name,candidate,origin:"https://misslea931.github.io"});
 const worker=(op,extra={})=>call("worker",op,{name:id,...extra});
 let archive,created=false;
 try{
   const timing=await stub.runtime(null,{op:"status"});
   probe.timing=Number.isSafeInteger(timing.fallbackMs)&&Number.isSafeInteger(timing.retryMs);
   for(const name of ["misslea-first-demo","misslea-secret-broker"]){
     const current=await call("worker","active",{name});
     const result=await call("worker","compatible",{name,version:current[0].id});
     probe[name==="misslea-first-demo"?"host":"vault"]=result.compatible;
   }
   await secret("generate");await secret("generate",candidate);
   probe.promote=(await secret("promote")).swapped&&(await secret("promote")).swapped;
   probe.selected=(await backup("create")).saved===1;
   archive=await backup("export");
   probe.archive=!!archive.archive&&!!archive.fileId;
   await backup("delete");await secret("forget");
   probe.download=(await call("backup","import",{id,archive:archive.archive})).imported===1;
   probe.restored=(await backup("restore")).keys.includes("key:"+id)&&(await secret("describe")).origin==="https://misslea931.github.io";
   const source='export default {fetch(){return new Response("'+id+'")}}';
   const first=await worker("deploy",{source});
   created=first.status==="published";
   const original=(await worker("active"))[0].id;
   await worker("deploy",{source:source.replace(id,id+"-rev")});
   probe.update=(await worker("active"))[0].id!==original;
   await worker("restore",{version:original});
   probe.rollback=(await worker("active"))[0].id===original;
 }catch(e){probe.failure=/^(scope|conflict|missing|quota|cf_\d+)$/.test(e.message)?e.message:"unavailable";}
 finally{
   let ok=true;
   if(created)ok=(await worker("remove").catch(()=>({}))).status==="removed";
   if(archive){
     const r=await call("storage","delete",{service:"b2",name:archive.archive,fileId:archive.fileId}).catch(()=>({}));
     if(!r.fileId||r.fileId!==archive.fileId)ok=false;
   }
   if((await call("backup","list")).includes(id))await backup("delete");
   await secret("forget");await secret("forget",candidate);
   probe.cleaned=ok;
 }
 return probe;
}
