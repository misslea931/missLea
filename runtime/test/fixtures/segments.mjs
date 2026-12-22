import worker,{Fixture} from "./free.mjs";
import {evaluateWakePolicy} from "../../src/wake-policy.mjs";

const original="private fixture working note";

export class SegmentFixture extends Fixture{
 constructor(ctx,env){
   super(ctx,{...env,AGENT:{onEvent:async event=>evaluateWakePolicy(event,null),
     wake:(job,io)=>this.runFixture(job,io)}});
 }
 async armFixture(mode){await this.ctx.storage.put("fixture-mode",mode);}
 async fixtureState(){return this.ctx.storage.get("fixture-segments");}
 ageHolds(){
   this.sql.exec("UPDATE execution_inputs SET claimed_at=claimed_at-86400000 WHERE outcome LIKE 'held%'");
 }
 releaseFixture(){this.releaseFirst?.();}
 async runFixture(job,io){
   const state=(await this.fixtureState())??[];
   const row={sequence:job.sequence,index:job.segment.index,physical:job.segment.trigger,
     incoming:job.messages.map(event=>event.inputId),triggerIds:job.segment.triggerEventIds};
   state.push(row);
   if(!await io.beginSegment())throw Error("opt_in");
   const mode=await this.ctx.storage.get("fixture-mode");
   if(mode==="note"){
     const note="A".repeat(310000)+"end of the stored note";
     const controls={again:false};
     if(job.sequence===1)controls.workingNote=note;
     if(job.sequence===3)controls.workingNote="";
     row.seen=job.workingNote===note?"whole":job.workingNote===undefined?"absent":"partial";
     if(!await io.beginDecision(1,"cloudflare",[],row.incoming,[],controls))throw Error("note");
     const page=await io.executionWork({op:"note",offset:310000});
     row.tail=page.workingNote?.text??page.error;
     await io.settleEvent({op:"resolve",id:row.incoming[0]});
     await this.ctx.storage.put("fixture-segments",state);
     return {code:"acted",lifecycle:true,holdOpen:true};
   }
   if(mode==="archive"){
     const active=row.incoming[0];
     await io.beginDecision(1,"cloudflare",[],[active],[active],{again:false});
     if(job.sequence===1){
       this.sql.exec("UPDATE wake_replies SET status='uncertain' WHERE update_id=81");
     }else if(job.sequence===2){
       row.open=job.openWork;
       row.history=await io.contextHistory();
       row.archive=await io.settleEvent({op:"archive",limit:1});
       row.retained=await io.readEvent({op:"read",id:"telegram:81"});
       row.resume=await io.settleEvent({op:"resume",id:"telegram:81"});
     }else row.delivery=job.messages[0]?.replyStatus;
     if(job.sequence!==1)await io.settleEvent({op:"resolve",id:active});
     await this.ctx.storage.put("fixture-segments",state);
     return {code:job.sequence===1?"uncertain":"acted",lifecycle:true,holdOpen:true};
   }
   if(mode==="communication"){
     const id=71;
     if(job.sequence===2){
       const action={action:"reply",event_id:"telegram:"+id,text:"One more detail."};
       if(!await io.beginDecision(1,"gemini",[action],row.incoming,[],{again:false})||
          !await io.beginAction("2:1:0"))throw Error("new_wake_admission");
       const result=await io.send(action.text,id,42,"2:1:0");
       if(!result.ok||!await io.finishAction("2:1:0",JSON.stringify({
         action:"reply",state:"confirmed",result
       })))throw Error("new_wake_delivery");
       return {code:"acted",lifecycle:true};
     }
     const text=job.segment.index===1?"I will prepare it.":"The result is ready.";
     const action={action:"reply",event_id:"telegram:"+id,text};
     const round=job.segment.index;
     if(round===3){
       if(await io.beginAction("1:2:0"))throw Error("replayed_uncertain_action");
       if((await io.send(text,id,42,"1:2:0")).error!=="delivery_already_claimed")throw Error("unfenced_recovery");
     }
     if(!await io.beginDecision(round,"gemini",[action],row.incoming,[],{again:round<3})||
        !await io.beginAction("1:"+round+":0"))throw Error("communication_admission");
     if(round===2&&(await io.send(text,id,43,"1:2:0")).error!=="reply_chat_mismatch")throw Error("reply_authority");
     const result=await io.send(text,id,42,"1:"+round+":0");
     if((await io.send(text,id,42,"1:"+round+":0")).error!=="delivery_already_claimed")throw Error("duplicate_dispatch");
     row.delivery=result.uncertain?"uncertain":result.ok?"confirmed":"failed";
     await this.ctx.storage.put("fixture-segments",state);
     if(round===2){
       await io.runtime({op:"set",retryMs:1000});
       await this.ctx.storage.sync();
       this.ctx.abort("fixture-lost-ack");
     }
     if(!await io.finishAction("1:"+round+":0",JSON.stringify({action:"reply",state:row.delivery,result})))throw Error("delivery_receipt");
     if(round===1){
       if((await io.settleEvent({op:"resolve",id:"telegram:"+id})).status!=="resolved")throw Error("work_resolution");
       return {continuation:true,continuationReason:"external_budget"};
     }
     return {code:"acted",lifecycle:true};
   }
   if(job.sequence===1&&job.segment.index===1){
     const [message]=job.messages;
     if(mode==="rejected_reply"){
       const actions=[{action:"reply",event_id:message.inputId,text:"fixture reply"}];
       const visible=job.messages.map(event=>event.inputId);
       if(!await io.beginDecision(1,"gemini",actions,visible,[],{again:false})||
          !await io.beginAction("1:1:0")||!await io.finishAction("1:1:0",JSON.stringify({
            action:"reply",state:"rejected",error:"reply_event_required",result:{error:"reply_event_required"}
          })))throw Error("rejected_reply");
       await this.ctx.storage.put("fixture-segments",state);
       return {code:"execution_error",lifecycle:true};
     }
     const actions=[{action:"history",limit:1},{action:"send",text:"never replay this"},{action:"remember",text:"next exact action"}];
     if(!await io.beginDecision(1,"cloudflare",actions,[message.inputId],[message.inputId],
       {again:false,workingNote:original}))throw Error("accepted");
     if(!await io.beginAction("1:1:0")||!await io.finishAction("1:1:0",JSON.stringify({
       action:"history",state:"confirmed",result:{ok:true}
     })))throw Error("first");
     const progress={counter:1,outcomes:[["a".repeat(64),"b".repeat(64)]]};
     if(!await io.checkpoint(JSON.stringify({completedIteration:0,progress,workingNote:original})))throw Error("checkpoint");
     if(mode==="watchdog"||mode==="abort"){
       if(!await io.beginAction("1:1:1"))throw Error("in_flight");
       await io.runtime({op:"set",retryMs:mode==="abort"?1000:450});
     }
     await this.ctx.storage.put("fixture-segments",state);
     await new Promise(resolve=>{this.releaseFirst=resolve;});
     if(mode==="abort"){
       await this.ctx.storage.sync();
       this.ctx.abort("fixture-abort");
     }
     if(mode==="watchdog"){
       const stale=await io.finishAction("1:1:1",JSON.stringify({action:"send",state:"confirmed"}));
       await this.ctx.storage.put("fixture-stale",stale);
       return {code:"acted"};
     }
     if(mode==="quota")return {continuation:true,continuationReason:"provider_budget",resumeAt:(Math.floor(Date.now()/86400000)+1)*86400000};
     return {continuation:true,continuationReason:"external_budget",segmentUsage:{external:12}};
   }
   if(job.sequence===1){
     const plan=job.resume.pendingPlan;
     row.progress=job.resume.progress.counter;
     row.hasNote=job.workingNote===original;
     row.states=plan.dispatched.map(action=>action.state);
     row.steps=plan.steps.map(step=>step.index);
     for(const {index,action} of plan.steps){
       if(!await io.beginAction("1:1:"+index)||!await io.finishAction("1:1:"+index,JSON.stringify({
         action:action.action,state:"confirmed",result:{ok:true}
       })))throw Error("resume");
     }
     // This normal fixture has finished the original task. Its independently
     // arriving input has not been presented to the accepted plan yet.
     if(mode==="yield"&&(await io.settleEvent({op:"resolve",id:state[0].incoming[0]})).status!=="resolved")
       throw Error("completed_intent");
   }else{
     row.hasNote=job.workingNote===original;
     row.priorFingerprints=job.previousProgress?.outcomes?.length;
     row.hasPrivateCheckpointField=Object.hasOwn(job.previousProgress??{},"counter");
     const visible=job.messages.map(message=>message.inputId);
     if(!await io.beginDecision(1,"cloudflare",[],visible,visible,{again:false}))throw Error("next");
   }
   await this.ctx.storage.put("fixture-segments",state);
   await io.traceEvent("stop",{reason:"fixture"});
   if(job.sequence===1)this.releaseFirst?.();
   return {code:job.sequence===1?"acted":"no_action",lifecycle:true,quietInputIds:job.sequence===1?[]:row.incoming};
 }
 fixtureStale(){return this.ctx.storage.get("fixture-stale");}
}

export default worker;
