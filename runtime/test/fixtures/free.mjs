import worker,{FirstDemo,telegram,infer,event} from "../../src/free_host.mjs";
// Minimal snapshot from the original schema, used only to exercise continuity.
function initialState(now){
 return {version:1,mode:"new",nextAt:null,sequence:0,pending:null,queue:[],seen:[],
   daily:{date:new Date(now).toISOString().slice(0,10),wakes:0,cloudflare:0,gemini:0,ingress:0},
   routeProbes:{},memoryWrites:0,replyAttempts:0,replies:0,wakes:0,wakeDays:[],outcomes:{},
   lastOutcome:null,lastWake:null,lastRoute:null};
}
export class Fixture extends FirstDemo{
 constructor(ctx,env){
   let n=0;
   super(ctx,{FREE_CLOUDFLARE_VERIFIED:"yes",...env,OWNER_RETURN:{assist:async(id,op,url,github)=>{
     if(!github||url!=="https://github.com/login")throw Error("unexpected_address");
     return op==="ready"?{active:true}:{cookies:op==="done",closed:true};
   }},AI:env.AI??{run:async()=>({response:JSON.stringify(++n===1?{
     actions:[{action:"remember",text:"X".repeat(16500)},{action:"reply",text:"a".repeat(4095)+"🌙"},{action:"send",chat_id:"owner",text:"ok"}],again:true
   }:n===2?{actions:[{tool:"sleep",arguments:{minutes:1/600}}]}:{actions:[]})})}});
 }
 async channels(){
  const blocked=await telegram(this.env,"sendMessage",{allow_paid_broadcast:true});
  const media=event({update_id:30,message:{from:{id:42,is_bot:false},chat:{id:42,type:"private"},photo:[{file_id:"sample"}]}},"42");
  const other=event({update_id:31,callback_query:{data:"sample"}},"42");
  const model=await infer({AI:{run:async name=>({response:name})}},"cloudflare","","","@cf/other/model");
  return {blocked:blocked.status,media:media.role,other:other.role,model:model.raw};
 }
 async scheduleFixture(elapsed=0){
  const s=await this.ctx.storage.get("demo-v1-state");
  if(elapsed&&s.lastExecution)s.lastExecution.startedAt=Date.now()-elapsed;
  s.nextAt=Date.now()+80;s.alarmCause="scheduled";
  await this.ctx.storage.put("demo-v1-state",s);
  await this.ctx.storage.setAlarm(s.nextAt);
 }
 async seed(){
  const s=initialState(Date.now());
  s.mode="active";s.wakes=25;s.daily.wakes=25;s.nextAt=Date.now()+60000;
  s.memoryWrites=513;
  await this.ctx.storage.put("demo-v1-state",s);
  await this.ctx.storage.setAlarm(s.nextAt);
 }
}
export default worker;
