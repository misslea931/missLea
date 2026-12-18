import {DurableObject,WorkerEntrypoint} from "cloudflare:workers";
import {Dreaming,commitDream} from "../../src/dreaming.mjs";
import {gateFixture} from "../../src/dream-policy.mjs";

export class DreamFixture extends Dreaming{
 async tick(){await super.alarm();return this.status();}
}

export class HostFixture extends DurableObject{
 async update(change){
   const state={...await this.ctx.storage.get("state"),...change};
   await this.ctx.storage.put("state",state);
 }
 async testGate(){return (await this.ctx.storage.get("state"))?.wrongGate===true;}
 async privateFailure(){
   const state=await this.ctx.storage.get("state");
   if(state?.wakeOnFailure)await this.update({busy:true,generation:state.generation+1});
   return !!state?.outage;
 }
 async dreamAdmission(token){
   if(token!==this.env.DEMO_ADMIN_TOKEN)throw Error("scope");
   const state=await this.ctx.storage.get("state")??{};
   return {allowed:!state.busy&&!state.queued,active:!!state.busy,queued:state.queued||0,
     generation:state.generation??1,nextAt:null,cloudflareCalls:state.cloudflareCalls??0,geminiCalls:state.geminiCalls??0};
 }
 async reserveDreamInference(token,estimate,generation){
   const current=await this.dreamAdmission(token);
   return current.allowed&&current.generation===generation?{day:"fixture",reservation:"fixture-dream"}:{status:409,resource:"foreground"};
 }
 async accountDreamInference(token){return token===this.env.DEMO_ADMIN_TOKEN;}
 async dreamSources(refs,token){
   if(token!==this.env.DEMO_ADMIN_TOKEN)throw Error("scope");
   return Object.fromEntries(refs.map(ref=>[ref,{role:"owner",text:"I always prefer plain text updates."}]));
 }
 async dreamCommit(basis,selections,token){
   const admission=await this.dreamAdmission(token);
   if(!admission.allowed||admission.generation!==basis.hostGeneration)return {committed:false};
   return commitDream(this.env.MEMORY_DB,basis,selections);
 }
 async dreamMaintain(token){
   if(token!==this.env.DEMO_ADMIN_TOKEN)throw Error("scope");
   const maintained=(await this.ctx.storage.get("maintained"))??0;
   await this.ctx.storage.put("maintained",maintained+1);
   return {ok:true};
 }
 passes(){return this.ctx.storage.get("maintained");}
}

export class ModelFixture extends WorkerEntrypoint{
 async run(model,body){
   if(model!=="@cf/google/gemma-4-26b-a4b-it"||body.max_tokens!==128)throw Error("invalid_model_budget");
   const rows=JSON.parse(body.messages[1].content).evidence;
   const host=this.env.FirstDemo.getByName("first-goal-free-v1");
   if(rows.length===gateFixture.rows.length)return {response:JSON.stringify({keep:await host.testGate()?[]:gateFixture.keep}),usage:{total_tokens:500}};
   if(await host.privateFailure())throw Error("fixture provider unavailable");
   if(rows.some(row=>row.type==="owner_report")){
     const toggle=await host.dreamAdmission(this.env.DEMO_ADMIN_TOKEN);
     if(toggle.generation===2)await host.update({generation:3,busy:true});
   }
   return {response:JSON.stringify({keep:[rows[0].id]}),usage:{total_tokens:100}};
 }
}
export class GroqFixture extends WorkerEntrypoint{
 async complete(model,body){
   if(model!=="openai/gpt-oss-120b"||body.max_completion_tokens!==1000||body.reasoning_effort!=="medium")throw Error("invalid_model_budget");
   const rows=JSON.parse(body.messages[1].content).evidence;
   return {raw:JSON.stringify({keep:rows.length===gateFixture.rows.length?gateFixture.keep:[rows[0].id]}),usage:100};
 }
}
export default {fetch:()=>new Response(null,{status:404})};
