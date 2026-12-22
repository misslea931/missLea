import {astraModel,fixedEffort} from "./astra-route.mjs";
import {requestBody} from "./context-builder.mjs";
import {protectRequest} from "./inference-policy.mjs";

export const subscriptionOnly=env=>env.LOCAL_SUBSCRIPTION_ONLY==="yes";
export const defaultSubscription={provider:"subscription",model:astraModel,effort:"low"};
export const defaultGemma="@cf/google/gemma-4-26b-a4b-it";
const defaults=[{provider:"cloudflare"},{provider:"gemini"}];
export const supportedGroqModels=["openai/gpt-oss-120b","openai/gpt-oss-20b","qwen/qwen3.8-27b"];

export function groqModels(env){
 return env.GROQ&&env.GROQ_PRIVATE_VERIFIED==="yes"&&Array.isArray(env.GROQ_MODELS)?
   [...new Set(env.GROQ_MODELS.filter(model=>supportedGroqModels.includes(model)))]:[];
}

export function privateInferenceRoutes(env){
 if(subscriptionOnly(env))return ["subscription"];
 return ["cloudflare",...(env.GEMINI_PRIVATE_FREE_VERIFIED==="yes"?["gemini"]:[]),...(groqModels(env).length?["groq"]:[])];
}

export async function readModelRoutes(read,report=()=>{},groq=[],only=false,observe=()=>{}){
 let list,failed=false;
 try{
   const cfg=await read({action:"config",op:"get",id:"models"});
   if(cfg.error)throw Error();
   list=cfg.value;
 }catch(error){failed=true;await report(error);}
 if(only){
   const eligible=Array.isArray(list)?list.filter(r=>r?.provider==="subscription"&&!r.profile&&!r.origin&&!r.handle&&typeof r.model==="string"&&fixedEffort(r.effort)):[];
   observe(failed?"read_failed":list==null?"default":!eligible.length?"invalid_configuration":
     eligible.length===list.length?"configured":"partially_valid");
   return eligible.length?eligible:[defaultSubscription];
 }
 const routes=Array.isArray(list)?list.filter(candidate=>candidate&&typeof candidate==="object"&&!Array.isArray(candidate)&&
   (candidate.origin||candidate.handle||candidate.profile||["cloudflare","gemini"].includes(candidate.provider)||
     candidate.provider==="groq"&&groq.includes(candidate.model??groq[0]))):defaults;
 const configuredGroq=routes.some(route=>route.provider==="groq"&&!route.origin&&!route.profile&&!route.handle);
 // Subscription consultations are optional tools. A subscription-only route
 // configuration cannot remove the independent free decision path.
 const independent=Array.isArray(list)&&list.some(route=>route?.provider==="subscription")?
   [...routes,...defaults.filter(free=>!routes.some(route=>route.provider===free.provider))]:routes;
 return configuredGroq?independent:[...independent,...groq.map(model=>({provider:"groq",model}))];
}

export function dreamRoutes(env,configured=[]){
 if(subscriptionOnly(env))return [{id:"subscription",privateEvidence:true,...(configured.find(r=>r.provider==="subscription"&&r.dreaming===true)??defaultSubscription)}];
 // The editable foreground order can rank existing built-ins. It grants no
 // additional data-use rights and cannot replace the fixed Dreaming models.
 const admitted=privateInferenceRoutes(env);
 const groq=groqModels(env)[0];
 const catalog={cloudflare:{id:"cloudflare",model:defaultGemma,privateEvidence:admitted.includes("cloudflare"),available:!!env.AI},
   gemini:{id:"gemini",model:env.GEMINI_FREE_MODEL,privateEvidence:admitted.includes("gemini"),available:!!env.GEMINI_FREE_MODEL&&!!env.GEMINI_FREE_KEY},
   ...(groq?{groq:{id:"groq",model:groq,privateEvidence:true,available:true}}:{})};
 const builtins=configured.filter(route=>!route.profile&&!route.origin&&!route.handle&&
   catalog[route.provider]&&(!route.model||route.model===catalog[route.provider].model));
 return [...new Set([...builtins,...defaults,...(groq?[{provider:"groq"}]:[])].map(route=>route.provider))]
   .filter(id=>catalog[id].available)
   .map(id=>({id,model:catalog[id].model,privateEvidence:catalog[id].privateEvidence}));
}

export async function infer(env,route,system,context,model,input,note=()=>{},signal){
 if(subscriptionOnly(env))return {status:403,resource:"subscription_only"};
 try{
   if(route==="groq"){
     const models=groqModels(env),name=model??models[0];
     if(!models.includes(name))return {status:403,resource:"groq_admission"};
     const body=protectRequest(input??requestBody(route,system,context,name),env);
     // Keep Groq trace metadata separate from private prompt/response bodies.
     note("request",{route,name,reasoningEffort:body.reasoning_effort??(name.startsWith("openai/gpt-oss-")?"low":"none"),
       completionCap:body.max_completion_tokens??1000,providerBytes:new TextEncoder().encode(JSON.stringify(body)).length},true);
     const result=await env.GROQ.complete(name,body);
     note("response",{route,name,status:result.status,usage:result.usage,usageDetail:result.data?.usage,
       hints:result.hints,resource:result.resource,receipt:result.receipt,budget:result.budget,constraints:result.constraints,
       errorCode:result.errorCode,retryAt:result.retryAt,finish:result.data?.choices?.[0]?.finish_reason},true);
     return result;
   }
   if(route==="cloudflare"){
     const name=model||defaultGemma;
     const body=protectRequest(input??requestBody(route,system,context,model),env);
     note("request",{route,name,body},true);
     const v=await env.AI.run(name,body);
     note("response",{route,raw:v?.response??v?.choices?.[0]?.message?.content,usage:v?.usage,
       toolCalls:v?.tool_calls??v?.choices?.[0]?.message?.tool_calls,
       finish:v?.choices?.[0]?.finish_reason},true);
     return {usage:v?.usage?.total_tokens,usageDetail:v?.usage,raw:v?.response??v?.choices?.[0]?.message?.content,...(input?{data:v}:{})};
   }
   if(route==="gemini"){
     const url="https://generativelanguage.googleapis.com/v1beta/models";
     const key={"x-goog-api-key":env.GEMINI_FREE_KEY};
     if(model==="list"){
       note("request",{route,name:model,input},true);
       const r=await fetch(url+(input?.pageToken?"?pageToken="+encodeURIComponent(input.pageToken):""),{headers:key,redirect:"manual"});
       return {status:r.status,data:r.ok?await r.json():null};
     }
     const body=protectRequest(input??requestBody(route,system,context,model),env);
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
   const known=route==="cloudflare"&&e?.name==="AiError"?Number(e.code??String(e.message??"").match(/\b(3\d{3}|5035)\b/)?.[1]):NaN;
   let result={status:[400,401,403,415,422,429].includes(e?.status)?e.status:503};
   if(known===3036)result={status:429,resource:"provider_daily_neurons",retryAt:(Math.floor(Date.now()/86400000)+1)*86400000};
   if(known===3040)result={status:429,resource:"provider_capacity",retryAt:Date.now()+60_000};
   if(known===3007||known===3008)result={status:408,resource:"provider_timeout"};
   if(known===5035)result={status:403,resource:"paid_plan_required"};
   if([3036,3040,3007,3008,5035].includes(known))result.errorCode=String(known);
   note("provider_error",{route,type:e?.name,status:result.status,errorCode:result.errorCode,resource:result.resource,retryAt:result.retryAt},true);
   return result;
 }
 return {status:400};
}
