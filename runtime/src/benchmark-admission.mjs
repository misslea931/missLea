import {defaultGemma,groqModels} from "./llm-router.mjs";

const caps=new Set([4096,6144]);
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const only=(value,keys)=>object(value)&&Object.keys(value).every(key=>keys.includes(key));
const format=value=>object(value)&&["json_object","json_schema"].includes(value.type);
const textParts=value=>only(value,["role","parts"])&&Array.isArray(value.parts)&&value.parts.length>0&&
 value.parts.every(part=>only(part,["text"])&&typeof part.text==="string");

// The protected experiment transport accepts only the predeclared synthetic
// model settings and decision envelopes. It executes no provider or agent tools.
export function benchmarkAdmission(request,env){
 const reject=resource=>({status:403,resource});
 if(!request||request.synthetic!==true||request.source!==env.DEMO_SOURCE_SHA||!object(request.body))return reject("benchmark_admission");
 const {provider,model,reasoning,body}=request;
 if(new TextEncoder().encode(JSON.stringify(body)).length>32000)return {status:413,resource:"benchmark_context"};
 if(provider==="gemini"){
   const options=body.generationConfig;
   if(env.FREE_GEMINI_VERIFIED!=="yes"||model!==env.GEMINI_FREE_MODEL||
      !["minimal","low","medium","high"].includes(reasoning)||
      !only(body,["systemInstruction","contents","generationConfig"])||!textParts(body.systemInstruction)||
      !Array.isArray(body.contents)||!body.contents.every(textParts)||!only(options,["responseMimeType","responseJsonSchema","thinkingConfig","maxOutputTokens","temperature"])||
      !only(options.thinkingConfig,["thinkingLevel"])||options.thinkingConfig.thinkingLevel!==reasoning.toUpperCase()||
      !caps.has(options.maxOutputTokens)||options.responseMimeType!=="application/json"||options.temperature!==0)return reject("benchmark_model_settings");
 }else{
   if(!Array.isArray(body.messages)||body.messages.length!==2||
      !body.messages.every((message,index)=>only(message,["role","content"])&&message.role=== (index===0?"system":"user")&&typeof message.content==="string")||
      !format(body.response_format)||body.temperature!==0||!caps.has(body.max_completion_tokens))return reject("benchmark_model_settings");
   if(provider==="groq"){
     if(!groqModels(env).includes(model)||!model.startsWith("openai/gpt-oss-")||!["low","medium","high"].includes(reasoning)||
        !only(body,["model","messages","response_format","max_completion_tokens","temperature","reasoning_effort","include_reasoning"])||
        body.model!==undefined&&body.model!==model||
        body.reasoning_effort!==reasoning||body.include_reasoning!==false)return reject("benchmark_model_settings");
   }else if(provider==="cloudflare"){
     if(env.FREE_CLOUDFLARE_VERIFIED!=="yes"||model!==defaultGemma||!["off","on"].includes(reasoning)||
        !only(body,["messages","response_format","max_completion_tokens","temperature","chat_template_kwargs"])||
        !only(body.chat_template_kwargs,["enable_thinking"])||body.chat_template_kwargs.enable_thinking!==(reasoning==="on"))return reject("benchmark_model_settings");
   }else return reject("benchmark_model_settings");
 }
 return {provider,model,input:body};
}
