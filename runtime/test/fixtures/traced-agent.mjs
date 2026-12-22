import MissLea from "../../src/agent.mjs";
const pendingPatch={action:"patch",find:"original fixture marker",replacement:"replacement fixture marker".repeat(60)};

export default class FixtureAgent extends MissLea {
 async wake(job,io){
   if(job.sequence===1){
     const snapshot=await io.cognitiveSnapshot();
     if(snapshot?.rows?.find(row=>row.key==="identity")?.value!=="Miss Lea"||
        snapshot.rows.some(row=>row.key==="lastCompletedWake")||snapshot.revision!==snapshot.readRevision)
       throw Error("cognitive_snapshot");
     const observation=await io.observe();
     const fresh=await io.observe(true);
     if(!observation?.cognitiveView||fresh?.cognitiveView?.asOf<observation.cognitiveView.asOf||
        fresh.asOf<observation.asOf||fresh.cognitiveView?.asOf<fresh.asOf)
       throw Error("cognitive_observe");
     const owner=job.messages.find(message=>message.role==="owner");
     const result=await io.experience({id:owner.experienceId});
     if(this.env.MEMORY_DB||result.items?.length!==1||result.items[0].source?.text!=="Hello")throw Error("experience_scope");
     const rejected=await io.memorySql("DELETE FROM experience_stream",[]);
     const rows=await io.memorySql("SELECT id FROM experience_stream WHERE id=?",[owner.experienceId]);
     if(rejected.error!=="read_only_select"||rows.rows[0]?.id!==owner.experienceId)throw Error("experience_read_only");
     if(!await io.beginDecision(1000,"cloudflare",[pendingPatch],[owner.inputId],[]))throw Error("intent_store");
     const current=await io.readEvent({op:"read",id:owner.inputId});
     if(current.eventExact?.text!=="Hello")throw Error("input_scope");
   }
   if(job.sequence===2){
     const snapshot=await io.cognitiveSnapshot();
     const priorWake=snapshot?.rows?.find(row=>row.key==="lastCompletedWake");
     if(!priorWake||JSON.parse(priorWake.value).sequence!==1||priorWake.source!=="receipt")
       throw Error("cognitive_continuity");
     const answered=job.openWork?.find(message=>message.role==="owner");
     if(job.messages.length||answered?.preview!=="Hello"||answered.replyStatus!=="confirmed"||
       answered.workState!=="held")throw Error("answered_input_carry");
     let resultOffset=0,exact="";
     do{
       const {workExact}=await io.executionWork({op:"read",id:"1:1:1",offset:resultOffset});
       exact+=workExact.json;
       resultOffset=workExact.nextOffset;
     }while(resultOffset!==null);
     const stored=JSON.parse(exact);
     if(stored.arguments?.text!=="a".repeat(4095)+"🌙"||stored.result?.sent!==2)throw Error("result_roundtrip");
     const prior=await io.readTrace(26);
     if(!prior?.complete||prior.wake!==26||(await io.readTrace(27))?.complete===true||!(await io.readTrace(28))?.error)throw Error("trace_scope");
     const id="1:1000:0";
     if(job.carry.receipts.some(row=>row.id===id)||await io.beginAction(id))throw Error("intent_scope");
     let offset,encoded="";
     do{
       const {workExact,item}=await io.executionWork({op:"read",id,offset});
       if(item.state!=="superseded")throw Error("orphaned_plan");
       encoded+=workExact.json;
       offset=workExact.nextOffset;
     }while(offset!==null);
     if(JSON.stringify(JSON.parse(encoded).arguments)!==JSON.stringify(pendingPatch))throw Error("intent_roundtrip");
     if((await io.executionWork({op:"close",id})).status!=="closed")throw Error("intent_close");
   }
   return super.wake({...job,privateInferenceRoutes:[...job.privateInferenceRoutes,"custom"]},io);
 }
}
