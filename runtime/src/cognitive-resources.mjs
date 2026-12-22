import {fixedEffort} from "./astra-route.mjs";

export function consultation({model,effort,question,system,context,sourceIds,path,offset}){
 const references=sourceIds||path||offset!==undefined?{sourceIds,path,offset}:undefined;
 return {model,effort,references,system:question?
   "Provide an independent consultation for Miss Lea. You have no execution authority.":system??"",context:question??context??""};
}

const valid=entry=>entry?.provider==="subscription"&&typeof entry.model==="string"&&entry.model.trim()&&
 entry.model!=="list"&&fixedEffort(entry.effort)&&(entry.dreaming===undefined||typeof entry.dreaming==="boolean")&&
 Object.keys(entry).every(key=>["model","provider","effort","dreaming"].includes(key));
const shape="Use an ordered array of {provider:'subscription',model,effort,dreaming?}. Delete models to reset.";
const same=(a,b)=>a.model===b.model&&a.effort===b.effort&&a.dreaming===b.dreaming;

// Validation is against the account catalog, not a local ranking or model list.
// A storage acknowledgement cannot attest a future inference.
export async function changeModels(command,lookup,broker){
 const select=command.action==="model";
 const value=select?[{provider:"subscription",model:command.model,effort:command.effort}]:command.value;
 const reset=command.op==="delete";
 if(!reset){
   if(!Array.isArray(value)||!value.length||!value.every(valid))return {error:"invalid_model_routes",expected:shape};
   const catalog=await lookup();
   if(!Array.isArray(catalog?.data?.models)||!catalog.data.models.length)
     return {error:"catalog_unavailable",status:catalog?.status,retryAt:catalog?.retryAt};
   const index=value.findIndex(entry=>!catalog.data.models.some(m=>m?.model===entry.model&&Array.isArray(m.efforts)&&m.efforts.includes(entry.effort)));
   if(index!==-1)return {error:"subscription_model_effort_unavailable",index};
 }
 const result=await broker({action:"config",op:reset?"delete":"set",id:"models",...(!reset?{value}:{})});
 if(result?.error||result?.value!==(reset?"deleted":"stored"))
   return {error:"model_write_unconfirmed",uncertain:true};
 let read;
 try{read=await broker({action:"config",op:"get",id:"models"});}catch{}
 if(!read||read.error||!(reset?read.value===null:Array.isArray(read.value)&&read.value.length===value.length&&
   read.value.every((entry,i)=>valid(entry)&&same(entry,value[i]))))
   return {error:"model_readback_unconfirmed",uncertain:true};
 const receipt={stored:true,configured:read.value,applies:"next_decision",inferenceConfirmed:false};
 return select?{data:receipt}:{value:receipt};
}
