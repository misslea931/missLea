import MissLea from "../../src/agent.mjs";
export default class FixtureAgent extends MissLea {
 async wake(job,io){
   if(job.sequence===2){
     const prior=await io.readTrace(26);
     if(!prior?.complete||prior.wake!==26||await io.readTrace(27)!==null)throw Error("trace_scope");
   }
   return super.wake(job,io);
 }
}
