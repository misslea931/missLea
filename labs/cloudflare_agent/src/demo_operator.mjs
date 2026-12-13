import {fetchTimed} from "./demo_routes.mjs";

const operations=["inventory","open","rotate","verify","revoke","test","publish","rollback","repository","save","attach","detach","inspect"];
const handle=x=>typeof x==="string"&&/^[a-z][a-z0-9_]{1,23}$/.test(x);
const results=["ready","tested","deployed","rolled_back","attached","detached","opened","rotated","already_open",
 "verified","revoked","closed","repository_verified","syntax","incomplete","scope","session_required","expired",
 "quota","conflict","not_attached","bad_operation","github_401","github_403","github_404","github_422","github_429",
 "unavailable","inspect_cloudflare","inspect_gemini","inspect_telegram","available","saved","authorization_required"];
export const operatorHelp='Optional private operator: {"action":"operator","op":"inventory"}. '+
 'Use open/verify/rotate/revoke for a GitHub read session, repository to check scope. '+
 'attach/detach/inspect take "service" from available integrations. save takes an attached storage service and saves only public rules. '+
 'test or publish take "program":[["message","gemini",128],["always","cloudflare",256]]. '+
 'First matching condition message/scheduled/even/always selects primary and recall budget 64/128/192/256. '+
 'End with always. Publish writes these rules publicly and deploys. Rollback restores prior rules. No operation is required.';
export function requestFor(d){
 if(!d||d.action!=="operator"||!operations.includes(d.op))return null;
 const x={op:d.op};
 if(["attach","detach","inspect","save"].includes(d.op)){
   if(!handle(d.service))return null;
   x.service=d.service;
 }else if(["test","publish"].includes(d.op)){
   if(!validProgram(d.program))return null;
   x.program=d.program;
 }
 return Object.keys(d).length===Object.keys(x).length+1?x:null;
}
function validProgram(p){
 return Array.isArray(p)&&p.length>=1&&p.length<=4&&p.every(r=>Array.isArray(r)&&r.length===3&&
 ["message","scheduled","even","always"].includes(r[0])&&["cloudflare","gemini"].includes(r[1])&&[64,128,192,256].includes(r[2]));
}
async function invoke(env,data){
 const r=await env.OPERATOR.fetch("https://operator.internal/invoke",{method:"POST",
   body:JSON.stringify(data),signal:AbortSignal.timeout(18000)});
 if(!r.ok)throw Error("unavailable");
 return r.json();
}
export async function context(env,message,sequence){
 if(!env.OPERATOR)return null;
 try{
  const c=await invoke(env,{op:"context",message,sequence});
  if(c.result!=="ready"||!validProgram(c.program)||!["cloudflare","gemini"].includes(c.plan?.first)||
      ![64,128,192,256].includes(c.plan.budget))return null;
  return {program:c.program,session:c.session===true,attached:c.attached.filter(x=>handle(x)&&c.available.includes(x)).slice(0,12),
    available:c.available.filter(handle).slice(0,12),plan:{module:c.plan.module===true,first:c.plan.first,budget:c.plan.budget}};
 }catch{return null;}
}
export async function runOperator(env,d,technical=false){
 const data=requestFor(d);
 if(!data)return "bad_operation";
 try{
   const {result}=await invoke(env,{...data,technical});
   if(result==="inspect_cloudflare")return env.AI&&env.MEMORY_DB?"available":"unavailable";
   if(result==="inspect_telegram"){
     const r=await fetchTimed("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/getWebhookInfo",{method:"POST"});
     return r.ok&&(await r.json()).result?.url==="https://misslea-first-demo.misslea931.workers.dev/telegram"?"available":"unavailable";
   }
   if(result==="inspect_gemini"){
     const r=await fetchTimed("https://generativelanguage.googleapis.com/v1beta/models/"+env.GEMINI_FREE_MODEL,
       {headers:{"x-goog-api-key":env.GEMINI_FREE_KEY}});
     return r.ok?"available":r.status===429?"quota":"unavailable";
   }
   return results.includes(result)?result:"unavailable";
 }catch{return "unavailable";}
}
export async function acceptance(env,op){
 const before=await context(env,false,1);
 if(!before)return {result:"unavailable"};
 if(op==="context")return before;
 if(op==="providers"){
   const report={};
   for(const service of before.available.filter(s=>s!=="github")){
     const action=op=>runOperator(env,{action:"operator",op,service},true);
     const added=!before.attached.includes(service);
     if(added&&await action("attach")!=="attached")return {result:"unavailable"};
     try{report[service]=await action("inspect");}
     finally{if(added&&await action("detach")!=="detached")return {result:"unavailable"};}
   }
   return {report};
 }
 const example=[["even","cloudflare",256],["always","cloudflare",256]];
 const args=op==="example"?{op:"publish",program:example}:op==="baseline"?{op:"publish",program:[example[1]]}:
   op==="test"?{op,program:example}:["open","verify","rotate","revoke","repository","rollback"].includes(op)?{op}:null;
 if(!args)return {result:"bad_operation"};
 return {result:await runOperator(env,{action:"operator",...args},true)};
}
