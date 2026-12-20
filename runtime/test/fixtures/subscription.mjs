import worker,{Fixture} from "./free.mjs";
import {evaluateWakePolicy} from "../../src/wake-policy.mjs";

export class SubscriptionFixture extends Fixture{
 constructor(ctx,env){
   super(ctx,{...env,AGENT:{onEvent:event=>evaluateWakePolicy(event,null),wake:async(job,io)=>{
     await io.beginSegment();
     const ids=job.messages.map(message=>message.inputId);
     const text=job.messages[0]?.update?.message?.text;
     const restricted=text==="owner-private-context"||job.messages.some(message=>message.kind==="gmail");
     await io.beginDecision(job.segment.index,"cloudflare",[],ids,ids,{privatePlan:restricted,subscriptionRaw:!restricted});
     const catalog=await io.subscriptionModel("list");
     const raw=await io.subscriptionModel("gpt-6-luna","medium","Return JSON",restricted?"Workspace restricted derivative":"Synthetic context");
     const consult=(sources)=>io.subscriptionModel("gpt-6-luna","medium","","",sources);
     const consultation=await consult(ids.length?{sourceIds:ids.slice(0,4)}:{path:"runtime/src/agent.mjs"});
     const historical=await consult({sourceIds:["telegram:101"]});
     const denied=[];
     for(const id of [102,103,104,105,106])denied.push(await consult({sourceIds:[`telegram:${id}`]}));
     const free=await io.model("cloudflare","Return JSON","Synthetic fallback");
     const results=await ctx.storage.get("fixture-subscription")??[];
     await ctx.storage.put("fixture-subscription",[...results,{role:job.messages[0]?.role,mode:job.subscriptionMode,trigger:job.trigger.cause,
       raw,catalog,consultation,historical,denied,free}]);
     if(text==="third-party-continuation"){
       if(job.segment.index===1)return {code:"decision_error",lifecycle:true,continuation:true,continuationReason:"model_budget"};
       for(const id of ids)await io.settleEvent({op:"resolve",id});
       return {code:"self_scheduled",lifecycle:true,quietInputIds:ids,afterMs:100};
     }
     return {code:"no_action",lifecycle:true,quietInputIds:ids};
   }}});
 }
 async seedFresh(){
   await super.seed();
   const state=await this.ctx.storage.get("demo-v1-state");
   state.wakes=0;state.daily.wakes=0;state.memoryWrites=0;
   await this.ctx.storage.put("demo-v1-state",state);
 }
 seedHistoricalOwnerInputs(){
   const cases=[
     {id:101,owner:true,text:"Retained direct owner evidence"},
     {id:102,owner:false,text:"Third-party evidence"},
     {id:103,owner:true,text:"Quoted evidence",reply_to_message:{message_id:4}},
     {id:104,owner:true,text:"Protected evidence",restricted:true},
     {id:105,owner:true,text:"Unverified evidence",missing:true},
     {id:106,owner:true,text:"Forwarded evidence",forward_origin:{type:"hidden_user"}}
   ];
   for(const {id,owner,text,restricted,missing,...extra} of cases){
     this.sql.exec("INSERT INTO dialog(update_id,role,text,at,waiting) VALUES(?,?,?,?,0)",id,owner?"owner":"telegram",text,Date.now()-1_000);
     const sender=owner?42:43;
     const update=missing?{message:{from:{id:sender}}}:{update_id:id,message:{...extra,text,chat:{type:"private",id:sender},from:{id:sender,is_bot:false}}};
     this.sql.exec("INSERT INTO updates VALUES(?,?)",id,JSON.stringify(update));
     if(restricted)this.sql.exec("INSERT INTO dialog_provenance VALUES(?,1)",this.sql.exec("SELECT seq FROM dialog WHERE update_id=?",id).one().seq);
   }
 }
 async scheduleBackground(cause="scheduled"){
   await this.mutate(state=>{state.nextAt=Date.now()+20;state.alarmCause=cause;});
 }
 results(){return this.ctx.storage.get("fixture-subscription");}
}
export default worker;
