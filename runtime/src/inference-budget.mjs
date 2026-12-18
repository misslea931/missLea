// Workers Free enforces a 10,000-Neuron account ceiling at midnight UTC.
// One ledger tracks foreground and Dreaming confirmed costs without treating
// failed calls' worst-case estimates as actual billing.
const dayMs=86_400_000;
const reservationLifetime=120_000;
const freeNeurons=10_000;
const finite=value=>typeof value==="number"&&Number.isFinite(value)&&value>=0;
const count=value=>Number.isSafeInteger(value)&&value>=0;
export const gemmaNeurons=(input,output)=>(9091*input+27273*output)/1_000_000;
const reset=now=>(Math.floor(now/dayMs)+1)*dayMs;

function prepare(daily,now){
 if(daily.foregroundNeuronsAccounting!==2){
   // The old single accumulator mixed successful charges and estimates.
   // Retain it as historical evidence, because its components are unknown.
   if(finite(daily.foregroundNeurons))daily.foregroundNeuronsLegacy=daily.foregroundNeurons;
   daily.foregroundNeuronsAccounting=2;
   daily.foregroundNeurons=0;
   daily.dreamNeurons=0;
   daily.probeNeurons=0;
   daily.foregroundNeuronsUnconfirmed=0;
   daily.foregroundUnconfirmedCalls=0;
   daily.foregroundRejectedCalls=0;
   daily.foregroundInferenceReservations={};
 }
 daily.foregroundInferenceReservations??={};
 daily.foregroundNeurons??=0;
 daily.dreamNeurons??=0;
 daily.foregroundNeuronsUnconfirmed??=0;
 daily.foregroundUnconfirmedCalls??=0;
 daily.foregroundRejectedCalls??=0;
 daily.dreamNeuronsUnconfirmed??=0;
 daily.dreamUnconfirmedCalls??=0;
 daily.dreamRejectedCalls??=0;
 daily.probeNeurons??=0;
 daily.probeNeuronsUnconfirmed??=0;
 daily.probeUnconfirmedCalls??=0;
 daily.probeRejectedCalls??=0;
 for(const entry of Object.values(daily.foregroundInferenceReservations)){
   if(!entry.expired&&entry.at+reservationLifetime<=now){
     entry.expired=true;
     const activity=entry.activity??"foreground";
     daily[activity+"NeuronsUnconfirmed"]+=entry.estimate;
     daily[activity+"UnconfirmedCalls"]++;
   }
 }
 reportReserved(daily);
}

function reservedNeurons(daily,activity){
 return Object.values(daily.foregroundInferenceReservations).reduce((total,entry)=>total+
   (entry.expired||activity!==(entry.activity??"foreground")?0:entry.estimate),0);
}
function reportReserved(daily){
 daily.foregroundNeuronsReserved=reservedNeurons(daily,"foreground");
 daily.dreamNeuronsReserved=reservedNeurons(daily,"dream");
 daily.probeNeuronsReserved=reservedNeurons(daily,"probe");
}
function snapshot(daily){
 return {limit:freeNeurons,foregroundNeurons:daily.foregroundNeurons,dreamNeurons:daily.dreamNeurons,probeNeurons:daily.probeNeurons,
   reservedNeurons:daily.foregroundNeuronsReserved+daily.dreamNeuronsReserved+daily.probeNeuronsReserved,
   unconfirmedEstimate:daily.foregroundNeuronsUnconfirmed+daily.dreamNeuronsUnconfirmed+daily.probeNeuronsUnconfirmed};
}

export function reserveCloudflareInference(daily,now,id,estimate,activity="foreground"){
 prepare(daily,now);
 const actual=daily.foregroundNeurons+daily.dreamNeurons+daily.probeNeurons;
 if(daily.foregroundQuotaRetryAt>now)return {status:429,retryAt:daily.foregroundQuotaRetryAt,resource:"provider_daily_neurons",budget:snapshot(daily)};
 if(actual>=freeNeurons)return {status:429,retryAt:reset(now),resource:"daily_neurons",budget:snapshot(daily)};
 // An active, concurrent request may still spend the remaining allowance.
 // Once that request completes or expires, the reservation is reconciled.
 const outstanding=daily.foregroundNeuronsReserved+daily.dreamNeuronsReserved+daily.probeNeuronsReserved;
 if(actual+outstanding>=freeNeurons){
   const retryAt=Math.min(...Object.values(daily.foregroundInferenceReservations)
     .filter(entry=>!entry.expired).map(entry=>entry.at+reservationLifetime));
   return {status:429,retryAt,resource:"inference_pending",budget:snapshot(daily)};
 }
 daily.foregroundInferenceReservations[id]={at:now,estimate,activity};
 reportReserved(daily);
 return {id};
}

export function accountCloudflareInference(daily,now,id,result,gemma,activity="foreground"){
 prepare(daily,now);
 const entry=daily.foregroundInferenceReservations[id];
 if(!entry||(entry.activity??"foreground")!==activity)return;
 delete daily.foregroundInferenceReservations[id];
 reportReserved(daily);
 if(entry.expired){
   daily[activity+"NeuronsUnconfirmed"]=Math.max(0,daily[activity+"NeuronsUnconfirmed"]-entry.estimate);
   daily[activity+"UnconfirmedCalls"]=Math.max(0,daily[activity+"UnconfirmedCalls"]-1);
 }
 const usage=result?.usageDetail??result?.data?.usage;
 const actual=finite(usage?.neurons)?usage.neurons:gemma&&count(usage?.prompt_tokens)&&count(usage?.completion_tokens)?
   gemmaNeurons(usage.prompt_tokens,usage.completion_tokens):undefined;
 const rejected=[400,401,403,404,410,413,415,422,429].includes(result?.status);
 if(actual!==undefined)daily[activity+"Neurons"]+=actual;
 else if(rejected)daily[activity+"RejectedCalls"]++;
 else{
   daily[activity+"NeuronsUnconfirmed"]+=entry.estimate;
   daily[activity+"UnconfirmedCalls"]++;
 }
 if(result?.status===429&&["daily_neurons","provider_daily_neurons"].includes(result.resource))
   daily.foregroundQuotaRetryAt=reset(now);
 return {activity,accounting:actual!==undefined?"actual":rejected?"rejected":"unconfirmed",estimatedNeurons:entry.estimate,
   ...(actual!==undefined?{neurons:actual}:{}),budget:snapshot(daily)};
}
