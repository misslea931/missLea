import {WorkerEntrypoint} from "cloudflare:workers";

// The only methods available on this binding correspond to named private
// services on the existing Cloudflare estate. Neither the remote credential
// nor a general HTTP proxy is present in any Worker environment.
export default class LocalServices extends WorkerEntrypoint {
 async call(operation,args){
   const response=await this.env.SERVICE.fetch("https://local-runtime.internal/rpc",{
     method:"POST",body:JSON.stringify({operation,args})});
   const result=await response.json();
   if(result.ok)return result.value;
   const detail=result.error??{};
   const error=new Error("local_service_unavailable"+(detail.code?" "+detail.code:""));
   error.name=detail.name??"Error";
   error.code=detail.code;
   error.status=detail.status??503;
   throw error;
 }
 run(name,input){return this.call("ai",[name,input]);}
 complete(name,input){return this.call("groq",[name,input]);}
 assist(id,op,url,github){return this.call("ownerAssist",[id,op,url,github]);}
 release(id){return this.call("ownerRelease",[id]);}
}
