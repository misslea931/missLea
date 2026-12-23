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
 async scenario(){return (await this.ctx.storage.get("state"))?.scenario;}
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
   const scenario=await host.scenario();
   if(scenario==="impressions"||scenario==="withdraw"){
     const {passive}=JSON.parse(body.messages[1].content);
     if(rows.length!==1||passive?.length!==2||passive[0].text!=="Faint stars"||passive[1].text!=="River lights"||
        !passive.every(x=>x.passive&&!x.id))throw Error("passive_context");
     if(scenario==="withdraw")await this.env.MEMORY_DB.prepare("UPDATE experience_stream SET detail_until=0 WHERE id='view'").run();
     return {response:JSON.stringify({memories:[{text:"I associate the report with a faint glow.",basis:["e0"]}]}),usage:{total_tokens:80}};
   }
   if(scenario==="evolve"){
     const {memories}=JSON.parse(body.messages[1].content);
     if(!rows[0].recalled||!memories.find(m=>m.id===rows[0].recalled))throw Error("broken_continuity");
     return {response:JSON.stringify({memories:[{text:"I reconsider this at "+rows[0].at,gist:"My changing view",
       stability:.75,basis:["e0",rows[0].recalled],links:[{to:rows[0].recalled,type:"related"}]}]}),usage:{total_tokens:80}};
   }
   if(scenario==="empty")return {response:"{}",usage:{total_tokens:12}};
   if(scenario==="reconstruct"||scenario==="race"){
     const {memories}=JSON.parse(body.messages[1].content);
     if(!body.messages[0].content.includes("Miss Lea in Dreaming")||rows[0].recalled!=="m0"||
       memories[0].text!=="My earlier impression"||memories.some(m=>m.text.includes("Restricted")))throw Error("wrong_context");
     if(scenario==="race")await this.env.MEMORY_DB.prepare("UPDATE living_memory SET revision=revision+1 WHERE id='earlier'").run();
     return {response:JSON.stringify({memories:[{text:"I now see an exception to that pattern.",gist:"An exception",
       basis:["e0","m0"],links:[{to:"m0",type:"contradicts",weight:.7}]},
       {text:"I am reconsidering that earlier impression.",basis:["m0"]}]}),usage:{total_tokens:100}};
   }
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
