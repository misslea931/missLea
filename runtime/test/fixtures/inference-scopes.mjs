import worker,{Fixture} from "./free.mjs";
import {think} from "../../src/agent.mjs";
import {evaluateWakePolicy,scheduleWake} from "../../src/wake-policy.mjs";

const model="openai/gpt-oss-120b";
const fallbackModel="openai/gpt-oss-20b";
const routes=[{provider:"cloudflare",decisionMode:"json"},{provider:"groq",model}];
const broker={fetch:async()=>Response.json({value:routes})};
const replayBroker={fetch:async()=>Response.json({value:[...routes,{provider:"groq",model:fallbackModel}]})};
const stateKey="demo-v1-state";
const resolve=id=>({tool:"event",arguments:{op:"resolve",id}});

export class PrivacyFixture extends Fixture{
 constructor(ctx,env,replay=false,reliability=false){
   const activeBroker=replay?replayBroker:broker;
   const run=async(body,route,selectedModel)=>{
     const context=JSON.parse(body.messages[1].content);
     const events=[...context.situation.newEvents,...context.situation.pendingEvents];
     const requests=await ctx.storage.get("fixture-inference")??[];
     await ctx.storage.put("fixture-inference",[...requests,{route,model:selectedModel,context}]);
     if(reliability&&events[0]?.inputId?.startsWith("telegram:")){
       const id=events[0].inputId;
       if(id==="telegram:201")return null;
       if(id==="telegram:202")return JSON.stringify({actions:[{tool:"event",arguments:{op:"cancel",id:"telegram:201"}}]});
       if(id==="telegram:203"){
         if(!requests.some(request=>[...request.context.situation.newEvents,...request.context.situation.pendingEvents].some(event=>event.inputId===id)))
           return JSON.stringify({actions:[],again:false});
         return JSON.stringify({actions:[{tool:"reply",arguments:{event_id:id,text:"Resumed fixture work"}},resolve(id)]});
       }
       if(id==="telegram:204")return JSON.stringify({actions:[{tool:"event",arguments:{op:"list"}},
         {tool:"event",arguments:{op:"resume",id:"telegram:203"}}]});
     }
     if(replay&&events[0]?.inputId?.startsWith("telegram:")){
       const eventId=events[0].inputId;
       if(eventId==="telegram:182"&&selectedModel===model)return null;
       const {reply,workingNote}=await ctx.storage.get("fixture-open-work");
       return JSON.stringify({actions:[{tool:"reply",arguments:{event_id:eventId,text:reply}}],again:false,
         ...(eventId==="telegram:181"?{workingNote}:{})});
     }
     const actions=events.map(event=>resolve(event.inputId));
     if(route==="groq")actions.unshift({tool:"reply",arguments:{event_id:events[0].inputId,text:"Fixture reply"}});
     return JSON.stringify({actions,again:false});
   };
   super(ctx,{...env,GROQ_PRIVATE_VERIFIED:"yes",GROQ_MODELS:replay?[model,fallbackModel]:[model],BROKER:activeBroker,
     GROQ:{complete:async(selected,body)=>{
       const raw=await run(body,"groq",selected);
       return raw===null?{status:429,retryAt:Date.now()+60_000,resource:"groq_local_quota"}:{status:200,usage:25,raw};
     }},
     AI:{run:async(_,body)=>({response:await run(body,"cloudflare")})},
     AGENT:{onEvent:async event=>evaluateWakePolicy(event,null),wake:(job,io)=>think({BROKER:activeBroker},io,job)}});
 }
 async startMail(){
   for(const id of ["a","b"])await this.enqueue({source:"external",role:"external",kind:"gmail",id:"mail:"+id,
     data:{id,thread:"thread-private-fixture",sender:"mail-private-fixture@example.test"}});
   await this.mutate((state,now)=>{
     state.daily.foregroundNeuronsAccounting=2;
     state.daily.foregroundNeurons=10000;
     scheduleWake(state,now+100,"scheduled");
   });
 }
 async restoreCloudflare(){
   return this.mutate((state,now)=>{
     state.daily.foregroundNeurons=0;
     for(const id of Object.keys(state.pending.scopeTimes))state.pending.scopeTimes[id]=now;
     state.pending.providerRevision=(state.pending.providerRevision??0)+1;
     scheduleWake(state,now+100,"continuation");
   });
 }
 async exhaustCloudflare(){
   return this.mutate(state=>{state.daily.foregroundNeuronsAccounting=2;state.daily.foregroundNeurons=10000;});
 }
 async parkAsLegacy(){
   const state=await this.ctx.storage.get(stateKey);
   for(const key of ["scope","scoped","scopeIds","scopeTimes","scopeMembers"])delete state.pending[key];
   await this.ctx.storage.put(stateKey,state);
 }
 requests(){return this.ctx.storage.get("fixture-inference");}
}

export class ContinuityFixture extends PrivacyFixture{
 constructor(ctx,env){super(ctx,env,true);}
 openWork(reply,workingNote){return this.ctx.storage.put("fixture-open-work",{reply,workingNote});}
}
export class ReliabilityFixture extends PrivacyFixture{
 constructor(ctx,env){super(ctx,env,true,true);}
}
export default worker;
