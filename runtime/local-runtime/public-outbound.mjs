import {lookup} from "node:dns";
import {isIP} from "node:net";
import {createRequire} from "node:module";

const require=createRequire(import.meta.url);
const {Agent,fetch}=require("undici");

export function publicAddress(address){
 const family=isIP(address);
 if(family===4){
   const [a,b,c]=address.split(".").map(Number);
   return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||a===169&&b===254||
     a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||
     a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
 }
 if(family===6){
   // Global unicast only. This excludes loopback, local/link-local, mapped
   // IPv4, NAT64 and multicast. Exclude transition/documentation ranges too.
   const [first,second="0"]=address.split(":");
   const a=parseInt(first,16),b=parseInt(second||"0",16);
   return a>=0x2000&&a<0x4000&&a!==0x2002&&!(a===0x2001&&(b<0x200||b===0xdb8))&&a!==0x3fff;
 }
 return false;
}

function verifiedLookup(hostname,options,callback){
 lookup(hostname,{...options,all:true,order:"verbatim"},(error,addresses)=>{
   if(error)return callback(error);
   if(!addresses.length||addresses.some(item=>!publicAddress(item.address)))return callback(Error("private_network_denied"));
   if(options.all)return callback(null,addresses);
   callback(null,addresses[0].address,addresses[0].family);
 });
}

export function createPublicOutbound(){
 const dispatcher=new Agent({connect:{lookup:verifiedLookup}});
 return {handler:async request=>{
   try{
     const url=new URL(request.url),hostname=url.hostname.replace(/^\[|\]$/g,"");
     if(url.protocol!=="https:"||url.username||url.password||isIP(hostname)&&!publicAddress(hostname))
       return new Response(null,{status:403});
     const body=request.body;
     const headers=new Headers(request.headers);
     // Never let an untrusted request overwrite TLS's verified destination.
     for(const name of ["host","connection","transfer-encoding","content-length","proxy-authorization"])headers.delete(name);
     const response=await fetch(url,{method:request.method,headers,redirect:"manual",dispatcher,
       ...(body?{body,duplex:"half"}:{}),signal:request.signal});
     // Node fetch delivers decoded content. Forward its original semantics
     // without leaving compression/length headers attached to the decoded body.
     const received=new Headers(response.headers);
     if(received.has("content-encoding")){received.delete("content-encoding");received.delete("content-length");}
     return new Response(response.body,{status:response.status,statusText:response.statusText,headers:received});
   }catch(error){return new Response(null,{status:error?.cause?.message==="private_network_denied"?403:502});}
 },close:()=>dispatcher.destroy()};
}
