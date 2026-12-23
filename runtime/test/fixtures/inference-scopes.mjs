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
     const events=[...(context.currentInput?.newEvents??[]),...(context.currentInput?.pendingEvents??[])];
     const requests=await ctx.storage.get("fixture-inference")??[];
     await ctx.storage.put("fixture-inference",[...requests,{route,model:selectedModel,context}]);
     if(reliability&&events[0]?.inputId?.startsWith("telegram:")){
       const id=events[0].inputId;
       if(id==="telegram:201")return null;
       if(id==="telegram:202")return JSON.stringify({actions:[{tool:"event",arguments:{op:"cancel",id:"telegram:201"}}]});
       if(id==="telegram:203"){
         if(!requests.some(request=>[...(request.context.currentInput?.newEvents??[]),...(request.context.currentInput?.pendingEvents??[])].some(event=>event.inputId===id)))
           return JSON.stringify({actions:[],again:false});
         return JSON.stringify({actions:[{tool:"reply",arguments:{event_id:id,text:"Resumed fixture work"}},resolve(id)]});
       }
       if(id==="telegram:204")return JSON.stringify({actions:[{tool:"event",arguments:{op:"list"}},
         {tool:"event",arguments:{op:"resume",id:"telegram:203"}}]});
       if(id==="telegram:205"){
         const attempted=requests.some(request=>[...(request.context.currentInput?.newEvents??[]),...(request.context.currentInput?.pendingEvents??[])]
           .some(event=>event.inputId===id));
         return JSON.stringify({actions:[{tool:"event",arguments:{op:"cancel",id:"telegram:304",
           relatedIds:[attempted?"telegram:305":"telegram:306"]}}],again:!attempted});
       }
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
     state.daily.foregroundQuotaRetryAt=Date.now()+3_600_000;
     scheduleWake(state,now+100,"scheduled");
   });
 }
 async restoreCloudflare(){
   return this.mutate((state,now)=>{
     delete state.daily.foregroundQuotaRetryAt;
     for(const id of Object.keys(state.pending.scopeTimes))state.pending.scopeTimes[id]=now;
     state.pending.providerRevision=(state.pending.providerRevision??0)+1;
     scheduleWake(state,now+100,"continuation");
   });
 }
 async exhaustCloudflare(){
   return this.mutate(state=>{state.daily.foregroundNeuronsAccounting=2;state.daily.foregroundQuotaRetryAt=Date.now()+3_600_000;});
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
 constructor(ctx,env){super(ctx,{DEMO_SOURCE_SHA:"f".repeat(40),...env},true,true);}
 async seedIntentAudit(){
   return this.mutate((s,now)=>{
     const fixture=[
       [301,"Send the letter.",42,"owner","partial_failure",false,"confirmed"],
       [302,"Send another test letter.",42,"owner","cancelled",true,"confirmed"],
       [303,"Cancel the letter and create a document.",42,"owner","held",false,"open"],
       [304,"A related old task.",42,"owner","held",false,"confirmed"],
       [305,"Another related task.",42,"owner","held",false,"open"],
       [306,"An independent chat task.",43,"telegram","held",false,"open"]
     ];
     for(const [id,text,peer,role,outcome,settled,reply] of fixture){
       const at=now-120000+id;
       this.sql.exec("INSERT INTO dialog(seq,update_id,role,text,at,waiting) VALUES(?,?,?,?,?,0)",id,id,role,text,at);
       this.sql.exec("INSERT INTO updates VALUES(?,?)",id,JSON.stringify({update_id:id,message:{text,chat:{id:peer}}}));
       this.sql.exec("INSERT INTO wake_replies VALUES(?,?,?,?)",id,92,peer,reply);
       this.sql.exec(`INSERT INTO execution_inputs(id,source,event_id,dialog_seq,received_at,attempts,settled_at,outcome)
         VALUES(?,'telegram',?,?,?,?,?,?)`,"telegram:"+id,String(id),id,at,2,settled?at+10:null,outcome);
     }
     this.sql.exec("INSERT INTO execution_decisions VALUES(92,77,'groq',2,?)",now-1000);
     this.sql.exec("INSERT INTO execution_decision_contexts VALUES(92,77,'peer:telegram:42','telegram:301',0)");
     this.sql.exec(`INSERT INTO execution_actions(id,wake,iteration,position,action,state,receipt,updated_at)
       VALUES('92:77:1',92,77,1,'gmail','confirmed',?,?)`,JSON.stringify({state:"confirmed",result:{status:200}}),now-1000);
     s.sequence=93;s.wakes=93;
     return true;
   });
 }
 intentAuditState(){
   return {inputs:this.sql.exec("SELECT id,outcome,settled_at FROM execution_inputs ORDER BY ordinal").toArray(),
     effect:this.sql.exec("SELECT id,state,receipt FROM execution_actions WHERE id='92:77:1'").toArray()[0]};
 }
}
export default worker;
