import {createHash,timingSafeEqual} from "node:crypto";
import {createServer,createConnection} from "node:net";
import {join,resolve} from "node:path";
import {sealPortable} from "./portable-crypto.mjs";
import {writeAtomic} from "./revisions.mjs";

const limit=512*1024*1024;
function address(root){
 const id=createHash("sha256").update(resolve(root).toLowerCase()).digest("hex").slice(0,24);
 return process.platform==="win32"?"\\\\.\\pipe\\misslea-local-control-"+id:join(root,"control.sock");
}
function same(a,b){
 if(typeof a!=="string"||typeof b!=="string")return false;
 const left=Buffer.from(a),right=Buffer.from(b);
 return left.length===right.length&&timingSafeEqual(left,right);
}

// Newline-delimited JSON is safe for the JSON-escaped snapshot and encrypted
// receipt. The pipe is never a Worker binding or public network endpoint.
function receive(socket,callback){
 let buffers=[],bytes=0;
 socket.on("error",()=>{});
 socket.on("data",data=>{
   bytes+=data.length;
   if(bytes>limit){socket.destroy();return;}
   const end=data.indexOf(10);
   if(end<0){buffers.push(data);return;}
   buffers.push(data.subarray(0,end));
   socket.removeAllListeners("data");
   const request=Buffer.concat(buffers).toString("utf8");buffers=[];
   callback(request);
 });
}

export async function controlServer(root,token,runner){
 let operation;
 const server=createServer(socket=>receive(socket,async request=>{
   const respond=value=>socket.end(JSON.stringify(value)+"\n");
   let command;
   try{command=JSON.parse(request);}catch{respond({ok:false,error:"control_request"});return;}
   if(!same(command.token,token)){respond({ok:false,error:"control_authorization"});return;}
   if(operation){respond({ok:false,error:"control_busy"});return;}
   operation=(async()=>{
     switch(command.op){
     case "archive-probe":return runner.probe();
     case "status":{
       const [migration,core,memory]=await Promise.all([runner.manage("/migration/status"),runner.manage("/core-status").catch(()=>null),
         runner.manage("/memory-status").catch(()=>null)]);
       const actor=core?.actor;
       return {migration,authority:runner.authority,loadedRevision:runner.loadedRevision,selectedRevision:runner.revisions.active,
         inventory:runner.inventory,
         world:await runner.manage("/world-status").catch(()=>null),
         subscriptionBound:runner.subscriptionBound===true,
         ...(actor?{core:Object.fromEntries(["sourceSha","status","mode","nextAt","physicalAlarm","expectedPhysicalAlarm","wakes",
           "replies","memoryWrites","sequence","lastOutcome","lifecycle","queuedEvents","hasInFlight","execution","privateInferenceRoutes"].map(key=>[key,actor[key]]))}:{}),
         memory:memory?.memory??null,dream:memory?.dream?{next:memory.dream.next,checkpoint:memory.dream.checkpoint}:null};
     }
     case "import":return runner.importState(command.payload);
     case "activate":return runner.activate();
     case "checkpoint":case "handoff":{
       if(typeof command.output!=="string")throw Error("checkpoint_output_required");
       const save=async payload=>{
         const bytes=sealPortable(payload,command.recipient);
         await writeAtomic(resolve(command.output),bytes);
         return {sealed:true,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),
           authorityId:payload.authorityId,generation:payload.generation,previousGeneration:payload.previousGeneration,
           handedOff:!!payload.sourceReceipt};
       };
       return save(await runner.checkpoint({handoff:command.op==="handoff",beforeCommit:save}));
     }
     case "rollback-agent":{
       if(!runner.revisions.previous)throw Error("agent_revision_missing");
       return {revision:await runner.revisions.restore(runner.revisions.previous)};
     }
     default:throw Error("control_operation");
     }
   })();
   try{respond({ok:true,value:await operation});}
   catch(error){respond({ok:false,error:/^[a-z0-9_]+$/.test(error?.message)?error.message:"control_failure"});}
   finally{operation=undefined;}
 }));
 await new Promise((ok,fail)=>{server.once("error",fail);server.listen(address(root),ok);});
 return async()=>{await operation?.catch(()=>{});await new Promise(resolve=>server.close(resolve));};
}

export function controlRequest(root,token,command){
 return new Promise((resolve,reject)=>{
   const socket=createConnection(address(root));
   socket.once("error",()=>reject(Error("local_runtime_unavailable")));
   socket.once("connect",()=>socket.write(JSON.stringify({...command,token})+"\n"));
   receive(socket,body=>{
     socket.end();
     try{const response=JSON.parse(body);if(!response.ok)throw Error(response.error??"control_failure");resolve(response.value);}
     catch(error){reject(error);}
   });
   socket.once("close",()=>reject(Error("control_closed")));
 });
}
