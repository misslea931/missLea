import {openArchive,forImport} from "./uam/service/archive.mjs";
import {componentInventory} from "./component-inventory.mjs";
import {createRequire} from "node:module";
import {createHash,randomUUID} from "node:crypto";
import {readFile,mkdir,realpath,statfs} from "node:fs/promises";
import {createServer} from "node:net";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {openLocalAstra,bindLocalAstra} from "../local-astra/windows.mjs";
import {loadApiKey,withOpenAI} from "../local-astra/openai-api.mjs";
import {digest,openRevisions,ownWorker,writeAtomic} from "./revisions.mjs";
import {exportD1,importD1} from "./d1-transfer.mjs";
import {createPublicOutbound} from "./public-outbound.mjs";

const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
const workerNames={host:"misslea-local-host",agent:"misslea-local-agent",rpc:"misslea-local-services"};
const bindingNames=new Set(["DEMO_ADMIN_TOKEN","DEMO_SOURCE_SHA","TELEGRAM_OWNER_ID","TELEGRAM_BOT_TOKEN",
 "TELEGRAM_WEBHOOK_SECRET","TRACE_READER","OWNER_CONTACT_EMAIL","FREE_CLOUDFLARE_VERIFIED",
 "GEMINI_FREE_MODEL","GEMINI_FREE_KEY","FREE_GEMINI_VERIFIED","GEMINI_PRIVATE_FREE_VERIFIED","GROQ_PRIVATE_VERIFIED","GROQ_MODELS"]);
const operations=new Set(["authority","broker","tools","ai","groq","ownerAssist","ownerRelease","ingressClaim","ingressAck"]);
const common={modules:true,compatibilityDate:"2026-11-16",cf:false};
const unavailable={ok:false,error:{name:"Error",code:"bridge_unavailable",status:503}};
const json=value=>Response.json(value);
const silent=()=>{};
const fetchPath=async(runtime,path,init)=>runtime.dispatchFetch("http://localhost"+path,init);
export const defaultRoot=()=>process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,"MissLeaLocal"):null;

export async function buildRuntimeSource(path){
 // esbuild captures the initial process directory when the module loads.
 // Pin relative source annotations even for fresh processes in other folders.
 return (await build({absWorkingDir:fileURLToPath(new URL("../",import.meta.url)),entryPoints:[path],bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
}

export function validateSettings(settings){
 const {bindings,bridgeUrl,bridgeToken,memoryId,port=8765,hostSha256,agentSha256,inferenceMode}=settings??{};
 if(![undefined,"subscription-only","mixed"].includes(inferenceMode)||settings?.version!==1||!bindings||Array.isArray(bindings)||Object.keys(bindings).some(name=>!bindingNames.has(name))||
    ["DEMO_ADMIN_TOKEN","DEMO_SOURCE_SHA","TELEGRAM_OWNER_ID","TELEGRAM_BOT_TOKEN","TELEGRAM_WEBHOOK_SECRET"].some(name=>typeof bindings[name]!=="string"||!bindings[name])||
    typeof bridgeToken!=="string"||bridgeToken.length<32||typeof memoryId!=="string"||!memoryId||
    !Number.isInteger(port)||port<1||port>65535||![hostSha256,agentSha256].every(id=>typeof id==="string"&&/^[0-9a-f]{64}$/.test(id)))
   throw Error("local_runtime_settings");
 const url=new URL(bridgeUrl);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/local-runtime/bridge")throw Error("local_runtime_bridge_url");
 let groqModels=bindings.GROQ_MODELS;
 if(typeof groqModels==="string")groqModels=JSON.parse(groqModels);
 if(groqModels!==undefined&&!Array.isArray(groqModels))throw Error("local_groq_models");
 return {...settings,bindings:{...bindings,...(groqModels===undefined?{}:{GROQ_MODELS:groqModels})},port};
}

export function remoteBridge(settings,fetcher=fetch){
 return async(operation,args,generation)=>{
   if(!operations.has(operation)||!Array.isArray(args))return unavailable;
   try{
     const response=await fetcher(settings.bridgeUrl,{method:"POST",redirect:"error",
       headers:{authorization:"Bearer "+settings.bridgeToken,"content-type":"application/json",
         ...(operation!=="authority"&&generation?{"x-misslea-generation":generation}:{})},
       body:JSON.stringify({operation,args}),signal:AbortSignal.timeout(42_000)});
     const result=await response.json();
     return result?.ok===true||result?.ok===false?result:unavailable;
   }catch{return unavailable;}
 };
}

export async function lockRuntime(root){
 await mkdir(root,{recursive:true});
 const resolved=await realpath(root);
 if(process.platform==="win32"&&resolved.toLowerCase()!==resolve(root).toLowerCase())throw Error("local_runtime_path_redirected");
 root=resolved;
 const id=createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0,24);
 const path=process.platform==="win32"?"\\\\.\\pipe\\misslea-local-runtime-"+id:join(root,"runtime.sock");
 const lock=createServer(socket=>socket.destroy());
 await new Promise((ok,fail)=>{lock.once("error",()=>fail(Error("local_runtime_in_use")));lock.listen(path,ok);});
 return async()=>new Promise(resolve=>lock.close(resolve));
}

export async function validateAgent(source){
 const probe=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",port:0,
   workers:[{...common,name:"candidate",script:source,outboundService:()=>new Response(null,{status:403})}]}));
 try{
   await probe.ready;
   const agent=await probe.getWorker("candidate");
   if(!Number.isSafeInteger(await agent.executionVersion())||!(await agent.checkRouting()))throw Error("agent_rpc_contract");
 }finally{await probe.dispose();}
}

export async function startRuntime({root,settings,hostSource,initialAgent,call=remoteBridge(settings),subscription,
  outbound,port=settings.port,log=silent,maintenance=true}){
 root=resolve(root);
 const unlock=await lockRuntime(root);
 let archive,runtime,component,revisionStore,timer,maintenanceWork,publicOutbound;
 try{
   if(!outbound){publicOutbound=createPublicOutbound();outbound=publicOutbound.handler;}
   const startupHost=digest(hostSource),startupAgent=digest(initialAgent);
   if(startupHost!==settings.hostSha256||startupAgent!==settings.agentSha256)throw Error("local_release_digest");
   const authorityPath=join(root,"migration.json");
   let imported;
   try{imported=JSON.parse(await readFile(authorityPath,"utf8"));}catch(error){if(error.code!=="ENOENT")throw error;}
   const saveImport=async value=>{await writeAtomic(authorityPath,JSON.stringify(value));imported=value;};
   async function cloudAuthority(id,generation){
     const result=await call("authority",[]);
     if(!result.ok||result.value?.id!==id||result.value.generation!==generation||result.value.committed!==true||typeof result.value.proof!=="string")
       throw Error("cloud_authority_unverified");
     return result.value;
   }
   if(imported?.handedOff)throw Error("local_handoff_complete");
   if(imported?.authorityLost)throw Error("local_authority_lost");
   if(imported?.activationAuthorized)await cloudAuthority(imported.authorityId,imported.generation);
   archive=await openArchive(root,log);
   let signalAuthorityLost,fenced=false;
   const authorityLost=new Promise(resolve=>{signalAuthorityLost=resolve;});
   async function fence(){
     if(fenced)return;
     fenced=true;
     try{if(imported)await saveImport({...imported,authorityLost:true});}
     finally{signalAuthorityLost();log({authority:"lost"});}
   }
   async function invoke(operation,args){
     if(fenced)return unavailable;
     const result=await call(operation,args,imported?.generation);
     if(result.error?.code==="stale_generation")await fence();
     return result;
   }
   revisionStore=await openRevisions(join(root,"release","agent-revisions"),initialAgent);
   const rpcScript=await readFile(new URL("./rpc-bridge.mjs",import.meta.url),"utf8");
   // Free inference remains usable if the subscription profile is missing,
   // unavailable, or already revoked.
   if(subscription===undefined){try{component=await openLocalAstra();}catch{log({subscription:"unavailable"});}}
   else component=subscription;
   if(component&&subscription===undefined&&process.platform==="win32"){
     try{
       const key=await loadApiKey(root);
       if(key){
         component=withOpenAI(component,key);
         log({openaiApi:"configured"});
       }
     }catch{log({openaiApi:"unavailable"});}
   }
   let loaded=revisionStore.active;
   const subscriptionOnly=settings.inferenceMode==="subscription-only";
   const broker=operation=>async request=>{
     try{
       const command=await request.json();
       // Explicit inference endpoints also remain disabled through the general
       // account adapter. Other delegated service permissions are retained.
       if(subscriptionOnly&&["cloudflare","worker"].includes(command.action)&&
          /(?:^|\/)ai\/(?:run|models)(?:[/?]|$)/i.test(command.path??""))
         return json({error:"subscription_only"});
       if(command.action==="worker"&&command.name==="misslea-first-demo"){
         const hostId=settings.hostSha256;
         if(command.op==="active")return json({value:[{version:hostId,id:hostId,percentage:100,placement:"owner-local"}]});
         if(command.op==="versions")return json({value:[{id:hostId,version:hostId}]});
         if(command.op==="compatible")return json({value:{compatible:command.version===hostId}});
         if(command.op==="restore"&&command.version===hostId)return json({value:{status:"restored",version:hostId,already:true}});
         return json({error:"portable_host_recovery_required"});
       }
       const own=await ownWorker(command,revisionStore,validateAgent,()=>loaded);
       if(own)return json(own);
       const result=await invoke(operation,[command]);
       return json(result.ok?result.value:{error:result.error?.code??"bridge_unavailable"});
     }catch{return json({error:"bridge_unavailable"});}
   };
   const rpc=async request=>{
     try{
       const {operation,args}=await request.json();
       if(subscriptionOnly&&["ai","groq"].includes(operation))return json(unavailable);
       if(!["ai","groq","ownerAssist","ownerRelease"].includes(operation))return json(unavailable);
       return json(await invoke(operation,args));
     }catch{return json(unavailable);}
   };
   const optionsFor=async id=>{

     const options={host:"127.0.0.1",port,resourcePersistencePath:join(root,"state"),workers:[
       {...common,name:workerNames.host,script:hostSource,outboundService:outbound,
         bindings:{...settings.bindings,LOCAL_RUNTIME_BRIDGE_TOKEN:settings.bridgeToken,MIGRATION_LOCAL_IMPORT:"yes",
           LOCAL_SUBSCRIPTION_ONLY:subscriptionOnly?"yes":"no",LOCAL_HOST_REVISION:settings.hostSha256,LOCAL_AGENT_REVISION:id,LOCAL_RUNTIME_PLATFORM:process.platform},
         d1Databases:{MEMORY_DB:{id:settings.memoryId}},
         durableObjects:{FirstDemo:{className:"FirstDemo",useSQLite:true},DREAMING:{className:"Dreaming",useSQLite:true}},
         serviceBindings:{AGENT:workerNames.agent,LIVING:archive.handler,LOCAL_CAPACITY:async()=>{
            const usage=await statfs(root);
            return json({available:usage.bavail*usage.bsize});
          },BROKER:broker("broker"),TOOLS:broker("tools"),
           AI:workerNames.rpc,GROQ:workerNames.rpc,OWNER_RETURN:workerNames.rpc}},
       {...common,name:workerNames.agent,script:await revisionStore.source(id),outboundService:outbound,
         serviceBindings:{BROKER:broker("broker"),TOOLS:broker("tools")}},
       {...common,name:workerNames.rpc,script:rpcScript,outboundService:()=>new Response(null,{status:403}),serviceBindings:{SERVICE:rpc}}
     ]};
     return convertV4MiniflareOptions(component?bindLocalAstra(options,workerNames.host,component):options);
   };
   async function start(id){
     const candidate=new Miniflare(await optionsFor(id));
     try{await candidate.ready;return candidate;}catch(e){await candidate.dispose();throw e;}
   }
   try{runtime=await start(loaded);}catch(error){
     if(!revisionStore.previous)throw error;
     loaded=await revisionStore.restore(revisionStore.previous);
     runtime=await start(loaded);
     log({agent:"restored",revision:loaded});
   }
   const admin={authorization:"Bearer "+settings.bindings.DEMO_ADMIN_TOKEN};
   async function manage(path,body){
     const response=await fetchPath(runtime,path,body===undefined?{headers:admin}:{method:"POST",headers:admin,body:JSON.stringify(body)});
     if(!response.ok)throw Error("local_management_"+response.status);
     return response.json();
   }
   let switchDuration=0;
   async function applyRevision(){
     if(loaded===revisionStore.active||worldWork)return;
     const [status,memory]=await Promise.all([manage("/status"),manage("/memory-status")]);
     // Keep the accepted Workerd segment alive until its normal boundary.
     // Existing watchdog/receipts handle a process loss during replacement.
     const started=Date.now();
     if(status.hasInFlight||[status.physicalAlarm,memory.dream?.next].some(at=>at!=null&&at<=started+switchDuration))return;
     const next=revisionStore.active;
     try{await runtime.setOptions(await optionsFor(next));loaded=next;switchDuration=Date.now()-started;log({agent:"activated",revision:next});}
     catch{
       await revisionStore.restore(loaded);
       await runtime.setOptions(await optionsFor(loaded));
       log({agent:"restored",revision:loaded});
     }
   }
   async function ingress(){
     const result=await invoke("ingressClaim",[]);
     if(!result.ok||!Array.isArray(result.value))return;
     const done=[];
     for(const item of result.value){
       if(!item||typeof item.id!=="string"||!["telegram","event"].includes(item.kind))continue;
       const response=item.kind==="telegram"?await fetchPath(runtime,"/telegram",{method:"POST",
         headers:{"x-telegram-bot-api-secret-token":settings.bindings.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(item.payload)}):
         await fetchPath(runtime,"/migration/ingress",{method:"POST",headers:admin,body:JSON.stringify(item.payload)});
       if(response.ok)done.push(item.id);else break;
     }
     if(done.length)await invoke("ingressAck",[done]);
   }
   let maintenancePaused=false,nextDrain=0,worldWork,nextWorldCheck=0;
   async function tick(){
     try{
       if(maintenancePaused||fenced||!imported?.activationAuthorized||imported.handedOff)return;
       const current=await call("authority",[]);
       if(current.ok&&(current.value?.id!==imported.authorityId||current.value.generation!==imported.generation||current.value.committed!==true)){
         await fence();return;
       }
       const status=await manage("/migration/status");
       if(!status.active||status.frozen)return;
       // Public collection is independent of ingress, alarms and inference. Never
       // block delivery on a remote publisher or overlap maintenance batches.
       if(subscriptionOnly&&!worldWork&&Date.now()>=nextWorldCheck){
         nextWorldCheck=Date.now()+60000;
         worldWork=manage("/world-refresh",{}).then(({nextCheck})=>{
           if(Number.isSafeInteger(nextCheck))nextWorldCheck=nextCheck;
         }).catch(()=>log({world:"unavailable"}))
           .finally(()=>{worldWork=undefined;});
       }
       await applyRevision();await ingress();if(Date.now()>=nextDrain){nextDrain=Date.now()+60000;await manage("/archive-drain",{});}
     }catch{log({maintenance:"unavailable"});}
   }
   if(maintenance)timer=setInterval(()=>{
     if(!maintenanceWork)maintenanceWork=tick().finally(()=>{maintenanceWork=undefined;});
   },5000);
   const database=()=>runtime.getD1Database("MEMORY_DB",workerNames.host);
   async function importState(payload){
     const snapshot=forImport(payload.snapshot??payload,root);
     const id=snapshot.freezeId,authorityId=payload.authorityId??id;
     const generation=payload.generation??id;
     if(typeof id!=="string"||typeof authorityId!=="string"||generation!==id||typeof payload.d1SQL!=="string")throw Error("local_import_payload");
     const status=await manage("/migration/status");
     if(status.active||imported&&imported.id!==id)throw Error("local_import_existing_state");
     const dumpDigest=digest(payload.d1SQL);
     if(imported?.dumpDigest&&imported.dumpDigest!==dumpDigest)throw Error("local_import_d1_mismatch");
     if(!imported)await saveImport({id,authorityId,generation,dumpDigest,d1Imported:false,activationAuthorized:false});
     if(!imported.d1Imported){
       await importD1(await database(),payload.d1SQL);
       await saveImport({...imported,d1Imported:true});
     }
     const receipt=await manage("/migration/import",{id,snapshot});
     if(receipt.ready!==true||receipt.id!==id)throw Error("local_import_receipt");
     return {id,authorityId,generation,d1Imported:true,ready:true};
   }
   async function activate(){
     if(!imported?.d1Imported)throw Error("local_import_required");
     const receipt=await cloudAuthority(imported.authorityId,imported.generation);
     await saveImport({...imported,activationAuthorized:true});
     const activated=await manage("/migration/activate",{id:imported.id,authorityId:imported.authorityId,generation:imported.generation,proof:receipt.proof});
     if(!activated.ready)throw Error("local_activation_receipt");
     return {id:imported.id,authorityId:imported.authorityId,generation:imported.generation,ready:true};
   }
   async function checkpoint({handoff=false,beforeCommit}={}){
     if(!imported?.activationAuthorized)throw Error("local_activation_required");
     maintenancePaused=true;
     await maintenanceWork;
     await worldWork;
     const id=randomUUID();
     let frozen=false,committed=false;
     try{
       const receipt=await manage("/migration/freeze",{id});
       if(!receipt.ready)throw Error("local_checkpoint_busy");
       frozen=true;
       const snapshot=await manage("/migration/export",{id});
       snapshot.objects.foreground.uam=await archive.send({method:"portable"});
       const history=revisionStore.history();
       const releases=await Promise.all(history.map(async item=>({...item,source:await revisionStore.source(item.id)})));
       const payload={version:1,authorityId:imported.authorityId,previousGeneration:imported.generation,generation:id,
         snapshot,d1SQL:await exportD1(await database()),
         settings,hostSource,initialAgent,revisions:{active:revisionStore.active,loaded,previous:revisionStore.previous,history:releases}};
       if(handoff){
         if(typeof beforeCommit!=="function")throw Error("handoff_checkpoint_required");
         // Persist the encrypted transfer candidate before relinquishing the
         // source. A failed final receipt write still leaves recoverable data.
         await beforeCommit(payload);
         const authority=await cloudAuthority(imported.authorityId,imported.generation);
         const receipt=await manage("/migration/commit",{id,authorityId:imported.authorityId,generation:imported.generation,proof:authority.proof});
         if(!receipt.ready||typeof receipt.sourceProof!=="string")throw Error("local_handoff_receipt");
         committed=true;
         await saveImport({...imported,handedOff:true,nextGeneration:id});
         payload.sourceReceipt=receipt;
       }
       return payload;
     }finally{
       if(frozen&&!committed)try{await manage("/migration/activate",{id});}finally{maintenancePaused=false;}
       else maintenancePaused=false;
     }
   }
   return {probe:()=>archive.send({method:"probe"}),get runtime(){return runtime;},get loadedRevision(){return loaded;},
     get inventory(){
       return componentInventory({components:{
         host:{loaded:startupHost,packaged:startupHost},
         agent:{selected:revisionStore.active,loaded,packaged:startupAgent}
       }});
     },get subscriptionBound(){return !!component;},get authority(){return imported?{id:imported.authorityId,generation:imported.generation,handedOff:!!imported.handedOff}:null;},authorityLost,revisions:revisionStore,manage,tick,importState,activate,checkpoint,
     importMemory:async sql=>importD1(await database(),sql),exportMemory:async()=>exportD1(await database()),
     async close(){clearInterval(timer);await maintenanceWork;await worldWork;await runtime.dispose();await archive.close();await publicOutbound?.close();await revisionStore.close();await component?.close();await unlock();}};
 }catch(error){clearInterval(timer);await runtime?.dispose();await archive?.close();await publicOutbound?.close();await revisionStore?.close();await component?.close();await unlock();throw error;}
}

export async function loadRelease(root){
 return {hostSource:await readFile(join(root,"release","host.mjs"),"utf8"),
   initialAgent:await readFile(join(root,"release","initial-agent.mjs"),"utf8")};
}

export async function buildRelease(){
  const hostSource=await readFile(new URL('./uam/host.mjs',import.meta.url),'utf8'),initialAgent=await readFile(new URL('./uam/agent.mjs',import.meta.url),'utf8')
  if(digest(hostSource)!=='09e630a7392f1d9f315837546d17c65407ca7b71e0c1f996660c46164e700103'||digest(initialAgent)!=='2d4e2c56a15dc1c0589f623127a841c7e989d79fed364ad3f72a0b0af38f368e')throw Error('candidate_digest')
  return {hostSource,initialAgent}
 }
 async function buildBaseRelease(){
 return {hostSource:await buildRuntimeSource(fileURLToPath(new URL("../src/free_host.mjs",import.meta.url))),
   initialAgent:await buildRuntimeSource(fileURLToPath(new URL("../src/agent.mjs",import.meta.url)))};
}
