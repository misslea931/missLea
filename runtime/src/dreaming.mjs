import {defaultGemma,dreamRoutes,groqModels,infer,readModelRoutes,subscriptionOnly,defaultSubscription} from "./llm-router.mjs";
import {cognition} from "./experience.mjs";
import {localSubscriptionCall,executionWindow,dreamDeadline,subscriptionRequestBytes} from "./astra-route.mjs";
import {protectInference,inferenceSecrets} from "./inference-policy.mjs";
import {DurableObject} from "cloudflare:workers";
import {migrationFreeze,migrationRestore,migrationSnapshot,migrationStatus,migrationThaw,migrationWork} from "./state-migration.mjs";
import {lifetime} from "./memory-view.mjs";
import {dreamMemoryStatements,memoryMaintenance,memoryPolicy,memoryAction,searchMemory} from "./living-memory.mjs";
import {gemmaNeurons} from "./inference-budget.mjs";
import {adaptiveBatch,addWakeStats,collectEvidence,gateFixture,groundedContent,groqDreamRequest,holdAge,maxBatch,maxSelections,nextUtcDay,boundedEvidence,parseDream,policyVersion,proposalPrompt,scoreSelection,wakeWindow} from "./dream-policy.mjs";

export const dreamName="memory-v1";
export const dreamModel=defaultGemma;
const minute=60_000, hour=60*minute;
const leaseTime=executionWindow.dreamLease, providerTime=30_000, outputLimit=128;
const dreamTransport=dreamDeadline+executionWindow.cleanup;
const qualityTtl=14*24*hour, retryQuality=4*hour;
const rows=statement=>statement.all().then(result=>result.results);
const changed=result=>result.meta.changes>0;

function host(env){return env.FirstDemo.getByName("first-goal-free-v1");}
function checkpoint(db){
 return db.prepare("SELECT cursor,generation,batches,retained,unstored,last_commit_at FROM dreaming_checkpoint WHERE id=1").first();
}

async function begin(db,after){
 return db.prepare(`UPDATE dreaming_checkpoint SET generation=generation+1 WHERE id=1 AND cursor=?
   RETURNING generation,(SELECT purge_epoch FROM experience_meta WHERE id=1) purgeEpoch,
   (SELECT material_count FROM experience_meta WHERE id=1) experience`).bind(after).first();
}

function clampUsage(value){return Number.isSafeInteger(value)&&value>=0?value:0;}
function dreamRouteModel(env,route){
 if(route==="cloudflare")return dreamModel;
 if(route==="groq")return groqModels(env)[0];
 return env.GEMINI_FREE_MODEL;
}
async function ask(env,route,evidence,generation,choice=defaultSubscription,memories){
 const prompt=proposalPrompt(evidence,memories);
 if(!prompt)return {code:"input_budget"};
 if(subscriptionOnly(env)){
   if(route!=="subscription")return {code:"provider",providerStatus:403,attempted:false};
   const known=inferenceSecrets(env);
   const v=await localSubscriptionCall(env,"dreaming",{model:choice.model,effort:choice.effort,
     system:protectInference(prompt.system,known),context:protectInference(prompt.context,known)},AbortSignal.timeout(dreamTransport));
   try{await host(env).dreamCognition(env.DEMO_ADMIN_TOKEN,cognition(evidence===gateFixture.rows?"gate":"dreaming",choice,v));}catch{}
   return v.status?{code:v.status===429?"quota":"provider",providerStatus:v.status,retryAt:v.retryAt}:
     {code:"ok",raw:v.raw,usage:clampUsage(v.usage)};
 }
 const body=route==="cloudflare"?{
   messages:[{role:"system",content:prompt.system},{role:"user",content:prompt.context}],
   response_format:{type:"json_object"},chat_template_kwargs:{enable_thinking:false},temperature:0,max_tokens:outputLimit
 }:route==="groq"?groqDreamRequest(prompt):{
   systemInstruction:{parts:[{text:prompt.system}]},contents:[{role:"user",parts:[{text:prompt.context}]}],
   generationConfig:{responseMimeType:"application/json",maxOutputTokens:256,thinkingConfig:{thinkingLevel:"MINIMAL"}}
 };
 let timer,reservation,received;
 const controller=new AbortController();
 try{
   if(route==="cloudflare"){
     const estimate=gemmaNeurons(Math.ceil(new TextEncoder().encode(JSON.stringify(body)).length/2),outputLimit);
     reservation=await host(env).reserveDreamInference(env.DEMO_ADMIN_TOKEN,estimate,generation);
     if(!reservation?.reservation)return {code:reservation?.status===409?"foreground":reservation?.status===429?"quota":"provider",
       providerStatus:reservation?.status,retryAt:reservation?.retryAt,attempted:false};
   }
   const call=infer(env,route,prompt.system,prompt.context,dreamRouteModel(env,route),
     body,undefined,controller.signal);
   return await Promise.race([call.then(v=>{received=v;return v.status?{
     code:v.status===429?"quota":"provider",providerStatus:v.status,retryAt:v.retryAt,usage:clampUsage(v.usage),
     ...(v.resource==="groq_local_quota"?{attempted:false}:{})
   }:{code:"ok",raw:v.raw,usage:clampUsage(v.usage)};}),new Promise(resolve=>{
     timer=setTimeout(()=>{resolve({code:"timeout"});controller.abort();},providerTime);
   })]);
 }finally{
   clearTimeout(timer);
   if(reservation?.reservation)await host(env).accountDreamInference(env.DEMO_ADMIN_TOKEN,reservation.day,reservation.reservation,
     received??{status:503}).catch(()=>{});
 }
}

// Provider-facing references are local to one pass. Keep exact identities and
// revision fences on the host. A derived note does not require a durable edge.
async function reflect(db,evidence,sources,stamp){
 const memories=[],references=new Map(),byId=new Map();
 function add(row){
   if(!row||row.providerRestricted||!boundedEvidence(row.text))return;
   if(byId.has(row.id))return byId.get(row.id);
   const id="m"+memories.length;
   byId.set(row.id,id);
   references.set(id,{id:row.id,revision:row.revision});
   memories.push({id,text:row.text.slice(0,1000),kind:row.kind,at:row.observedAt,confidence:row.confidence,
     fidelity:row.fidelity??(row.partial||row.text.length>1000?"fragment":"full"),
     ...(row.association?{via:byId.get(row.association.cue),relation:row.association.type}:{})});
   return id;
 }
 for(const row of evidence){
   if(row.type!=="recall")continue;
   const {memoryId,revision}=JSON.parse(sources.get(row.id).compact);
   const {memory}=await memoryAction(db,{action:"memory",op:"read",id:memoryId},stamp);
   if(memory?.revision===revision)row.recalled=add(memory);
 }
 const query=evidence.map(e=>e.text).join(" ");
 for(const row of await searchMemory(db,{...stamp,query,scope:"ordinary",associations:true}))add(row);
 for(const row of await searchMemory(db,{...stamp,scope:"minimal",limit:1,spontaneous:true}))add(row);
 return {memories,references};
}
// Admission and the primary high-water mark have already been decided.
// Passive impressions can only accompany this batch. Never read old raw
// wording to restore a faded or superseded recollection.
async function impressions(db,basis,evidence,memories,sources,start,local){
 const passive=[],witnesses=[];
 const seen=new Set();
 for(const x of sources.values()){
   const c=JSON.parse(x.compact);
   if(c.id||c.memoryId)seen.add(JSON.stringify([x.kind,c.id??c.memoryId,c.revision]));
 }
 const encoder=new TextEncoder();
 const charge=prompt=>encoder.encode(JSON.stringify(prompt)).length;
 const ceiling=local?subscriptionRequestBytes:24000-768;
 let used=0;
 const stamp={now:start,experience:basis.experience};
 const candidates=await rows(db.prepare(`${lifetime(stamp)}
   SELECT e.id,e.kind,e.at,e.compact,e.detail,m.content,m.fidelity FROM experience_stream e
   LEFT JOIN available m ON e.kind='recall' AND m.id=json_extract(e.compact,'$.memoryId')
    AND m.revision=json_extract(e.compact,'$.revision') AND m.sensitivity='private'
   WHERE e.sequence>? AND e.sequence<=? AND e.origin='host' AND e.eligible=0 AND e.material=0
    AND e.detail_until>? AND e.expires_at>? AND e.detail IS NOT NULL AND (
      (e.kind='perception' AND json_extract(e.compact,'$.lane') IN ('common','personal','journal','social')) OR
      (e.kind='recall' AND json_extract(e.compact,'$.mode')='context' AND m.id IS NOT NULL
       AND json_extract(e.compact,'$.via')<>'tool' AND NOT EXISTS(
        SELECT 1 FROM living_memory_sources s JOIN experience_stream x ON s.event_id=x.id
        WHERE s.memory_id=m.id AND x.origin='external' AND json_extract(x.compact,'$.provenance') IS NOT 'independent')))
   ORDER BY e.sequence DESC`).bind(basis.after,basis.through,start,start));
 for(const row of candidates){
   const c=JSON.parse(row.compact),detail=JSON.parse(row.detail);
   const id=c.id??c.memoryId,key=JSON.stringify([row.kind,id,c.revision]);
   if(!id||!Number.isSafeInteger(c.revision)||seen.has(key))continue;
   seen.add(key);
   const item={passive:true,type:row.kind,at:new Date(row.at).toISOString()};
   if(row.kind==="perception"){
     if(!boundedEvidence(detail.title))continue;
     Object.assign(item,{source:c.source,text:detail.title,stale:detail.stale,archived:detail.archived});
   }else{
     if(c.form!==row.fidelity&&!(c.form==="excerpt"&&row.fidelity==="full"))continue;
     const text=c.form==="excerpt"?Array.from(row.content).slice(0,c.characters).join(""):row.content;
     if(!boundedEvidence(text)||Array.from(text).length!==c.characters)continue;
     Object.assign(item,{text,form:c.form});
   }
   // Charge the escaped envelope once, then only the additional array items.
   const next=used?used+1+charge(JSON.stringify(item))-2:charge(proposalPrompt([...evidence,item],memories));
   if(next>ceiling)continue;
   used=next;
   passive.push(item);
   witnesses.push({id:row.id,kind:row.kind,compact:row.compact,detail:row.detail,
     ...(row.kind==="recall"?{memoryId:c.memoryId,revision:c.revision}:{})});
 }
 return {passive:passive.reverse(),witnesses};
}

function assemble(result,eligible,sources,references){
 const events=new Map(eligible.map(row=>[row.id,row]));
 const resolve=(basis,links=[])=>{
   const ids=new Set(),parents=new Set();
   for(const id of basis){
     if(references.has(id))parents.add(references.get(id).id);
     else{
       ids.add(sources.get(id).id);
       const m=events.get(id).recalled;
       if(m)parents.add(references.get(m).id);
     }
   }
   for(const link of links)parents.add(references.get(link.to).id);
   return {sourceIds:[...ids],parents:[...parents],links:links.map(l=>({...l,to:references.get(l.to).id}))};
 };
 return [...result.keep.map(id=>({...resolve([id]),content:groundedContent(events.get(id)),observedAt:sources.get(id).at})),
   ...result.notes.map(n=>({...resolve(n.basis,n.links),content:n.text,gist:n.gist,stability:n.stability,interpretation:true}))];
}

// The foreground actor calls this only under its admission fence. D1 still checks
// the independent lease, the current checkpoint and the selected source epochs.
export async function commitDream(db,basis,selections,now=Date.now()){
 if(!basis||!["generation","after","through","purgeEpoch","processed","experience"].every(k=>Number.isSafeInteger(basis[k])&&basis[k]>=0)||
    basis.through<=basis.after||basis.processed>maxBatch||!Array.isArray(selections)||selections.length>maxSelections||
    !Array.isArray(basis.events)||!Array.isArray(basis.memories))return {committed:false};
 const ids=new Set(basis.events.map(x=>x.id)),parents=new Set(basis.memories.map(x=>x.id));
 if(selections.some(s=>!s.content||s.sourceIds.some(id=>!ids.has(id))||s.parents.some(id=>!parents.has(id))||
    s.links.some(l=>!s.parents.includes(l.to))))return {committed:false};
 const guard={sql:`EXISTS(SELECT 1 FROM dreaming_checkpoint WHERE id=1 AND generation=? AND cursor=?)
   AND EXISTS(SELECT 1 FROM experience_meta WHERE id=1 AND purge_epoch=?)
   AND (SELECT count(*) FROM experience_stream e JOIN json_each(?) j ON e.id=json_extract(j.value,'$.id')
    WHERE sequence>? AND sequence<=? AND eligible=1 AND expires_at>?
    AND (json_extract(j.value,'$.fine')=0 OR detail_until>?))=?
   AND (${lifetime({experience:basis.experience,now})}
     SELECT count(*) FROM available m JOIN json_each(?) j ON m.id=json_extract(j.value,'$.id')
     WHERE m.revision=json_extract(j.value,'$.revision') AND m.sensitivity='private')=?`,
   args:[basis.generation,basis.after,basis.purgeEpoch,JSON.stringify(basis.events),basis.after,basis.through,now,now,ids.size,
     JSON.stringify(basis.memories),parents.size]};
 const passive=basis.passive??[];
 if(!Array.isArray(passive)||passive.length&&(!ids.size||new Set(passive.map(x=>x.id)).size!==passive.length))
   return {committed:false};
 if(passive.length){
   guard.sql+=` AND (SELECT count(*) FROM experience_stream e JOIN json_each(?) j ON e.id=json_extract(j.value,'$.id')
    WHERE sequence>? AND sequence<=? AND origin='host' AND eligible=0 AND material=0 AND expires_at>? AND detail_until>?
    AND e.kind=json_extract(j.value,'$.kind') AND compact=json_extract(j.value,'$.compact') AND detail=json_extract(j.value,'$.detail')
    AND ((e.kind='perception' AND json_extract(compact,'$.lane') IN ('common','personal','journal','social'))
     OR (e.kind='recall' AND json_extract(compact,'$.mode')='context'
       AND json_extract(compact,'$.memoryId')=json_extract(j.value,'$.memoryId')
       AND json_extract(compact,'$.revision')=json_extract(j.value,'$.revision'))))=?`;
   guard.args.push(JSON.stringify(passive),basis.after,basis.through,now,now,passive.length);
 }
 const prepared=selections.flatMap((note,index)=>dreamMemoryStatements(db,{...note,
   contextIds:note.interpretation?passive.map(x=>x.id):[],
   contextParents:note.interpretation?passive.filter(x=>x.memoryId).map(x=>x.memoryId):[],
   id:note.interpretation?`reflection:${basis.through}:${index}`:"dream:"+note.sourceIds[0],
   experience:basis.experience,now,guard,purgeEpoch:basis.purgeEpoch}));
 const used=new Set(selections.flatMap(s=>s.sourceIds));
 prepared.push(db.prepare(`UPDATE dreaming_checkpoint SET cursor=?,batches=batches+1,retained=retained+?,
   unstored=unstored+?,last_commit_at=? WHERE id=1 AND (${guard.sql})`)
   .bind(basis.through,selections.length,basis.processed-used.size,now,...guard.args));
 const result=await db.batch(prepared);
 return changed(result.at(-1))?{committed:true,retained:selections.length,cursor:basis.through}:{committed:false};
}

export class Dreaming extends DurableObject {
 migrationStatus(){return migrationStatus(this);}
 migrationFreeze(id){return migrationFreeze(this,id,async()=>!(await this.ctx.storage.get("lease"))?.until||
   (await this.ctx.storage.get("lease")).until<=Date.now());}
 migrationSnapshot(id){return migrationSnapshot(this,id);}
 migrationRestore(id,snapshot){return migrationRestore(this,id,snapshot,this.env.MIGRATION_LOCAL_IMPORT);}
 migrationThaw(id){return migrationThaw(this,id);}
 async cycleSummary(){
   const log=await this.ctx.storage.get("cycle-log-v1");
   return log?{cycles:log.total,interruptions:log.interruptions,calls:log.calls,tokens:log.tokens,
     last:log.recent[0]??null}:null;
 }
 async status(){
   const storage=this.ctx.storage;
   const [data,budget,gates,next,cp,cycleLog]=await Promise.all([storage.get("status"),storage.get("budget"),
     storage.get("gates"),storage.getAlarm(),checkpoint(this.env.MEMORY_DB).catch(()=>null),storage.get("cycle-log-v1")]);
   return {version:policyVersion,next,...data,checkpoint:cp,budget,gates,cycleLog};
 }
 async nudge(observation={}){return migrationWork(this,()=>this.#nudge(observation),()=>({scheduled:false}));}
 async #nudge(observation){
   const now=Date.now();
   await this.ctx.storage.transaction(async t=>{
     const prior=await t.get("wake-stats")??{};
     const next=addWakeStats(prior,observation);
     if(next!==prior)await t.put("wake-stats",next);
     if(observation.deliveryPending===true)await t.put("delivery-pending",crypto.randomUUID());
     const due=now+(subscriptionOnly(this.env)?hour:20_000),previous=await t.getAlarm();
     if(previous===null||!subscriptionOnly(this.env)&&previous>due)await t.setAlarm(due);
   });
   return {scheduled:true};
 }
 async claim(now,schedule){
   return this.ctx.storage.transaction(async t=>{
     const previous=await t.get("lease");
     if(previous?.until>now){
       if(schedule)await t.setAlarm(previous.until+1000);
       return null;
     }
     const budget=await t.get("budget");
     if(previous?.start)await this.recordCycle(t,previous,{code:"interrupted",endedAt:now},budget);
     const lease={id:crypto.randomUUID(),until:now+leaseTime,
       ...(schedule?{start:now,budget}: {})};
     await t.put("lease",lease);
     if(schedule)await t.setAlarm(lease.until);
     return lease;
   });
 }
 async finish(lease,next,status){
   await this.ctx.storage.transaction(async t=>{
     if((await t.get("lease"))?.id!==lease.id)return;
     await t.delete("lease");
     if(status){
       const prior=await t.get("status")??{};
       await t.put("status",{...prior,...status});
       if(lease.start)await this.recordCycle(t,lease,{...status,next,endedAt:Date.now()},await t.get("budget"));
     }
     if(next!==null){
       const alarm=await t.getAlarm();
       if(alarm===null||alarm===lease.until||alarm>next)await t.setAlarm(Math.max(Date.now()+1000,next));
     }
   });
 }
 async recordCycle(store,lease,result,budget){
   const prior=await store.get("cycle-log-v1")??{total:0,interruptions:0,calls:0,tokens:0,recent:[]};
   // The alarm and the explicit provider check share a lease. Usage deltas
   // therefore belong to this cycle, including interrupted calls already reserved.
   const baseline=lease.budget?.until===budget?.until?lease.budget:undefined;
   const calls=Math.max(0,(budget?.attempts??0)-(baseline?.attempts??0));
   const tokens=Math.max(0,(budget?.tokens??0)-(baseline?.tokens??0));
   const cycle={at:lease.start,endedAt:result.endedAt,next:result.next??null,code:result.code,calls,tokens,
     ...(Number.isSafeInteger(result.pending)?{pending:result.pending}:{}),
     ...(result.impressions?{impressions:result.impressions}:{}),
     ...(Number.isSafeInteger(result.lastYield)?{retained:result.lastYield}:{}),
     ...(result.route?{route:result.route}:{}),...(result.routing?{routing:result.routing}:{})};
   await store.put("cycle-log-v1",{total:prior.total+1,interruptions:prior.interruptions+(result.code==="interrupted"?1:0),
     calls:prior.calls+calls,tokens:prior.tokens+tokens,recent:[cycle,...prior.recent].slice(0,40)});
 }
 async call(route,evidence,generation,choice,memories){
   const now=Date.now();
   const day=nextUtcDay(now);
   const storage=this.ctx.storage;
   const budget=await storage.get("budget")??{};
   const attempts=budget.until===day?budget.attempts:0;
   const reserved={until:day,attempts:attempts+1,tokens:budget.until===day?budget.tokens:0};
   await storage.put("budget",reserved);
   const result=await ask(this.env,route,evidence,generation,choice,memories);
   if(result.attempted===false)await storage.put("budget",{...reserved,attempts});
   else if(result.usage)await storage.put("budget",{...reserved,tokens:reserved.tokens+result.usage});
   return result;
 }
 async check(route,generation,choice=defaultSubscription){
   const storage=this.ctx.storage;
   const model=route==="subscription"?choice.model+"/"+choice.effort:dreamRouteModel(this.env,route);
   if(!model||route==="gemini"&&!this.env.GEMINI_FREE_KEY)return {passed:false,code:"unconfigured"};
   const gates=await storage.get("gates")??{};
   const prior=gates[route], now=Date.now();
   if(prior?.model===model&&prior.version===policyVersion&&prior.validUntil>now)return prior;
   const returned=await this.call(route,gateFixture.rows,generation,choice);
   if(returned.code==="foreground")return {passed:false,code:"foreground",validUntil:now+60_000};
   const score=scoreSelection(returned.raw,gateFixture);
   // Measure the legacy preference benchmark separately from wire/source integrity.
   if(route==="subscription"){
     score.historicalMatch=score.passed;
     score.passed=score.valid;
   }
   const code=returned.code==="ok"?(score.passed?"passed":score.valid?"semantic_reject":"schema_reject"):returned.code;
   const verdict={...score,model,version:policyVersion,at:now,code,usage:returned.usage??0,providerStatus:returned.providerStatus,
     validUntil:returned.retryAt>now?returned.retryAt:now+(score.passed?qualityTtl:retryQuality)};
   await storage.put("gates",{...gates,[route]:verdict});
   return verdict;
 }
 // Explicit synthetic check, using only fixed evidence. Automatic alarms perform
 // the same check before the first private inference or commit.
 async evaluate(){return migrationWork(this,()=>this.#evaluate(),()=>({code:"migration_frozen"}));}
 async #evaluate(){
   const now=Date.now(),lease=await this.claim(now,false);
   if(!lease)return {code:"busy"};
   try{
     const before=await host(this.env).dreamAdmission(this.env.DEMO_ADMIN_TOKEN);
     if(!wakeWindow({},before,now).canStart)return {code:"foreground"};
     if(subscriptionOnly(this.env))return {subscription:await this.check("subscription",before.generation)};
     const cloudflare=await this.check("cloudflare",before.generation);
     const again=await host(this.env).dreamAdmission(this.env.DEMO_ADMIN_TOKEN);
     const gemini=wakeWindow({},again,Date.now()).canStart?await this.check("gemini",again.generation):{passed:false,code:"foreground"};
     const last=await host(this.env).dreamAdmission(this.env.DEMO_ADMIN_TOKEN);
     const groq=groqModels(this.env).length&&wakeWindow({},last,Date.now()).canStart?await this.check("groq",last.generation):undefined;
     return {cloudflare,gemini,...(groq?{groq}:{})};
   }finally{await this.finish(lease,null);}
 }
 async select(start,eligible,admission,stats,routes,routing,memories){
   const cooling=await this.ctx.storage.get("provider-cooldowns")??{};
   const deferred=[];
   const wait=(route,code,next,providerStatus)=>{
     routing.push({route,code,retryAt:next,...(providerStatus?{providerStatus}:{})});
     deferred.push({code,next});
   };
   const stillIdle=async()=>{
     const current=await host(this.env).dreamAdmission(this.env.DEMO_ADMIN_TOKEN);
     return current.generation===admission.generation&&wakeWindow(stats,current,Date.now()).canStart?current:null;
   };
   for(const choice of routes){
     const {id,privateEvidence}=choice;
     if(!privateEvidence){routing.push({route:id,code:"private_policy"});continue;}
     const now=Date.now();
     if(cooling[id]?.until>now){wait(id,"provider_cooldown",cooling[id].until);continue;}
     const current=await stillIdle();
     if(!current)return {next:Date.now()+3*minute,code:"foreground"};
     if(Date.now()+(subscriptionOnly(this.env)?dreamTransport:providerTime)+1000>=start+leaseTime){wait(id,"cycle_budget",Date.now()+20_000);break;}
     const gate=await this.check(id,current.generation,choice);
     if(!gate.passed){wait(id,"quality_gate_"+gate.code,gate.validUntil??Date.now()+retryQuality,gate.providerStatus);continue;}
     const ready=await stillIdle();
     if(!ready)return {next:Date.now()+3*minute,code:"foreground"};
     if(Date.now()+(subscriptionOnly(this.env)?dreamTransport:providerTime)+1000>=start+leaseTime){wait(id,"cycle_budget",Date.now()+20_000);break;}
     const response=await this.call(id,eligible,ready.generation,choice,memories);
     if(response.code==="foreground")return {next:Date.now()+3*minute,code:"foreground"};
     const proposal=response.code==="ok"?parseDream(response.raw,eligible,memories):null;
     if(proposal){routing.push({route:id,code:"selected"});return {route:id,...proposal};}
     const code=response.code==="ok"?"proposal_rejected":response.code;
     const next=response.retryAt>Date.now()?response.retryAt:
       code==="quota"?nextUtcDay(Date.now()):Date.now()+(code==="proposal_rejected"?hour:30*minute);
     cooling[id]={until:next,code};
     await this.ctx.storage.put("provider-cooldowns",cooling);
     wait(id,code,next,response.providerStatus);
   }
   if(!deferred.length)return {next:start+hour,code:"no_private_route"};
   return deferred.reduce((earliest,route)=>route.next<earliest.next?route:earliest);
 }
 async work(start){
   const storage=this.ctx.storage,db=this.env.MEMORY_DB;
   const [policy,admission,stats,prior,pendingDelivery]=await Promise.all([memoryPolicy(db),host(this.env).dreamAdmission(this.env.DEMO_ADMIN_TOKEN),
     storage.get("wake-stats").then(x=>x??{}),storage.get("status"),storage.get("delivery-pending")]);
   const window=wakeWindow(stats,admission,start);
   // A paused or listening foreground can keep a deferred inbox for days.
   // Bounded expiry and delivery recovery still run while no wake is imminent.
   const canMaintain=Number.isSafeInteger(admission.generation)&&!admission.active&&
     (admission.nextAt==null||admission.nextAt-start>=30_000);
   if(!window.canStart&&!canMaintain)return {next:window.checkAt,code:"foreground"};
   const maintenanceDue=(prior?.maintained??0)<start-12*hour;
   if(pendingDelivery||maintenanceDue){
     const result=await host(this.env).dreamMaintain(this.env.DEMO_ADMIN_TOKEN);
     if(!result?.ok)return {next:start+5*minute,code:"delivery_pending"};
     if(pendingDelivery)await storage.transaction(async t=>{
       if(await t.get("delivery-pending")===pendingDelivery)await t.delete("delivery-pending");
     });
   }
   if(maintenanceDue){
     const experience=await db.prepare("SELECT material_count FROM experience_meta WHERE id=1").first("material_count");
     const local=this.env.MIGRATION_LOCAL_IMPORT==="yes"||this.env.LOCAL_ASTRA_CONTEXT==="owner-local";
     let capacityBytes;
     if(local&&this.env.LOCAL_CAPACITY){
       try{capacityBytes=(await (await this.env.LOCAL_CAPACITY.fetch("http://capacity.internal/")).json()).available;}catch{}
     }
     await memoryMaintenance(db,{experience,now:start,local,capacityBytes});
     await storage.put("status",{...prior,maintained:start});
   }
   if(!window.canStart){
     const next=admission.nextAt==null&&!admission.active?start+(admission.queued?hour:12*hour):window.checkAt;
     return {next,code:"foreground"};
   }
   const cp=await checkpoint(db);
   if(!cp)return {next:start+hour,code:"schema_wait"};
   if(!policy.dreaming)return {next:start+12*hour,code:"disabled"};
   const batch=await rows(db.prepare(`SELECT sequence,id,at,kind,origin,compact,detail_until>? AS fine,
     CASE WHEN detail_until>? THEN detail END detail,CASE WHEN detail_until>? THEN source_ref END source_ref FROM experience_stream
     WHERE eligible=1 AND sequence>? AND expires_at>? ORDER BY sequence LIMIT ?`).bind(start,start,start,cp.cursor,start,maxBatch));
   const local=subscriptionOnly(this.env);
   if(!batch.length)return {next:start+(local?2:12)*hour,code:"idle",pending:0};
   const wait=local?3*hour:holdAge;
   const threshold=Math.min(maxBatch,(local?5:0)+adaptiveBatch(stats,window,prior?.lastYield)),age=Math.max(0,start-batch[0].at);
   const stat={threshold,pending:batch.length,oldestAge:age,margin:window.margin};
   if(batch.length<threshold&&age<wait){
     return {next:Math.max(start+20_000,Math.min(start+2*hour,batch[0].at+wait)),code:"accumulating",...stat};
   }
   const lease=await begin(db,cp.cursor);
   if(!lease)return {next:start+3*minute,code:"conflict",...stat};
   const refs=batch.filter(x=>x.source_ref).map(x=>x.source_ref);
   const owners=refs.length?await host(this.env).dreamSources(refs,this.env.DEMO_ADMIN_TOKEN):{};
   const {rows:eligible,sources,through}=collectEvidence(batch,owners??{});
   const basis={...lease,memories:[],events:[...sources.values()].map(({id,fine})=>({id,fine})),hostGeneration:admission.generation,after:cp.cursor,through,processed:batch.filter(row=>row.sequence<=through).length};
   let selections=[],route;
   const routing=[];
   if(eligible.length){
     const configured=await readModelRoutes(async command=>{
       const response=await this.env.BROKER.fetch("https://broker.internal/",{method:"POST",body:JSON.stringify(command),
         signal:AbortSignal.timeout(3000)});
       if(!response.ok)throw Error("router_unavailable");
       return response.json();
     },undefined,groqModels(this.env),subscriptionOnly(this.env));
     const context=await reflect(db,eligible,sources,{now:start,experience:lease.experience});
     basis.memories=[...context.references.values()];
     const extra=await impressions(db,basis,eligible,context.memories,sources,start,local).catch(()=>null);
     if(extra?.passive.length){
       basis.passive=extra.witnesses;
       stat.impressions=extra.passive.length;
       for(const w of basis.passive)if(w.memoryId&&!basis.memories.some(m=>m.id===w.memoryId))
         basis.memories.push({id:w.memoryId,revision:w.revision});
     }
     const result=await this.select(start,[...eligible,...(extra?.passive??[])],admission,stats,dreamRoutes(this.env,configured),routing,context.memories);
     if(!result.keep)return {...result,...stat,routing,route:null};
     route=result.route;
     selections=assemble(result,eligible,sources,context.references);
   }
   const committed=await host(this.env).dreamCommit(basis,selections,this.env.DEMO_ADMIN_TOKEN);
   if(!committed?.committed)return {next:Date.now()+3*minute,code:"commit_deferred",...stat,route:route??null,routing};
   return {next:Date.now()+4*minute,code:"consolidated",...stat,route:route??null,routing,lastYield:committed.retained,lastCommit:Date.now()};
 }
 async alarm(){return migrationWork(this,()=>this.#alarm());}
 async #alarm(){
   const start=Date.now(),lease=await this.claim(start,true);
   if(!lease)return;
   let outcome;
   try{outcome=await this.work(start);}
   catch(e){outcome={next:Date.now()+30*minute,code:"error",errorType:e?.name??"Error"};}
   const {next,...status}=outcome;
   await this.finish(lease,next,{errorType:null,route:null,routing:[],...status,at:start,durationMs:Date.now()-start});
 }
}
