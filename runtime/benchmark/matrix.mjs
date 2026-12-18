import {decisionRequest} from "../src/decision-protocol.mjs";

const groqFree={rpm:10,rpd:100,tpm:8000,tpd:200000};
const groqLevels=["low","medium","high"];

// Documented capabilities, not measurements of the current account. The
// transport must obtain current free-plan admission before a live experiment.
export const models=Object.freeze([
 {provider:"groq",model:"openai/gpt-oss-120b",levels:groqLevels,production:"low",context:131072,output:65536,free:groqFree},
 {provider:"groq",model:"openai/gpt-oss-20b",levels:groqLevels,production:"low",context:131072,output:65536,free:groqFree},
 {provider:"cloudflare",model:"@cf/google/gemma-4-26b-a4b-it",levels:["off","on"],production:"off",context:256000,free:{neuronsPerDay:10000}},
 {provider:"gemini",model:"gemini-3.5-flash-lite",levels:["minimal","low","medium","high"],production:"minimal",context:1048576,output:65536,syntheticOnly:true},
 {provider:"groq",model:"qwen/qwen3.8-27b",levels:["none","default","low","medium","high"],context:131072,output:16384,free:groqFree,preview:true}
]);

// A common main cap leaves room for more reasoning than the former 1000/1500
// production cap. A second, predeclared capacity arm is independent of scores.
// Same caps and same prompts are used at every effort level in each arm.
export const arms=Object.freeze({
 comparison:{completionTokens:4096,mode:"json"},
 capacity:{completionTokens:6144,mode:"json"},
 contract:{completionTokens:4096,mode:"structured"}
});

export function matrix({preview=false}={}){
 return models.filter(m=>!m.preview||preview).flatMap(model=>model.levels.map(reasoning=>({
   ...model,reasoning,id:`${model.provider}/${model.model}/${reasoning}`
 })));
}

export function rowFor(id,includePreview=false){
 const row=matrix({preview:includePreview}).find(row=>row.id===id);
 if(!row)throw Error("Unknown experiment route or reasoning level");
 return row;
}

export function makeBody(row,arm,system,context){
 return applySettings(row,arm,decisionRequest(row.provider,arm.mode,system,context,row.model,"compact"));
}

export function applySettings(row,arm,body){
 if(!row.levels.includes(row.reasoning))throw Error("Unsupported reasoning level");
 if(!Number.isSafeInteger(arm.completionTokens)||arm.completionTokens<=0||
    row.output!=null&&arm.completionTokens>row.output||
    row.provider==="groq"&&arm.completionTokens>row.free.tpm)throw Error("Unsupported generation cap");
 if(row.provider==="groq"){
   body.max_completion_tokens=arm.completionTokens;
   body.reasoning_effort=row.reasoning;
   body.temperature=0;
   // Hidden reasoning is still counted by provider usage. GPT-OSS supports
   // include_reasoning, Qwen supports reasoning_format. Never request chains.
   if(row.preview)body.reasoning_format="hidden";
   else body.include_reasoning=false;
 }else if(row.provider==="cloudflare"){
   body.chat_template_kwargs={enable_thinking:row.reasoning==="on"};
   body.max_completion_tokens=arm.completionTokens;
   body.temperature=0;
 }else{
   body.generationConfig.thinkingConfig={thinkingLevel:row.reasoning.toUpperCase()};
   body.generationConfig.maxOutputTokens=arm.completionTokens;
   body.generationConfig.temperature=0;
 }
 return body;
}

export function bodyBudget(row,arm,body){
 const bytes=new TextEncoder().encode(JSON.stringify(body)).length;
 if(row.provider==="groq"){
   // Planning warning only. UTF-8 bytes cannot determine a model tokenizer's
   // exact cost and added server framing is not known to the laboratory.
   const estimatedPrompt=Math.ceil(bytes/2)+384;
   return {bytes,completionCap:arm.completionTokens,estimatedPrompt,
     estimatedCombined:estimatedPrompt+arm.completionTokens,
     minuteTokenCeiling:row.free.tpm,estimateMayExceedMinute:estimatedPrompt+arm.completionTokens>row.free.tpm};
 }
 return {bytes,completionCap:arm.completionTokens};
}
