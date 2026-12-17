import worker,{Fixture} from "./free.mjs";
import {think} from "../../src/agent.mjs";
import {evaluateWakePolicy,scheduleWake} from "../../src/wake-policy.mjs";

const model="openai/gpt-oss-120b";
const routes=[{provider:"cloudflare",decisionMode:"json"},{provider:"groq",model}];
const broker={fetch:async()=>Response.json({value:routes})};
const stateKey="demo-v1-state";
const resolve=id=>({tool:"event",arguments:{op:"resolve",id}});

export class PrivacyFixture extends Fixture{
 constructor(ctx,env){
   const run=async(body,route)=>{
     const context=JSON.parse(body.messages[1].content);
     const events=[...context.situation.newEvents,...context.situation.pendingEvents];
     const requests=await ctx.storage.get("fixture-inference")??[];
     await ctx.storage.put("fixture-inference",[...requests,{route,context}]);
     const actions=events.map(event=>resolve(event.inputId));
     if(route==="groq")actions.unshift({tool:"reply",arguments:{event_id:events[0].inputId,text:"Fixture reply"}});
     return JSON.stringify({actions,again:false});
   };
   super(ctx,{...env,GROQ_PRIVATE_VERIFIED:"yes",GROQ_MODELS:[model],BROKER:broker,
     GROQ:{complete:async(_,body)=>({status:200,usage:25,raw:await run(body,"groq")})},
     AI:{run:async(_,body)=>({response:await run(body,"cloudflare")})},
     AGENT:{onEvent:async event=>evaluateWakePolicy(event,null),wake:(job,io)=>think({BROKER:broker},io,job)}});
 }
 async startMail(){
   for(const id of ["a","b"])await this.enqueue({source:"external",role:"external",kind:"gmail",id:"mail:"+id,
     data:{id,thread:"thread-private-fixture",sender:"mail-private-fixture@example.test"}});
   await this.mutate((state,now)=>{
     state.daily.foregroundNeurons=10000;
     scheduleWake(state,now+100,"scheduled");
   });
 }
 async restoreCloudflare(){
   return this.mutate((state,now)=>{
     state.daily.foregroundNeurons=0;
     for(const id of Object.keys(state.pending.scopeTimes))state.pending.scopeTimes[id]=now;
     scheduleWake(state,now+100,"continuation");
   });
 }
 async parkAsLegacy(){
   const state=await this.ctx.storage.get(stateKey);
   for(const key of ["scope","scoped","scopeIds","scopeTimes","scopeMembers"])delete state.pending[key];
   await this.ctx.storage.put(stateKey,state);
 }
 requests(){return this.ctx.storage.get("fixture-inference");}
}
export default worker;
