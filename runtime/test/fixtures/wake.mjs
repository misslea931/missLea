import worker,{Fixture} from "./free.mjs";
import {evaluateWakePolicy} from "../../src/wake-policy.mjs";

export class WakeFixture extends Fixture{
 constructor(ctx,env){
   super(ctx,{...env,AGENT:{
     onEvent:async event=>evaluateWakePolicy(event,await ctx.storage.get("fixture-policy")),
     wake:async job=>{
       await ctx.storage.put("fixture-wake",{trigger:job.trigger,ids:job.messages.map(event=>event.id)});
       return {code:"no_action"};
     }
   }});
 }
 setPolicy(policy){return this.ctx.storage.put("fixture-policy",policy);}
 lastFixtureWake(){return this.ctx.storage.get("fixture-wake");}
}

export default worker;
