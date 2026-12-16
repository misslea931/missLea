import * as z from "zod/mini";
import {decode,fields,readJson} from "./tool-catalog.mjs";
import {requestBody} from "./context-builder.mjs";

const submit="submit_decision";
const description="Submit one decision containing ordered tools. Use an empty actions array for a quiet decision.";
const known={cloudflare:"@cf/google/gemma-4-26b-a4b-it",gemini:"gemini-3.5-flash-lite"};
const wire=z.strictObject({
 actions:z.array(z.strictObject({tool:z.enum(Object.keys(fields)),arguments:z.looseObject({})})),
 again:z.optional(z.boolean()),
 afterMs:z.optional(z.nullable(z.int()))
});
const {$schema,...schema}=z.toJSONSchema(wire,{target:"draft-2020-12"});

export function decisionModes(route,candidate,verified){
 if(candidate.decisionMode==="native")return ["native","structured","json"];
 if(candidate.decisionMode==="structured")return ["structured","json"];
 if(candidate.decisionMode==="json"||!known[route]||candidate.model&&candidate.model!==known[route])return ["json","json"];
 const modes=["native","structured"].filter(mode=>verified?.[mode]!==false);
 return [...modes,"json",...(modes.length?[]:["json"])];
}

export function wireInstruction(mode,reason){
 const output=mode==="native"?"Call submit_decision exactly once.":"Return the decision as a single JSON object.";
 const repair=reason?" The preceding decision attempt was rejected before execution ("+reason+"). Generate an entirely valid replacement decision from the same data.":"";
 return "\n"+output+' Use {"actions":[{"tool":"history","arguments":{"limit":5}}],"again":true} for an ordered decision. For silence submit {"actions":[]}. Keys under arguments are the named tool arguments. Keep all actions in the same decision.'+repair;
}

export function decisionRequest(route,mode,system,context,model){
 const body=requestBody(route,system,context,model);
 if(route==="gemini"){
   if(mode==="native"){
     delete body.generationConfig.responseMimeType;
     body.tools=[{functionDeclarations:[{name:submit,description,parametersJsonSchema:schema}]}];
     body.toolConfig={functionCallingConfig:{mode:"ANY",allowedFunctionNames:[submit]}};
   }else if(mode==="structured")body.generationConfig.responseJsonSchema=schema;
   return body;
 }
 if(mode==="native"){
   delete body.response_format;
   body.tools=[{type:"function",function:{name:submit,description,parameters:schema}}];
   body.tool_choice={type:"function",function:{name:submit}};
   body.parallel_tool_calls=false;
 }else if(mode==="structured"){
   body.response_format={type:"json_schema",json_schema:{name:submit,schema}};
 }
 return body;
}

function nativeArguments(route,result){
 const data=result?.data;
 if(route==="gemini"){
   const candidates=data?.candidates;
   if(!Array.isArray(candidates)||candidates.length!==1)return {reason:"native_response"};
   const parts=candidates[0].content?.parts;
   const calls=Array.isArray(parts)?parts.filter(p=>!p.thought&&p.functionCall).map(p=>p.functionCall):[];
   return calls.length===1&&calls[0].name===submit?readJson(calls[0].args):{reason:"native_call"};
 }
 const choices=data?.choices;
 if(choices&&(!Array.isArray(choices)||choices.length!==1))return {reason:"native_response"};
 const candidates=data?.tool_calls??choices?.[0]?.message?.tool_calls??data?.response?.tool_calls;
 const call=Array.isArray(candidates)&&candidates.length===1?(candidates[0]?.function??candidates[0]):null;
 return call?.name===submit?readJson(call.arguments):{reason:"native_call"};
}

function structuredArguments(result){
 return readJson(result?.raw??result?.data?.choices?.[0]?.message?.content??result?.data?.response);
}

export function readDecision(mode,route,result){
 const {parsed,reason}=mode==="native"?nativeArguments(route,result):structuredArguments(result);
 if(reason)return {reason};
 const shaped=wire.safeParse(parsed);
 if(!shaped.success){
   // Keep the already defined flat actions and single-text aliases on the JSON
   // compatibility path. The schema modes require the declared envelope.
   return mode==="json"?decode(parsed):{reason:"decision_schema"};
 }
 if(shaped.data.actions.some(row=>Object.hasOwn(row.arguments,"action")))return {reason:"decision_schema"};
 const {actions,...controls}=shaped.data;
 const checked=decode({...controls,actions:actions.map(({tool,arguments:args})=>({...args,action:tool}))});
 return checked.plan?{...checked,dispatch:mode}:checked;
}

export async function decisionProbe(route,invoke){
 const results={};
 for(const mode of ["native","structured"]){
   const native=mode==="native";
   const context=native?
     "Synthetic test. Submit exactly one decision. First use history with limit 4. Next use memory with op search and query paper lantern. Finally use github with path /contents/README.md. Set again to true.":
     "Synthetic test. Submit a quiet decision with empty actions, again false and no timer.";
   const system="Exercise the decision format. This isolated probe never executes tools."+wireInstruction(mode);
   const body=decisionRequest(route,mode,system,context);
   if(route==="gemini")body.generationConfig.maxOutputTokens=512;
   else body.max_tokens=native?2000:256;
   let result;
   try{result=await invoke(route,body);}
   catch{result={status:503};}
   const {plan,reason}=readDecision(mode,route,result);
   const success=native?
     plan?.actions.length===3&&plan.actions[0].action==="history"&&plan.actions[0].limit===4&&
       plan.actions[1].action==="memory"&&plan.actions[1].op==="search"&&plan.actions[1].query==="paper lantern"&&
       plan.actions[2].action==="github"&&plan.actions[2].path==="/contents/README.md"&&plan.again===true:
     plan?.actions.length===0&&plan.again===false&&plan.afterMs===undefined;
   results[mode]=!!success;
   results[mode+"Status"]=result?.status??(result?.raw!=null||result?.data!=null?200:undefined);
   results[mode+"Result"]=success?"verified":reason??"probe_mismatch";
 }
 return results;
}
