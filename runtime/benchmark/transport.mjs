// Optional live driver for independently verified, dedicated free-tier lab
// accounts. Never loads production secrets, uses gateway credits, changes a
// plan or performs a tool action. Calling this driver is explicit in the CLI.
// For shared production admission use an externally guarded broker transport.

const read=(headers,name)=>headers.get(name);
function delayFrom(value,now){
 if(!value)return null;
 if(/^\d+(?:\.\d+)?$/.test(value))return now+Math.ceil(Number(value)*1000);
 const match=[...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];
 if(match.length&&match.map(m=>m[0]).join("")===value){
   const units={ms:1,s:1000,m:60000,h:3600000};
   return now+Math.ceil(match.reduce((sum,[,n,unit])=>sum+Number(n)*units[unit],0));
 }
 const time=Date.parse(value);
 return Number.isFinite(time)&&time>now?time:null;
}

export function verifyAdmission(row,admission){
 if(!admission||!Array.isArray(admission.models)||!admission.models.includes(row.model)||
   admission.syntheticOnly!==true||admission.paidFallback!==false||typeof admission.evidence!=="string"||!admission.evidence.trim())
   throw Error("Current free account admission required");
 if(admission.plan!==(row.provider==="cloudflare"?"workers-free":"free"))throw Error("Only the verified free service is admitted");
 if(admission.preview!==true&&row.preview)throw Error("Preview model account admission required");
 if(row.provider==="groq"&&admission.zdr!==true)throw Error("Groq ZDR admission required");
 if(row.provider==="gemini"&&admission.billingEnabled!==false)throw Error("Gemini billing must be disabled");
 if(admission.isolated!==true&&admission.sharedGuarded!==true)throw Error("Shared resources need the approved common quota guard");
 return true;
}

export function dedicatedTransport(row,admission,env=process.env,fetcher=fetch){
 verifyAdmission(row,admission);
 if(admission.isolated!==true)throw Error("Direct lab inference requires separate free accounts");
 let endpoint,headers;
 if(row.provider==="groq"&&["openai/gpt-oss-120b","openai/gpt-oss-20b","qwen/qwen3.8-27b"].includes(row.model)){
   endpoint="https://api.groq.com/openai/v1/chat/completions";
   if(!env.MISSLEA_BENCH_GROQ_KEY)throw Error("Missing separate lab Groq key");
   headers={authorization:"Bearer "+env.MISSLEA_BENCH_GROQ_KEY};
 }else if(row.provider==="cloudflare"&&row.model==="@cf/google/gemma-4-26b-a4b-it"){
   if(!/^[a-f0-9]{32}$/i.test(env.MISSLEA_BENCH_CF_ACCOUNT??"")||!env.MISSLEA_BENCH_CF_TOKEN)throw Error("Missing separate lab Workers AI grant");
   endpoint=`https://api.cloudflare.com/client/v4/accounts/${env.MISSLEA_BENCH_CF_ACCOUNT}/ai/run/${row.model}`;
   headers={authorization:"Bearer "+env.MISSLEA_BENCH_CF_TOKEN};
 }else if(row.provider==="gemini"&&row.model==="gemini-3.5-flash-lite"){
   if(!env.MISSLEA_BENCH_GEMINI_KEY)throw Error("Missing separate lab Gemini key");
   endpoint=`https://generativelanguage.googleapis.com/v1beta/models/${row.model}:generateContent`;
   headers={"x-goog-api-key":env.MISSLEA_BENCH_GEMINI_KEY};
 }else throw Error("Provider or model outside lab catalogue");
 return async ({provider,model,reasoning,body,signal})=>{
   if(provider!==row.provider||model!==row.model||reasoning!==row.reasoning)throw Error("Experiment route changed");
   const request=row.provider==="groq"?{...body,model,service_tier:"on_demand"}:body;
   const response=await fetcher(endpoint,{method:"POST",headers:{...headers,"content-type":"application/json"},
     redirect:"manual",body:JSON.stringify(request),signal});
   const now=Date.now();
   const hints={};
   for(const name of ["retry-after","x-ratelimit-remaining-requests","x-ratelimit-reset-requests","x-ratelimit-remaining-tokens","x-ratelimit-reset-tokens"]){
     const header=read(response.headers,name);
     if(header!=null)hints[name]=header;
   }
   if(response.status===429){
     const retryAt=delayFrom(hints["retry-after"],now)??Math.max(now+60000,
       hints["x-ratelimit-remaining-requests"]==="0"?delayFrom(hints["x-ratelimit-reset-requests"],now)??0:0,
       delayFrom(hints["x-ratelimit-reset-tokens"],now)??0);
     await response.body?.cancel();return {status:429,retryAt,resource:"provider_quota",hints};
   }
   if(!response.ok){await response.body?.cancel();return {status:response.status,resource:"provider_error",hints};}
   const payload=await response.json();
   if(row.provider==="cloudflare"&&payload.success===false)return {status:503,resource:"provider_error",hints};
   return {status:response.status,data:row.provider==="cloudflare"?payload.result:payload,hints};
 };
}
