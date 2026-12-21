import worker,{Fixture} from "./free.mjs";
import {evaluateWakePolicy,scheduleWake} from "../../src/wake-policy.mjs";

export class WakeFixture extends Fixture{
 constructor(ctx,env){
   super(ctx,{...env,AGENT:{
     onEvent:async event=>{
       if(await ctx.storage.get("fixture-routing-error"))throw Error("routing unavailable");
       return evaluateWakePolicy(event,await ctx.storage.get("fixture-policy"));
     },
     wake:async (job,io)=>{
       await io.beginSegment();
       const lane={trigger:job.trigger,ids:job.messages.map(event=>event.id),roles:job.messages.map(event=>event.role)};
       const wakes=await ctx.storage.get("fixture-wake")??[];
       await ctx.storage.put("fixture-wake",[...wakes,lane]);
       const choices=await ctx.storage.get("fixture-choices")??[];
       return {code:"no_action",lifecycle:true,...choices[wakes.length]};
     }
   }});
 }
 setPolicy(policy){return this.ctx.storage.put("fixture-policy",policy);}
 setRoutingError(failed){return this.ctx.storage.put("fixture-routing-error",failed);}
 async waitSeries(){
   await this.ctx.storage.put("fixture-choices",[{listen:true,afterMs:400},{pause:true,afterMs:400}, {afterMs:86400000}]);
   await this.mutate((state,now)=>{
     state.fallbackMs=400;
     state.lastExecution={at:now-7200000};
   });
 }
 async listenFixture(){
   await this.mutate(state=>{state.mode="listening";scheduleWake(state,null,null);});
 }
 lastFixtureWake(){return this.ctx.storage.get("fixture-wake");}
}

export default worker;
