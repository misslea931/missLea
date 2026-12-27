import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {astraModes} from "../src/astra-route.mjs";
import {protectWindows,verifyPrivateAcl} from "./profile.mjs";
import {readDecision} from "./responses.mjs";
import {apiModels,apiInfo} from "./openai-models.mjs";

const notice="\n\nMiss Lea, the API catalog has expanded beyond Luna. Use model with provider subscription and model list to see the available openai-api/ IDs, efforts, capacities and prices. "+
  "For a consultation give a model, effort and question. For one primary decision use op select with model, effort and again: true. "+
  "The openai-api/ prefix means API credits, including for Astra. "+
  "The catalog includes standard USD rates and official pages for current details. The default remains gpt-6.3-astra low through SIWC.";

export async function loadApiKey(root){
  const path=join(root,"openai.dpapi");
  let bytes;
  try{bytes=await readFile(path);}
  catch(error){if(error.code==="ENOENT")return;throw error;}
  await verifyPrivateAcl(root,true);
  await verifyPrivateAcl(path);
  const key=(await protectWindows("unprotect",bytes,"LocalMachine")).toString().trim();
  if(!/^sk-[A-Za-z0-9_-]+$/.test(key))throw Error("openai_key_invalid");
  return key;
}

export function withOpenAI(component,key,fetcher=fetch){
  const original=component.binding;
  async function decide(job,consultation,signal){
    const choice=apiModels.get(job.model);
    if(!choice?.efforts.includes(job.effort))
      return {status:422,resource:"subscription_model_effort_unavailable"};
    if(typeof job.system!=="string"||!job.system||typeof job.context!=="string")
      return {status:400,resource:"invalid_local_decision"};
    try{
      const model=job.model.slice("openai-api/".length);
      const reasoning=model.startsWith("gpt-4")?undefined:{effort:job.effort};
      // Only primary decisions require a JSON object. Keep consultations free-form.
      const instructions=consultation?job.system:job.system+
        "\n\nReturn exactly one JSON object for the decision, without Markdown fences or surrounding prose.";
      const response=await fetcher("https://api.openai.com/v1/responses",{
        method:"POST",redirect:"error",signal,
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
        body:JSON.stringify({model,reasoning,instructions,
          ...(!consultation?{text:{format:{type:"json_object"}}}:{}),
          input:[{role:"user",content:consultation?job.context:"Return JSON.\n"+job.context}],store:false,stream:true})
      });
      if(!response.ok){
        await response.body?.cancel();
        return {status:response.status,resource:"openai_api_http_"+response.status};
      }
      const result=await readDecision(response,{model,snapshots:choice.snapshots,effort:job.effort,consultation});
      return {...result,model:choice.model};
    }catch(error){
      if(error.name==="Error"&&[413,422].includes(error.status))
        return {status:error.status,resource:error.code};
      return {status:503,resource:"openai_api_unavailable"};
    }
  }
  return {...component,async binding(request){
    if(request.method!=="POST")return original(request);
    const job=await request.clone().json().catch(()=>null);
    if(!astraModes.includes(job?.mode))return original(request);
    if(request.url==="http://misslea-astra.internal/catalog"){
      const response=await original(request);
      const catalog=await response.json();
      return Response.json({...catalog,models:[...(catalog.models??[]),...apiModels.values()],
        openaiApi:apiInfo,siwcAvailable:catalog.available===true});
    }
    if(request.url!=="http://misslea-astra.internal/decision")return original(request);
    const jobs=job.parallel??[job];
    const api=item=>typeof item?.model==="string"&&item.model.startsWith("openai-api/");
    if(!Array.isArray(jobs)||!jobs.some(api)){
      if(job.parallel||job.consultation||typeof job.system!=="string"||!job.system)return original(request);
      return original(new Request(request.url,{method:"POST",signal:request.signal,
        body:JSON.stringify({...job,system:job.system+notice})}));
    }
    if(!job.parallel){
      const result=await decide(job,job.consultation===true,request.signal);
      return Response.json(result,{status:result.status??200});
    }
    const siwc=jobs.filter(item=>!api(item));
    const other=siwc.length?original(new Request(request.url,{method:"POST",signal:request.signal,
      body:JSON.stringify({mode:job.mode,parallel:siwc})})).then(r=>r.json()):null;
    const results=await Promise.all(jobs.map(item=>api(item)?decide(item,true,request.signal):null));
    const group=await other;
    let index=0;
    return Response.json({results:results.map(item=>item??group.results?.[index++]??{
      status:group.status??503,resource:group.resource??"astra_unavailable",retryAt:group.retryAt})});
  }};
}
