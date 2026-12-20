import {isDirectTelegramMessage} from "./wake-policy.mjs";

export const astraModel = "gpt-6.3-astra";
export const astraModes = ["foreground", "wake", "dreaming"];
// Direct Responses supports fixed reasoning efforts; Codex delegation and
// persistent work require a distinct execution protocol.
export const subscriptionEfforts = ["low", "medium", "high", "xhigh", "max"];
export const subscriptionProvider = "subscription";
export const hasLocalSubscription = env => env.LOCAL_ASTRA_CONTEXT==="owner-local" && !!env.LOCAL_ASTRA;
export const astraOwnerInput = item => item.role==="owner" && isDirectTelegramMessage(item);

export function localAstraWake(trigger,messages,prior){
 if(messages.some(item=>!astraOwnerInput(item)))return null;
 if(prior)return prior.astraMode??null;
 if(messages.length)return ["telegram_reactive","scheduled","agent_schedule","backlog"].includes(trigger)?"foreground":null;
 return ["scheduled","agent_schedule"].includes(trigger)?"wake":null;
}

export async function localSubscriptionCall(env,mode,request,signal){
 if(!hasLocalSubscription(env)||!astraModes.includes(mode))return {status:403,resource:"subscription_not_admitted"};
 try{
   const response=await env.LOCAL_ASTRA.fetch("http://misslea-astra.internal/"+(request.model==="list"?"catalog":"decision"),{
     method:"POST",body:JSON.stringify({mode,...request}),signal
   });
   const result=await response.json();
   if(!response.ok)return {status:response.status,resource:result.resource,retryAt:result.retryAt};
   if(request.model==="list")return Array.isArray(result.models)?{data:result}:{status:502,resource:"subscription_invalid_catalog"};
   return typeof result.raw==="string"&&result.model===request.model&&result.effort===request.effort?
     {raw:result.raw,model:result.model,effort:result.effort,effortConfirmed:result.effortConfirmed===true,usage:result.usage}:
     {status:502,resource:"subscription_invalid_reply"};
 }catch{
   return {status:503,resource:"subscription_unavailable"};
 }
}
