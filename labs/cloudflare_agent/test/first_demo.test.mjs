import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";

const workerUrl=new URL("../src/first_demo.mjs",import.meta.url);
const source=(await readFile(workerUrl,"utf8"))
  .replace('import { DurableObject } from "cloudflare:workers";',
    'class DurableObject { constructor(ctx,env) {this.ctx=ctx;this.env=env;} }')
  .replace(/from "(\.[^"]+)";/g,(_,path)=>'from "'+new URL(path,workerUrl).href+'";');
const {default:worker,FirstDemo}=await import("data:text/javascript,"+encodeURIComponent(source));
import {MINUTE,LEASE,DAY,nextDay,decision} from "../src/demo_policy.mjs";

const storedKey="demo-v1-state";
const admin="a".repeat(40);
const webhook="b".repeat(40);
function setup(primary='{"action":"none"}') {
  let data=new Map(),alarm=null,transactionTail=Promise.resolve();
  const storage={
    get:async key=>structuredClone(data.get(key)),
    getAlarm:async()=>alarm,
    transaction(f){
      const execute=async()=>{
      const copy=new Map(data);let time=alarm;
      const result=await f({
        get:async key=>structuredClone(copy.get(key)),
        put:async(key,v)=>copy.set(key,structuredClone(v)),
        getAlarm:async()=>time,setAlarm:async value=>{time=value;},deleteAlarm:async()=>{time=null;}
      });
      data=copy;alarm=time;
      return result;
      };
      const next=transactionTail.then(execute);
      transactionTail=next.catch(()=>{});
      return next;
    }
  };
  let calls=0;
  const memories=new Map();
  const DB={prepare(sql){return {bind(...args){return {
    async all(){
      if(!sql.startsWith("SELECT")) throw Error("unexpected SQL");
      return {results:[...memories.values()]};
    },
    async first(){return memories.get(args[0])??null;},
    async run(){
      if(sql.startsWith("INSERT")){
        const cols=["id","schema_version","revision","kind","content","strength","confidence","significance",
          "accessibility","stability","derived_from","created_at","updated_at"];
        memories.set(args[0],Object.fromEntries(cols.map((k,i)=>[k,args[i]])));
        return {success:true};
      }
      if(sql.startsWith("UPDATE")){
        const old=memories.get(args[8]);
        if(old?.revision!==args[9]) return {success:true,meta:{changes:0}};
        memories.set(args[8],{...old,revision:args[0],content:args[1],updated_at:args[7]});
        return {success:true,meta:{changes:1}};
      }
      throw Error("unexpected SQL");
    }
  };}};}};
  const env={FREE_CLOUDFLARE_VERIFIED:"yes",FREE_GEMINI_VERIFIED:"yes",
    AI:{run:async()=>{calls++;return {response:primary};}},MEMORY_DB:DB,
    DEMO_ADMIN_TOKEN:admin,GEMINI_FREE_MODEL:"gemini-3.5-flash-lite",GEMINI_FREE_KEY:"g".repeat(36),
    TELEGRAM_BOT_TOKEN:"123456789:"+"X".repeat(35),TELEGRAM_WEBHOOK_SECRET:webhook,
    TELEGRAM_OWNER_ID:"42"};
  let agent=new FirstDemo({storage},env);
  env.FirstDemo={getByName:()=>agent};
  const restart=()=>{agent=new FirstDemo({storage},env);return agent;};
  return {env,storage,agent,restart,memories,calls:()=>calls,initial:()=>data.get(storedKey),
    change:change=>{const s=data.get(storedKey);change(s);},
    due:()=>{data.get(storedKey).nextAt=Date.now()-1;},alarm:()=>alarm};
}
const call=(env,path,method="GET",headers={},body)=>worker.fetch(new Request("https://demo.test"+path,{
  method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})
}),env);
const credentials={authorization:"Bearer "+admin};
const event=(id=1,from=42,chat=42,type="private")=>({
  update_id:id,message:{from:{id:from,is_bot:false},chat:{id:chat,type},
  date:Math.floor(Date.now()/1000),text:"/demo A synthetic fixture."}
});
const noEgress=()=>{throw Error("unexpected egress");};

test("admin/auth/start, persisted native alarm, no action, pause/resume/terminal stop",async()=>{
  const h=setup();
  assert.equal((await call(h.env,"/status")).status,401);
  const result=await call(h.env,"/start","POST",credentials);
  assert.equal(result.status,200);
  assert.ok(h.alarm()>Date.now());
  await h.agent.alarm();assert.equal(h.calls(),0);
  h.due();await h.restart().alarm();
  assert.equal(h.calls(),1);
  let status=await (await call(h.env,"/status","GET",credentials)).json();
  assert.equal(status.lastOutcome,"no_action");
  assert.equal(status.daily.cloudflare,1);
  assert.equal(status.wakeDays.length,1);
  assert.ok(status.physicalAlarm > Date.now());
  assert.equal((await call(h.env,"/pause","POST",credentials)).status,200);
  assert.equal(h.alarm(),null);
  await h.agent.alarm();assert.equal(h.calls(),1);
  assert.equal((await call(h.env,"/resume","POST",credentials)).status,200);
  assert.equal(h.initial().wakes,1);
  assert.equal((await call(h.env,"/stop","POST",credentials)).status,200);
  assert.equal((await call(h.env,"/resume","POST",credentials)).status,409);
});

test("fail closed if free entitlements not attested",async()=>{
  const h=setup();
  h.env.FREE_GEMINI_VERIFIED="no";
  assert.equal((await call(h.env,"/start","POST",credentials)).status,409);
  assert.equal(h.alarm(),null);
});

test("self-scheduled future wake and renewed UTC accounting",async()=>{
  const h=setup('{"action":"sleep","minutes":25}');
  await h.agent.control("start");
  h.change(s=>{s.daily.date=new Date(Date.now()-DAY).toISOString().slice(0,10);
    s.wakeDays=[s.daily.date];s.daily.wakes=24;});
  h.due();await h.agent.alarm();
  assert.equal(h.initial().daily.wakes,1);
  assert.equal(h.initial().wakeDays.length,2);
  assert.equal(h.initial().lastOutcome,"self_scheduled");
  assert.ok(Math.abs(h.alarm()-Date.now()-25*MINUTE)<2000);
  await h.agent.enqueue({id:1,text:"Synthetic"});
  assert.ok(Math.abs(h.alarm()-Date.now()-25*MINUTE)<2000);
});

test("strict executor and no unsolicited egress",()=>{
  assert.equal(decision('{"action":"reply","text":"Hello"}',null,new Map()),null);
  assert.equal(decision('{"action":"sleep","minutes":1}',null,new Map()),null);
  assert.equal(decision('{"action":"pause","key":"fail"}',null,new Map()),null);
  assert.equal(decision('{"action":"revise","id":"x","revision":1,"text":"edit"}',null,new Map()),null);
  assert.equal(decision('{"action":"external.request","url":"https://example.test"}',null,new Map()),null);
});

test("only owner's direct event is queued, duplicates dropped, outbound once",async t=>{
  const h=setup('{"action":"reply","text":"Fixture result."}');
  await h.agent.control("start");
  const hook={"x-telegram-bot-api-secret-token":webhook};
  assert.equal((await call(h.env,"/telegram","POST",{},event())).status,401);
  for(const e of [event(1,43),event(1,42,41),event(1,42,42,"group")]){
    assert.equal((await call(h.env,"/telegram","POST",hook,e)).status,200);
    assert.equal(h.initial().queue.length,0);
  }
  const sent=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.equal(init.redirect,"manual");
    sent.push({url,body:JSON.parse(init.body)});
    return Response.json({ok:true});
  });
  const e=event();
  assert.equal((await (await call(h.env,"/telegram","POST",hook,e)).json()).accepted,true);
  assert.equal((await (await call(h.env,"/telegram","POST",hook,e)).json()).accepted,false);
  h.due();await h.agent.alarm();await h.restart().alarm();
  assert.equal(sent.length,1);
  assert.match(sent[0].url,/^https:\/\/api\.telegram\.org\//);
  assert.equal(sent[0].body.chat_id,"42");
  assert.equal(h.initial().replies,1);
});

test("interrupted in-flight reply is not replayed",async t=>{
  t.mock.method(globalThis,"fetch",noEgress);
  const h=setup('{"action":"reply","text":"Fixture result."}');
  await h.agent.control("start");
  await h.agent.enqueue({id:99,text:"Synthetic"});
  h.due();
  const job=await h.agent.claim();
  await h.agent.reserve(job.sequence,"reply");
  h.change(s=>{s.pending.expires=Date.now()-LEASE;});
  await h.restart().alarm();
  assert.equal(h.initial().lastOutcome,"interrupted_no_replay");
  assert.equal(h.initial().replyAttempts,1);
  assert.equal(h.initial().replies,0);
  assert.equal(h.initial().queue.length,0);
  assert.ok(h.alarm()>Date.now());
});

test("invalid primary response falls back, two quota failures defer",async t=>{
  const h=setup("not JSON");
  let quota=false,requests=0;
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    requests++;assert.match(url,/^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(init.redirect,"manual");
    assert.equal(JSON.parse(init.body).generationConfig.maxOutputTokens,384);
    if(quota) return new Response(null,{status:429});
    return Response.json({candidates:[{content:{parts:[{text:'{"action":"none"}'}]}}]});
  });
  await h.agent.control("start");h.due();await h.agent.alarm();
  assert.equal(h.initial().lastRoute,"gemini");
  assert.equal(h.initial().lastOutcome,"no_action");
  quota=true;
  h.env.AI.run=async()=>{throw Object.assign(Error("quota"),{status:429});};
  h.due();await h.agent.alarm();
  assert.equal(h.initial().lastOutcome,"quota_deferred");
  assert.equal(h.alarm(),nextDay(Date.now())+MINUTE);
  assert.equal(requests,2);
});

test("D1-backed memory can be written, retained, revised and retrieved after restart",async()=>{
  const h=setup('{"action":"remember","text":"A synthetic orange fixture."}');
  await h.agent.control("start");h.due();await h.agent.alarm();
  assert.equal(h.memories.size,1);
  const id=[...h.memories.keys()][0];
  h.env.AI.run=async(_model,payload)=>{
    const context=JSON.parse(payload.messages[1].content);
    assert.equal(context.retained[0].content,"A synthetic orange fixture.");
    assert.equal(context.retained[0].id,id);
    return {response:JSON.stringify({action:"revise",id,revision:1,text:"New synthetic blue fixture."})};
  };
  h.due();await h.restart().alarm();
  assert.equal(h.memories.get(id).revision,2);
  assert.equal(h.memories.get(id).content,"New synthetic blue fixture.");
  h.env.AI.run=async(_model,payload)=>{
    const context=JSON.parse(payload.messages[1].content);
    assert.equal(context.retained[0].content,"New synthetic blue fixture.");
    return {response:'{"action":"none"}'};
  };
  h.due();await h.restart().alarm();
  assert.equal(h.initial().lastOutcome,"no_action");
});

test("explicit transport check runs on same scheduled object without inference",async t=>{
  const h=setup();
  const hook={"x-telegram-bot-api-secret-token":webhook};
  await h.agent.control("start");
  const e=event(17);
  e.message.text="Ordinary chat is never forwarded";
  await call(h.env,"/telegram","POST",hook,e);
  assert.equal(h.initial().queue.length,0);
  e.message.text="/demo-ping";
  const messages=[];
  t.mock.method(globalThis,"fetch",async(_url,init)=>{
    messages.push(JSON.parse(init.body));
    return Response.json({ok:true});
  });
  await call(h.env,"/telegram","POST",hook,e);
  await call(h.env,"/telegram","POST",hook,e);
  h.due();await h.agent.alarm();
  assert.equal(messages.length,1);
  assert.equal(messages[0].chat_id,"42");
  assert.equal(h.calls(),0);
});

test("fails closed on unallowlisted key model despite positive provider flag",async()=>{
  const h=setup();
  h.env.GEMINI_FREE_MODEL="gemini-model-not-allowed";
  assert.equal((await call(h.env,"/start","POST",credentials)).status,409);
  assert.equal(h.alarm(),null);
});

test("recovery rearms a missing native alarm without resetting the state",async()=>{
  const h=setup();
  await h.agent.control("start");
  h.due();await h.agent.alarm();
  await h.storage.transaction(t=>t.deleteAlarm());
  const receipt=await h.restart().status();
  assert.equal(receipt.status,"blocked");
  assert.equal(receipt.issue,"alarm_missing_or_stale");
  assert.equal((await h.restart().control("resume")).mode,"active");
  assert.equal(h.initial().wakes,1);
  assert.ok(h.alarm() > Date.now());
});

test("pre-start provider probes are authenticated, bounded and do not execute decisions",async t=>{
  const h=setup();
  let sends=0;
  h.env.AI.run=async(_model,input)=>{
    assert.equal(input.max_completion_tokens,384);
    assert.match(input.messages[1].content,/controlled_adapter_check/);
    return {choices:[{message:{content:'{"action":"sleep","minutes":15}'}}]};
  };
  t.mock.method(globalThis,"fetch",async(url,input)=>{
    assert.match(url,/gemini-3.5-flash-lite:generateContent$/);
    assert.match(input.body,/controlled_adapter_check/);
    assert.equal(JSON.parse(input.body).generationConfig.thinkingConfig.thinkingLevel,"MINIMAL");
    sends++;
    return Response.json({candidates:[{content:{parts:[{text:'{"action":"sleep","minutes":15}'}]}}]});
  });
  assert.equal((await call(h.env,"/probe/cloudflare","POST")).status,401);
  for(const route of ["cloudflare","gemini"]){
    const called=await call(h.env,"/probe/"+route,"POST",credentials);
    assert.equal((await called.json()).result,"pass");
    assert.equal((await call(h.env,"/probe/"+route,"POST",credentials)).status,409);
  }
  const status=await h.restart().status();
  assert.equal(status.routeProbes.cloudflare.result,"pass");
  assert.equal(status.routeProbes.gemini.result,"pass");
  assert.equal(status.routeProbes.gemini.upstreamHttp,200);
  assert.equal(status.routeProbes.gemini.upstreamDetail,"received");
  assert.equal(status.daily.cloudflare,1);
  assert.equal(status.daily.gemini,1);
  assert.equal(h.alarm(),null);
  assert.equal(sends,1);
  await h.agent.control("start");
  assert.equal((await call(h.env,"/probe/gemini","POST",credentials)).status,409);
});

test("agent-selected pause, owner pause and missing integration are distinct states",async()=>{
  const agentPaused=setup('{"action":"pause"}');
  await agentPaused.agent.control("start");agentPaused.due();
  await agentPaused.agent.alarm();
  assert.equal((await agentPaused.agent.status()).mode,"agent_paused");
  assert.equal(agentPaused.alarm(),null);
  await agentPaused.agent.control("pause");
  assert.equal((await agentPaused.agent.status()).mode,"paused");
  const blocked=setup();
  await blocked.agent.control("start");blocked.due();
  delete blocked.env.GEMINI_FREE_KEY;
  await blocked.agent.alarm();
  assert.equal((await blocked.agent.status()).mode,"blocked");
  assert.equal((await blocked.agent.status()).lastOutcome,"binding_missing");
});

test("deploy provenance returns only validated source SHA",async()=>{
  const h=setup();
  h.env.DEMO_SOURCE_SHA="secret-like-invalid-input";
  assert.deepEqual(await (await call(h.env,"/health")).json(),{
    demo:"first-goal-free-v1",sourceSha:null
  });
  const sha="0123456789".repeat(4);
  h.env.DEMO_SOURCE_SHA=sha;
  assert.equal((await (await call(h.env,"/health")).json()).sourceSha,sha);
  assert.equal((await h.agent.status()).sourceSha,sha);
});

test("restart and simultaneous alarms cannot claim two leases or reuse a sequence",async()=>{
  const h=setup();
  await h.agent.control("start");h.due();
  const first=h.agent;
  const second=h.restart();
  const [a,b]=await Promise.all([first.claim(),second.claim()]);
  const claim=a??b;
  assert.ok(claim);
  assert.equal([a,b].filter(Boolean).length,1);
  assert.equal(h.initial().wakes,1);
  h.change(s=>{s.pending.expires=Date.now()-LEASE;});
  assert.equal(await second.claim(),null);
  assert.equal(await first.reserve(claim.sequence,"reply"),false);
  h.due();
  const next=await second.claim();
  assert.equal(next.sequence,claim.sequence+1);
  assert.equal(await first.reserve(claim.sequence,"reply"),false);
  assert.equal(await second.finish(next.sequence,"no_action"),true);
  h.change(s=>{s.sequence=Number.MAX_SAFE_INTEGER;});
  h.due();assert.equal(await second.claim(),null);
  assert.equal((await second.status()).lastOutcome,"counter_ceiling");
  assert.equal((await second.status()).mode,"blocked");
  assert.equal(h.alarm(),null);
});

test("Gemini probe persists only fixed upstream diagnostics, never response or error text",async t=>{
  const scenarios=[
    [()=>new Response("provider body is not disclosed",{status:400}),"unavailable",400,"http_error"],
    [()=>new Response("provider body is not disclosed",{status:403}),"unavailable",403,"http_error"],
    [()=>new Response("provider body is not disclosed",{status:429}),"quota",429,"http_error"],
    [()=>new Response("provider body is not disclosed",{status:200}),"unavailable",200,"invalid_response"],
    [()=>Response.json({candidates:[{content:{parts:[{text:'{"action":"none"}'}]}}]}),
      "invalid_fixture_decision",200,"received"],
    [()=>{throw new DOMException("private detail","TimeoutError");},"unavailable",null,"timeout"],
    [()=>{throw new Error("private detail");},"unavailable",null,"transport_failed"]
  ];
  let upstream;
  t.mock.method(globalThis,"fetch",async()=>upstream());
  for(const [respond,expected,http,detail] of scenarios) {
    const h=setup();
    upstream=respond;
    const receipt=await (await call(h.env,"/probe/gemini","POST",credentials)).json();
    assert.equal(receipt.result,expected);
    assert.equal(receipt.upstreamHttp,http);
    assert.equal(receipt.upstreamDetail,detail);
    assert.equal((await h.restart().status()).routeProbes.gemini.upstreamHttp,http);
    assert.doesNotMatch(JSON.stringify(receipt),/private detail|not disclosed/);
    if(http===null) {
      const retried=await call(h.env,"/probe/gemini","POST",credentials);
      assert.equal(retried.status,200);
      assert.equal((await retried.json()).upstreamDetail,detail);
    }
    assert.equal((await call(h.env,"/probe/gemini","POST",credentials)).status,409);
    assert.equal(h.initial().daily.gemini,http===null?2:1);
    assert.equal(h.alarm(),null);
  }
});
test("fixed Gemini and Telegram transport rejects redirects without sending a second request",async t=>{
  const rejected=[];
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.equal(init.redirect,"manual");
    assert.equal(init.method,"POST");
    assert.ok(init.signal instanceof AbortSignal);
    rejected.push(new URL(url).hostname);
    return new Response("not parsed",{status:302,headers:{location:"https://must-not-be-contacted.test/"}});
  });
  const probe=setup();
  const receipt=await (await call(probe.env,"/probe/gemini","POST",credentials)).json();
  assert.equal(receipt.result,"unavailable");
  assert.equal(receipt.upstreamHttp,302);
  assert.equal(receipt.upstreamDetail,"http_error");

  const telegram=setup();
  await telegram.agent.control("start");
  const e=event(12);e.message.text="/demo-ping";
  await call(telegram.env,"/telegram","POST",{"x-telegram-bot-api-secret-token":webhook},e);
  telegram.due();await telegram.agent.alarm();
  assert.equal(telegram.initial().lastOutcome,"reply_not_confirmed");
  assert.equal(telegram.initial().replies,0);
  assert.equal(telegram.initial().replyAttempts,1);
  assert.deepEqual(rejected,["generativelanguage.googleapis.com","api.telegram.org"]);
});

test("operator is optional, accepts no arbitrary authority, retains only fixed results",async()=>{
 const h=setup('{"action":"operator","op":"verify"}');
 const ops=[];
 h.env.OPERATOR={async fetch(url,init){
   const data=JSON.parse(init.body);
   ops.push(data.op);
   assert.equal(url,"https://operator.internal/invoke");
   assert.equal(init.body.includes("fixture"),false);
   return Response.json(data.op==="context"?{result:"ready",session:true,attached:["github"],available:["github"],
     plan:{first:"cloudflare",budget:256},program:[["always","cloudflare",256]]}:{result:"private detail",token:"not disclosed"});
 }};
 assert.equal((await call(h.env,"/operator-check/open","POST")).status,401);
 await call(h.env,"/start","POST",credentials);
 h.due();await h.restart().alarm();
 assert.deepEqual(ops,["context","verify"]);
 assert.deepEqual(h.initial().operatorReceipt,{op:"verify",result:"unavailable"});
 assert.ok(h.alarm()>Date.now());
 assert.doesNotMatch(JSON.stringify(h.initial()),/private detail|not disclosed/);
 for(const d of [{op:"open",url:"test"},{op:"deploy"},{op:"publish",program:[["always","bad",256]]},
   {op:"inspect",service:"https://other"},{op:"revoke",token:"x"}])
   assert.equal(decision(JSON.stringify({action:"operator",...d}),null,new Map()),null);
});
test("private service outage preserves ordinary sleep and model choice",async()=>{
 const h=setup();
 h.env.OPERATOR={fetch:async()=>{throw Error("offline");}};
 await call(h.env,"/start","POST",credentials);
 h.due();await h.restart().alarm();
 assert.equal(h.initial().lastOutcome,"no_action");assert.ok(h.alarm()>Date.now());
});
