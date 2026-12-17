import {requestBody} from "./context-builder.mjs";

export const defaultGemma="@cf/google/gemma-4-26b-a4b-it";
const defaults=[{provider:"cloudflare"},{provider:"gemini"}];

export function privateInferenceRoutes(env){
 return env.GEMINI_PRIVATE_FREE_VERIFIED==="yes"?["cloudflare","gemini"]:["cloudflare"];
}

export async function readModelRoutes(read,report=()=>{}){
 let list;
 try{
   const cfg=await read({action:"config",op:"get",id:"models"});
   if(cfg.error)throw Error();
   list=cfg.value;
 }catch(error){await report(error);}
 return Array.isArray(list)?list.filter(candidate=>candidate&&typeof candidate==="object"&&!Array.isArray(candidate)&&
   (candidate.origin||candidate.handle||candidate.profile||["cloudflare","gemini"].includes(candidate.provider))):defaults;
}

export function dreamRoutes(env,configured=[]){
 // The editable foreground order can rank existing built-ins. It grants no
 // additional data-use rights and cannot replace the fixed Dreaming models.
 const admitted=privateInferenceRoutes(env);
 const catalog={cloudflare:{id:"cloudflare",model:defaultGemma,privateEvidence:admitted.includes("cloudflare")},
   gemini:{id:"gemini",model:env.GEMINI_FREE_MODEL,privateEvidence:admitted.includes("gemini")}};
 const builtins=configured.filter(route=>!route.profile&&!route.origin&&!route.handle&&
   catalog[route.provider]&&(!route.model||route.model===catalog[route.provider].model));
 return [...new Set([...builtins,...defaults].map(route=>route.provider))]
   .filter(id=>id==="cloudflare"?!!env.AI:!!env.GEMINI_FREE_MODEL&&!!env.GEMINI_FREE_KEY)
   .map(id=>catalog[id]);
}

export async function infer(env,route,system,context,model,input,note=()=>{},signal){
 try{
   if(route==="cloudflare"){
     const name=model||defaultGemma;
     const body=input??requestBody(route,system,context,model);
     note("request",{route,name,body},true);
     const v=await env.AI.run(name,body);
     note("response",{route,raw:v?.response??v?.choices?.[0]?.message?.content,usage:v?.usage,
       toolCalls:v?.tool_calls??v?.choices?.[0]?.message?.tool_calls,
       finish:v?.choices?.[0]?.finish_reason},true);
     return {usage:v?.usage?.total_tokens,raw:v?.response??v?.choices?.[0]?.message?.content,...(input?{data:v}:{})};
   }
   if(route==="gemini"){
     const url="https://generativelanguage.googleapis.com/v1beta/models";
     const key={"x-goog-api-key":env.GEMINI_FREE_KEY};
     if(model==="list"){
       note("request",{route,name:model,input},true);
       const r=await fetch(url+(input?.pageToken?"?pageToken="+encodeURIComponent(input.pageToken):""),{headers:key,redirect:"manual"});
       return {status:r.status,data:r.ok?await r.json():null};
     }
     const body=input??requestBody(route,system,context,model);
     note("request",{route,name:model||env.GEMINI_FREE_MODEL,body},true);
     const r=await fetch(url+"/"+encodeURIComponent(model||env.GEMINI_FREE_MODEL)+":generateContent",{
       method:"POST",headers:{"content-type":"application/json","x-goog-api-key":env.GEMINI_FREE_KEY},
       body:JSON.stringify(body),redirect:"manual",signal});
     if(!r.ok){note("response",{route,status:r.status},true);return {status:r.status};}
     const v=await r.json();
     note("response",{route,parts:v?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought),usage:v?.usageMetadata,finish:v?.candidates?.[0]?.finishReason},true);
     return {usage:v?.usageMetadata?.totalTokenCount,...(input?{data:v}:{}),raw:v?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join("")};
   }
 }catch(e){
   note("provider_error",{route,type:e?.name,status:e?.status},true);
   return {status:[400,401,403,415,422,429].includes(e?.status)?e.status:503};
 }
 return {status:400};
}
