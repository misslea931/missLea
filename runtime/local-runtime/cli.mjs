import {attachArchive} from "./uam/service/archive.mjs";
import {mkdir,readFile,writeFile,access} from "node:fs/promises";
import {resolve,join} from "node:path";
import {buildRelease,defaultRoot,loadRelease,startRuntime,validateSettings} from "./runner.mjs";
import {digest,writeAtomic} from "./revisions.mjs";
import {controlRequest,controlServer} from "./control.mjs";
import {openWindowsProfile,protectWindows,verifyPrivateAcl} from "../local-astra/profile.mjs";

const [command,location,...args]=process.argv.slice(2);
const root=resolve(location??defaultRoot()??".");
const info=value=>process.stdout.write(JSON.stringify(value)+"\n");
const log=value=>process.stderr.write(JSON.stringify(value)+"\n");
async function stdin(){
 const chunks=[];
 for await(const chunk of process.stdin)chunks.push(chunk);
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function seal(settings,machine){
 settings=validateSettings(settings);
 await mkdir(root,{recursive:true});
 if(machine)await verifyPrivateAcl(root,true);
 const path=join(root,machine?"host.machine.dpapi":"host.dpapi");
 const cipher=await protectWindows("protect",Buffer.from(JSON.stringify(settings)),machine?"LocalMachine":"CurrentUser");
 await writeAtomic(path,cipher);
 if(machine)await verifyPrivateAcl(path,false,true);
 return {sealed:true,scope:machine?"LocalMachine":"CurrentUser"};
}
async function loadSettings(){
 const machine=join(root,"host.machine.dpapi"),user=join(root,"host.dpapi");
 try{
   await access(machine);await verifyPrivateAcl(root,true);await verifyPrivateAcl(machine);
   return validateSettings(JSON.parse((await protectWindows("unprotect",await readFile(machine),"LocalMachine")).toString("utf8")));
 }catch(error){if(error.code!=="ENOENT")throw error;}
 return validateSettings(JSON.parse((await protectWindows("unprotect",await readFile(user))).toString("utf8")));
}
async function installRelease(hostSource,initialAgent){
 const directory=join(root,"release");
 await mkdir(directory,{recursive:true});
 await writeFile(join(directory,"host.mjs"),hostSource,{flag:"wx",mode:0o600});
 await writeFile(join(directory,"initial-agent.mjs"),initialAgent,{flag:"wx",mode:0o600});
 return {hostSha256:digest(hostSource),agentSha256:digest(initialAgent)};
}
async function prepareCheckpoint(payload,machine){
 const settings=validateSettings(payload.settings),revisions=payload.revisions;
 if(digest(payload.hostSource)!==settings.hostSha256||digest(payload.initialAgent)!==settings.agentSha256||
    !Array.isArray(revisions?.history)||!revisions.history.every(item=>digest(item.source)===item.id&&Number.isSafeInteger(item.at))||
    !revisions.history.some(item=>item.id===revisions.active)||
    revisions.previous!==null&&!revisions.history.some(item=>item.id===revisions.previous))throw Error("checkpoint_release_digest");
 attachArchive(root,payload.snapshot);
 await installRelease(payload.hostSource,payload.initialAgent);
 const directory=join(root,"release","agent-revisions");
 await mkdir(directory,{recursive:true});
 for(const {id,source} of revisions.history)await writeFile(join(directory,id+".mjs"),source,{flag:"wx",mode:0o600});
 await writeFile(join(directory,"revisions.json"),JSON.stringify({version:1,active:revisions.active,previous:revisions.previous,
   history:revisions.history.map(({id,at})=>({id,at}))}),{flag:"wx",mode:0o600});
 return seal(settings,machine);
}

async function main(){
 if(command==="prepare"){
   const {hostSource,initialAgent}=await buildRelease();
   return info(await installRelease(hostSource,initialAgent));
 }
 if(command==="install-release"){
   if(args.length!==2)throw Error("release_paths_required");
   return info(await installRelease(await readFile(args[0],"utf8"),await readFile(args[1],"utf8")));
 }
 if(command==="seal")return info(await seal(await stdin(),args.includes("--machine")));
 if(command==="restore-release")return info(await prepareCheckpoint(await stdin(),args.includes("--machine")));
 if(command==="profile-machine"){
   const profile=await openWindowsProfile();
   try{await profile.convertToMachine();return info({converted:true,scope:profile.scope});}finally{await profile.close();}
 }
 if(!["run","archive-probe","status","import","activate","checkpoint","handoff","rollback-agent"].includes(command))throw Error("local_runtime_command");
 const settings=await loadSettings();
 if(command==="run"){
   const runner=await startRuntime({root,settings,...await loadRelease(root),log});
   let closeControl;
   try{
     closeControl=await controlServer(root,settings.bindings.DEMO_ADMIN_TOKEN,runner);
     info({runtime:(await runner.runtime.ready).origin,loadedRevision:runner.loadedRevision,placement:"owner-local"});
     const stopped=await Promise.race([runner.authorityLost.then(()=>"authority_lost"),new Promise(resolve=>{
       process.once("SIGINT",resolve);process.once("SIGTERM",resolve);
     })]);
     if(stopped==="authority_lost")process.exitCode=1;
   }finally{await closeControl?.();await runner.close();}
   return;
 }
 const request=op=>controlRequest(root,settings.bindings.DEMO_ADMIN_TOKEN,op);
 if(command==="import")return info(await request({op:"import",payload:await stdin()}));
 if(command==="checkpoint"||command==="handoff"){
   const [recipientFile,output]=args;
   if(!recipientFile||!output)throw Error("checkpoint_recipient_and_output_required");
   const recipient=(await readFile(recipientFile,"utf8")).trim();
   return info(await request({op:command,recipient,output:resolve(output)}));
 }
 return info(await request({op:command}));
}

try{await main();}catch(error){
 log({error:/^[a-z0-9_]+$/.test(error?.message)?error.message:"local_runtime_failure"});process.exitCode=1;
}
