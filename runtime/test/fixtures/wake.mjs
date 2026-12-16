import worker,{Fixture} from "./free.mjs";
import {evaluateWakePolicy,scheduleWake} from "../../src/wake-policy.mjs";

export class WakeFixture extends Fixture{
 constructor(ctx,env){
   super(ctx,{...env,AGENT:{
     onEvent:async event=>{
       if(await ctx.storage.get("fixture-routing-error"))throw Error("routing unavailable");
       return evaluateWakePolicy(event,await ctx.storage.get("fixture-policy"));
     },
     wake:async job=>{
       await ctx.storage.put("fixture-wake",{trigger:job.trigger,ids:job.messages.map(event=>event.id),roles:job.messages.map(event=>event.role)});
       return {code:"no_action"};
     }
   }});
 }
 setPolicy(policy){return this.ctx.storage.put("fixture-policy",policy);}
 setRoutingError(failed){return this.ctx.storage.put("fixture-routing-error",failed);}
 async listenFixture(){
   await this.mutate(state=>{state.mode="listening";scheduleWake(state,null,null);});
 }
 lastFixtureWake(){return this.ctx.storage.get("fixture-wake");}
}

export default worker;
