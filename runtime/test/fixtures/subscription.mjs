import worker,{Fixture} from "./free.mjs";
import {evaluateWakePolicy} from "../../src/wake-policy.mjs";

export class SubscriptionFixture extends Fixture{
 constructor(ctx,env){
   super(ctx,{...env,AGENT:{onEvent:event=>evaluateWakePolicy(event,null),wake:async(job,io)=>{
     await io.beginSegment();
     const ids=job.messages.map(message=>message.inputId);
     await io.beginDecision(1,"cloudflare",[],ids,ids,{privatePlan:false});
     const catalog=await io.subscriptionModel("list");
     const consultation=await io.subscriptionModel("gpt-6-luna","medium","Return JSON","Synthetic context");
     const free=await io.model("cloudflare","Return JSON","Synthetic fallback");
     const results=await ctx.storage.get("fixture-subscription")??[];
     await ctx.storage.put("fixture-subscription",[...results,{role:job.messages[0]?.role,catalog,consultation,free}]);
     return {code:"no_action",lifecycle:true,quietInputIds:ids};
   }}});
 }
 async seedFresh(){
   await super.seed();
   const state=await this.ctx.storage.get("demo-v1-state");
   state.wakes=0;state.daily.wakes=0;state.memoryWrites=0;
   await this.ctx.storage.put("demo-v1-state",state);
 }
 results(){return this.ctx.storage.get("fixture-subscription");}
}
export default worker;
