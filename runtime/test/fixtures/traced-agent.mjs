import MissLea from "../../src/agent.mjs";
export default class FixtureAgent extends MissLea {
 async wake(job,io){
   if(job.sequence===1){
     const owner=job.messages.find(message=>message.role==="owner");
     const result=await io.experience({id:owner.experienceId});
     if(this.env.MEMORY_DB||result.items?.length!==1||result.items[0].source?.text!=="Hello")throw Error("experience_scope");
     const rejected=await io.memorySql("DELETE FROM experience_stream",[]);
     const rows=await io.memorySql("SELECT id FROM experience_stream WHERE id=?",[owner.experienceId]);
     if(rejected.error!=="read_only_select"||rows[0]?.id!==owner.experienceId)throw Error("experience_read_only");
   }
   if(job.sequence===2){
     const prior=await io.readTrace(26);
     if(!prior?.complete||prior.wake!==26||await io.readTrace(27)!==null)throw Error("trace_scope");
   }
   return super.wake(job,io);
 }
}
