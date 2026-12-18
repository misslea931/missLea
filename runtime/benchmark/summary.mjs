import {usageMetrics} from "./runner.mjs";
// Keep resource dimensions separate and represent unreported usage explicitly.
// Every arm is compared independently: its mode/cap may affect performance.
export function summarizeTrials(trials){
 const hashes=new Map(),groups=new Map();
 for(const trial of trials){
   if(!trial?.row||!trial.arm||!trial.scenario||!trial.initialStateSha256||!trial.initialContextSha256||!Array.isArray(trial.calls))
     throw Error("Missing completed benchmark evidence");
   const key=`${trial.arm}/${trial.scenario}`;
   const hash=`${trial.initialStateSha256}/${trial.initialContextSha256}`;
   if(hashes.has(key)&&hashes.get(key)!==hash)throw Error(`Different initial state or context: ${key}`);
   hashes.set(key,hash);
   const id=`${trial.arm}/${trial.row}`;
   if(!groups.has(id))groups.set(id,[]);
   groups.get(id).push(trial);
 }
 return [...groups.values()].map(group=>{
   const calls=group.flatMap(t=>t.calls);
   const scenarios=Object.groupBy(group,t=>t.scenario);
   const metric=name=>{
     const reported=calls.filter(c=>c.usage[name]!=null);
     return {reportedCalls:reported.length,unreportedCalls:calls.length-reported.length,
       reportedTotal:reported.length?reported.reduce((sum,c)=>sum+c.usage[name],0):null};
   };
   return {row:group[0].row,arm:group[0].arm,trials:group.length,
     scenarios:Object.fromEntries(Object.entries(scenarios).map(([name,repetitions])=>[name,{
       trials:repetitions.length,objectivePassed:repetitions.filter(t=>t.objectivePassed).length,
       autonomousCompletion:repetitions.filter(t=>t.autonomy.completedWithoutExtraOwnerInput).length,
       terminations:Object.fromEntries(Object.entries(Object.groupBy(repetitions,t=>t.termination)).map(([reason,items])=>[reason,items.length]))
     }])),
     objectivePassed:group.filter(t=>t.objectivePassed).length,
     ...Object.fromEntries(["transportAttempts","modelCalls","admissionDeferrals","unknownTransportAttempts","completedGenerations","transportMs"]
       .map(metric=>[metric,group.reduce((sum,t)=>sum+(t[metric]??0),0)])),
     elapsedMs:group.reduce((sum,t)=>sum+t.elapsedMs,0),inferenceMs:group.reduce((sum,t)=>sum+t.inferenceMs,0),
     quotaWaitMs:group.reduce((sum,t)=>sum+t.quotaWaitMs,0),
     generationTruncations:calls.filter(c=>c.truncated).length,invalidDecisions:calls.filter(c=>c.rejected).length,
     confirmedActions:group.reduce((sum,t)=>sum+t.execution.confirmed,0),failedActions:group.reduce((sum,t)=>sum+t.execution.failed,0),
     actualAndReserved:Object.fromEntries(usageMetrics.map(name=>[name,metric(name)])),
     manualQualityReviewRequired:true};
 });
}
