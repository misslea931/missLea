
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import test from "node:test";
import {mkdtemp,mkdtempDisposable,readFile,rmdir,unlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {build} from "esbuild";
import {migrate} from "./fixtures/migrations.mjs";
import {astraModel,historicalSubscriptionInput,localAstraWake,localSubscriptionCall,subscriptionEvidence} from "../src/astra-route.mjs";
import {createLocalAstra} from "../local-astra/component.mjs";
import {listModels,requestDecision} from "../local-astra/responses.mjs";
import {scopes,signIn} from "../local-astra/oauth.mjs";
import {openWindowsProfile,protectWindows} from "../local-astra/profile.mjs";
import {bindLocalAstra} from "../local-astra/windows.mjs";

const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const keys=[{...publicKey.export({format:"jwk"}),kid:"fixture",alg:"RS256",use:"sig"}];
const clientId="fixture-issued-client";
const hostId="urn:uuid:0e12d3dd-40f3-4f56-a200-b4ee324f09cd";
function tokens(nonce, subject="owner"){
 const encoded=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
 const iat=Math.floor(Date.now()/1000);
 const data=encoded({alg:"RS256",kid:"fixture"})+"."+encoded({iss:"https://auth.openai.com",aud:clientId,
   iat,exp:iat+3600,sub:subject,nonce});
 const token=data+"."+sign("RSA-SHA256",Buffer.from(data),privateKey).toString("base64url");
 return {id_token:token,scope:scopes.join(" "),access_token:"test-access",refresh_token:"test-refresh-rotated",
   expires_in:3600,token_type:"Bearer"};
}
const request={mode:"foreground",system:"Synthetic fixture",context:'Return {"actions":[]}'};
function profile(){
 return {value:{session:{clientId,subject:"owner",scopes,accessToken:"test-previous",refreshToken:"test-refresh",
   refreshAt:Date.now()+60_000,expiresAt:Date.now()+3600_000}, billing:{clientId,creditsDisabled:true,appLimitBelow100:true},
   modes:["foreground","wake","dreaming"]},
   async save(next){this.value=next(this.value);}};
}
function completed(model=astraModel){
 return {type:"response.completed",response:{status:"completed",model,output:[
   {type:"message",role:"assistant",content:[{type:"output_text",text:'{"actions":[]}'}]}],
   usage:{total_tokens:12}}};
}
function stream(events){
 const bytes=Buffer.from(events.map(event=>"event: "+event.type+"\r\ndata: "+JSON.stringify(event)+"\r\n\r\n").join(""));
 return new Response(new ReadableStream({start(controller){
   for(let i=0;i<bytes.length;i+=7)controller.enqueue(bytes.subarray(i,i+7));
   controller.close();
 }}),{headers:{"Content-Type":"text/event-stream","x-request-id":"req_fixture"}});
}
const catalog=()=>Response.json({models:[{slug:astraModel,visibility:"list",supported_reasoning_levels:[{effort:"xhigh"}]}]});

test("loopback SIWC proves PKCE, issued client, state, nonce and signed identity",async()=>{
 let pending;
 const session=await signIn(hostId,undefined,{
   async browse(url){
     pending=url.searchParams;
     assert.equal(url.origin,"https://auth.openai.com");
     assert.equal(pending.get("client_id"),"dynamic_agent_client");
     assert.equal(pending.get("agent_name_hint"),"Miss Lea");
     const callback=new URL(pending.get("redirect_uri"));
     callback.search=new URLSearchParams({state:"wrong",code:"one-time",client_id:clientId});
     assert.equal((await fetch(callback)).status,400);
     callback.searchParams.set("state",pending.get("state"));
     assert.equal((await fetch(callback)).status,200);
   },
   async fetcher(url,options){
     if(url.endsWith("/jwks.json"))return Response.json({keys});
     assert.match(url,/auth\.openai\.com\/api\/accounts\/oauth\/token$/);
     assert.equal(options.redirect,"error");
     assert.equal(options.body.get("client_id"),clientId);
     assert.equal(options.body.get("redirect_uri"),pending.get("redirect_uri"));
     assert.equal(createHash("sha256").update(options.body.get("code_verifier")).digest("base64url"),pending.get("code_challenge"));
     return Response.json(tokens(pending.get("nonce")));
   }
 });
 assert.equal(session.subject,"owner");
 assert.equal(session.clientId,clientId);
 assert.equal(session.refreshToken,"test-refresh-rotated");
});

test("Windows DPAPI round trip under the current user", {skip:process.platform!=="win32"},async()=>{
 const plaintext=Buffer.from("synthetic OAuth profile");
 const ciphertext=await protectWindows("protect",plaintext);
 assert.notDeepEqual(ciphertext,plaintext);
 assert.deepEqual(await protectWindows("unprotect",ciphertext),plaintext);
});

test("Windows profile is exclusive and recovery state survives closing and reopening", {skip:process.platform!=="win32"},async()=>{
 const parent=await mkdtemp(join(tmpdir(),"misslea-astra-fixture-"));
 const previous=process.env.LOCALAPPDATA;
 process.env.LOCALAPPDATA=parent;
 const location=join(parent,"MissLeaAstra");
 const file=join(location,"profile.dpapi");
 let store;
 try {
   store=await openWindowsProfile();
   await assert.rejects(openWindowsProfile(),{code:"profile_in_use"});
   const pause={reason:"fixture-quota",status:429,retryAt:Date.now()+60_000};
   await store.save(current=>({...current,pause}));
   const hostId=store.value.hostId;
   assert.equal((await readFile(file)).includes(Buffer.from("fixture-quota")),false);
   await store.close();
   store=await openWindowsProfile();
   assert.equal(store.value.hostId,hostId);
   assert.deepEqual(store.value.pause,pause);
 }finally{
   await store?.close().catch(()=>{});
   if(previous===undefined)delete process.env.LOCALAPPDATA;
   else process.env.LOCALAPPDATA=previous;
   await unlink(file).catch(()=>{});
   await rmdir(location).catch(()=>{});
   await rmdir(parent);
 }
});

test("refresh is serialized, rotates durably, and clears terminally revoked grants",async()=>{
 const state=profile();
 state.value.session.refreshAt=0;
 let refreshes=0;
 const provider=createLocalAstra(state,{fetcher:async(url,options)=>{
   if(url.endsWith("/jwks.json"))return Response.json({keys});
   assert.equal(options.body.get("grant_type"),"refresh_token");
   assert.equal(options.body.get("scope"),null);
   assert.equal(options.body.get("client_id"),clientId);
   if(++refreshes===1){
     assert.equal(options.body.get("refresh_token"),"test-refresh");
     return Response.json(tokens());
   }
   assert.equal(options.body.get("refresh_token"),"test-refresh-rotated");
   return Response.json({error:"invalid_grant"},{status:400});
 }});
 await Promise.all([provider.refresh(),provider.refresh(),provider.refresh()]);
 assert.equal(refreshes,1);
 assert.equal(state.value.session.refreshToken,"test-refresh-rotated");
 state.value.session.refreshAt=0;
 await provider.refresh();
 assert.equal(state.value.session.clientId,clientId);
 assert.equal(state.value.session.refreshToken,undefined);
 assert.equal(state.value.billing,null);
 await assert.rejects(provider.complete(request),{code:"astra_local_permission_required"});
});

test("a rejected access token can renew before the next permitted job",async()=>{
 const state=profile();
 let requests=0,refreshes=0,time=Date.now();
 const provider=createLocalAstra(state,{now:()=>time,fetcher:async(url,options)=>{
   if(url.endsWith("/jwks.json"))return Response.json({keys});
   if(url.endsWith("/oauth/token")){
     refreshes++;
     return Response.json(tokens());
   }
   if(url.endsWith("/models"))return catalog();
   if(++requests===1)return Response.json({error:{code:"subscription_sharing_invalid_user"}},{status:401});
   assert.equal(options.headers.Authorization,"Bearer test-access");
   return stream([completed()]);
 }});
 await assert.rejects(provider.complete(request),{status:503,code:"subscription_sharing_invalid_user"});
 assert.equal(requests,1);
 assert.equal(refreshes,0);
 time=state.value.pause.retryAt+1;
 const result=await provider.complete(request);
 assert.equal(result.model,astraModel);
 assert.equal(refreshes,1);
 assert.equal(requests,2);
 assert.equal(state.value.pause,null);
});

test("quota pause survives a recreated component, probes once and reopens after a matching completion",async()=>{
 const state=profile();
 let attempts=0,now=Date.now();
 const fetcher=async(url, options)=>{
   assert.equal(options.redirect,"error");
   assert.equal(options.headers.Authorization,"Bearer test-previous");
   if(url.endsWith("/models"))return catalog();
   assert.equal(url,"https://api.openai.com/v1/responses");
   const body=JSON.parse(options.body);
   assert.deepEqual(body,{model:astraModel,reasoning:{effort:"xhigh"},instructions:request.system,
     input:[{role:"user",content:request.context}],store:false,stream:true});
   if(++attempts===1)return Response.json({error:{code:"subscription_sharing_usage_limit_exceeded"}},{status:429});
   return stream([completed()]);
 };
 const provider=createLocalAstra(state,{fetcher,now:()=>now});
 await assert.rejects(provider.complete(request),{status:429});
 const next=state.value.pause.retryAt;
 const resumed=createLocalAstra(state,{fetcher,now:()=>now});
 await assert.rejects(resumed.complete(request),{status:429,retryAt:next});
 assert.equal(attempts,1);
 now=next+1;
 state.value.session.expiresAt=now+3600_000;
 state.value.session.refreshAt=now+1000;
 const [result,second]=await Promise.allSettled([resumed.complete(request),resumed.complete({...request,mode:"dreaming"})]);
 assert.equal(result.value.model,astraModel);
 assert.equal(result.value.raw,'{"actions":[]}');
 assert.equal(second.value.model,astraModel);
 assert.equal(attempts,3);
 assert.equal(state.value.pause,null);
});

test("SIWC catalog accepts extended model metadata without treating display visibility as authority",async()=>{
 const result=await listModels("fixture-token",async()=>Response.json({models:[
   {slug:"hidden-fixture",visibility:"hidden"},
   {slug:astraModel,visibility:"list",metadata:"x".repeat(300_000)}
 ]}));
 assert.deepEqual(result,["hidden-fixture",astraModel]);
});

test("SIWC validates completed SSE without a media-type header and rejects unrelated formats",async()=>{
 const good=stream([completed()]);
 const result=await requestDecision("fixture-token",request,{fetcher:async()=>new Response(good.body)});
 assert.equal(result.model,astraModel);
 await assert.rejects(requestDecision("fixture-token",request,{fetcher:async()=>new Response(
   '<!doctype html>\n\ndata: '+JSON.stringify(completed())+'\n\n')}),{code:"malformed_sse"});
});

test("unapproved modes, incomplete streams, and a model substitution fail closed",async()=>{
 const state=profile();
 state.value.modes=["wake"];
 let calls=0;
 let outcome=stream([{type:"response.output_text.delta",delta:'{"actions":[]}'}]);
 const fetcher=async url=>{
   calls++;
   return url.endsWith("/models")?catalog():outcome;
 };
 const provider=createLocalAstra(state,{fetcher});
 await assert.rejects(provider.complete(request),{status:403});
 assert.equal(calls,0);
 await assert.rejects(provider.complete({...request,mode:"wake"}),{code:"incomplete_sse"});
 outcome=stream([completed("gpt-6-luna")]);
 state.value.pause=null;
 await assert.rejects(provider.complete({...request,mode:"wake"}),{code:"unexpected_completed_model_or_status"});
 assert.equal(state.value.pause.requiresReview,true);
});

test("the Windows launcher binds the Responses component into a loopback Workerd host",async t=>{
 const require=createRequire(import.meta.url);
 const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
 const state=profile();
 let requests=0;
 const provider=createLocalAstra(state,{fetcher:async url=>{
   if(url.endsWith("/models"))return catalog();
   requests++;
   return stream([completed()]);
 }});
 const json=JSON.stringify(request);
 const options=bindLocalAstra({workers:[{name:"host",modules:true,cf:false,compatibilityDate:"2026-11-16",
   script:"export default {fetch(req,env){return env.LOCAL_ASTRA.fetch('http://misslea-astra.internal/decision',"+
     "{method:'POST',body:"+JSON.stringify(json)+"})}}"}]}, "host",provider);
 const runtime=new Miniflare(convertV4MiniflareOptions(options));
 t.after(()=>runtime.dispose());
 assert.equal((await runtime.ready).hostname,"127.0.0.1");
 state.value.billing.creditsDisabled=false;
 const accepted=await runtime.dispatchFetch("https://local/fixture");
 assert.equal(accepted.status,200);
 assert.equal((await accepted.json()).model,astraModel);
 state.value.billing={clientId,creditsDisabled:true,appLimitBelow100:false};
 assert.equal((await runtime.dispatchFetch("https://local/fixture")).status,200);
 state.value.billing={clientId,creditsDisabled:false,appLimitBelow100:false};
 assert.equal((await runtime.dispatchFetch("https://local/fixture")).status,200);
 state.value.modes=[];
 const denied=await runtime.dispatchFetch("https://local/fixture");
 assert.equal(denied.status,403);
 assert.equal(requests,3);
});

test("only owner foreground and autonomous wakes retain local authority across continuations",()=>{
 const owner={id:10,inputId:"telegram:10",role:"owner",update:{message:{chat:{type:"private",id:2},from:{id:2,is_bot:false}}}};
 const peer={...owner,id:11,inputId:"telegram:11",role:"telegram"};
 const Mode=(cause,messages,extra={})=>localAstraWake({cause,messages,claimed:messages,ownerId:2,scope:messages[0]?.inputId??"background",...extra});
 assert.equal(Mode("telegram_reactive",[owner],{triggerIds:[owner.inputId],claimed:[owner,peer]}),"foreground");
 assert.equal(Mode("telegram_reactive",[owner],{triggerIds:[peer.inputId]}),null);
 assert.equal(Mode("scheduled",[]),"wake");
 assert.equal(Mode("continuation",[],{previousMode:"wake"}),"wake");
 assert.equal(Mode("continuation",[],{previousMode:"wake",claimed:[peer]}),null);
 assert.equal(Mode("continuation",[]),null);
 assert.equal(Mode("continuation",[owner],{previousMode:"foreground"}),"foreground");
 assert.equal(Mode("continuation",[peer],{previousMode:"foreground"}),null);
 assert.equal(Mode("external_reactive",[owner]),null);
 assert.equal(Mode("agent_schedule",[]),null);
 assert.equal(Mode("agent_schedule",[],{authorizedSchedule:true}),"wake");
 assert.equal(Mode("agent_schedule",[peer],{authorizedSchedule:true}),null);
});

test("only exact direct-owner history and verified public source can become consultation data",async()=>{
 const update_id=17,text="Original direct owner text",ownerId=42;
 const message={chat:{id:ownerId,type:"private"},from:{id:ownerId,is_bot:false}};
 const row={update_id,role:"owner",providerRestricted:0,text,payload:JSON.stringify({update_id,message,_dialogTextField:"text"})};
 const owner=historicalSubscriptionInput(row,ownerId);
 assert.equal(owner.update.message.text,text);
 const invalid=[{...row,providerRestricted:1},{...row,role:"lea"},{...row,payload:JSON.stringify({update_id,message:{...message,quote:{text:"Protected quote"}},_dialogTextField:"text"})},
   {...row,payload:JSON.stringify({update_id,message:{...message,forward_origin:{type:"hidden_user"}},_dialogTextField:"text"})},
   {...row,payload:JSON.stringify({message:{from:{id:ownerId}}})}];
 assert.ok(invalid.every(item=>historicalSubscriptionInput(item,ownerId)===null));
 const sha="a".repeat(40),calls=[];
 const fetcher=async(url,options)=>{calls.push(url);assert.equal(options.redirect,"manual");return new Response("public source fixture");};
 const data=await subscriptionEvidence({sourceIds:[owner.inputId],path:"runtime/src/agent.mjs"},[owner],ownerId,sha,fetcher);
 assert.deepEqual(JSON.parse(data.context),{ownerInputs:[{inputId:owner.inputId,text}],architecture:{path:"runtime/src/agent.mjs",sha,
   offset:0,nextOffset:null,text:"public source fixture"}});
 assert.deepEqual(calls,[`https://raw.githubusercontent.com/misslea931/missLea/${sha}/runtime/src/agent.mjs`]);
 assert.equal(await subscriptionEvidence({path:"runtime/src/../private"},[owner],ownerId,sha,fetcher),null);
 assert.equal(await subscriptionEvidence({sourceIds:["telegram:999"]},[owner],ownerId,sha,fetcher),null);
 assert.equal(await subscriptionEvidence({path:"runtime/src/agent.mjs"},[owner],ownerId,"unknown",fetcher),null);
 assert.equal(calls.length,1);
});

test("the account catalog admits individually selected fixed efforts, without delegating unsupported modes",async()=>{
 const state=profile();
 const outgoing=[];
 const model="gpt-6-luna",effort="max";
 const provider=createLocalAstra(state,{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return Response.json({models:[{visibility:"list",slug:model,
     default_reasoning_level:"medium",supported_reasoning_levels:[{effort:"medium"},{effort},{effort:"ultra"},{effort:"persistent"}]}]});
   const body=JSON.parse(options.body);outgoing.push(body);
   const response=completed(model);
   response.response.reasoning={effort:body.reasoning.effort};
   return stream([response]);
 }});
 const env={LOCAL_ASTRA_CONTEXT:"owner-local",LOCAL_ASTRA:{fetch:(url,init)=>provider.binding(new Request(url,init))}};
 const choices=await localSubscriptionCall(env,"wake",{model:"list"});
 assert.deepEqual(choices.data.models,[{model,defaultEffort:"medium",efforts:["medium",effort],
   advertisedEfforts:["medium",effort,"ultra","persistent"]}]);
 const result=await localSubscriptionCall(env,"wake",{system:request.system,context:request.context,model,effort});
 assert.equal(result.model,model);
 assert.equal(result.effortConfirmed,true);
 const absent=await localSubscriptionCall(env,"wake",{system:request.system,context:request.context,model,effort:"low"});
 assert.equal(absent.status,422);
 const incompatible=await localSubscriptionCall(env,"wake",{system:request.system,context:request.context,model,effort:"ultra"});
 assert.equal(incompatible.status,400);
 assert.equal(outgoing.length,1);
 assert.equal(outgoing[0].reasoning.effort,effort);
 assert.equal(state.value.pause,null);
 assert.equal((await localSubscriptionCall({},"wake",{model:"list"})).status,403);
});

test("the actual restored Host admits owner evidence and local routines while third-party continuations, restricted derivatives and unknown state stay on free inference",async t=>{
 const require=createRequire(import.meta.url);
 const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
 const script=(await build({entryPoints:[fileURLToPath(new URL("fixtures/subscription.mjs",import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
 const token="local-fixture-token", submitted=[],publicReads=[],sha="a".repeat(40);
 const model="gpt-6-luna",effort="medium";
 const provider=createLocalAstra(profile(),{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return Response.json({models:[{visibility:"list",slug:model,supported_reasoning_levels:[{effort}]}]});
   submitted.push(JSON.parse(options.body));
   return stream([completed(model)]);
 }});
 const options=bindLocalAstra({workers:[{name:"host",modules:true,cf:false,compatibilityDate:"2026-11-16",script,
   bindings:{DEMO_ADMIN_TOKEN:token,TELEGRAM_OWNER_ID:"42",TELEGRAM_WEBHOOK_SECRET:token,TELEGRAM_BOT_TOKEN:"fixture",DEMO_SOURCE_SHA:sha},
   outboundService:async request=>{publicReads.push(request.url);return request.url===`https://raw.githubusercontent.com/misslea931/missLea/${sha}/runtime/src/agent.mjs`?
     new Response("Verified public architecture."):new Response("unavailable",{status:404});},
   d1Databases:{MEMORY_DB:"subscription-fixture"},durableObjects:{FirstDemo:{className:"SubscriptionFixture",useSQLite:true}}
 }]},"host",provider);
 const mf=new Miniflare(convertV4MiniflareOptions(options));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY_DB");
 await migrate(db);
 const space=await mf.getDurableObjectNamespace("FirstDemo");
 const host=space.getByName("first-goal-free-v1");
 await host.seedFresh();
 const post=async(id,sender,text="Synthetic fixture")=>mf.dispatchFetch("https://local/telegram",{method:"POST",headers:{"x-telegram-bot-api-secret-token":token},
   body:JSON.stringify({update_id:id,message:{text,from:{id:sender,is_bot:false},chat:{id:sender,type:"private"}}})});
 const wait=async(n,target=host)=>{
   for(let i=0;i<100;i++){
     const results=await target.results();
     if(results?.length===n&&!(await target.status()).hasInFlight)return results.at(-1);
     await delay(100);
   }
   assert.fail("Local fixture wake did not finish: "+JSON.stringify({results:(await target.results())?.length,status:await target.status()}));
 };
 assert.equal((await (await post(1,42)).json()).accepted,true);
 const owner=await wait(1);
 assert.equal(owner.catalog.data.available,true);
 assert.equal(owner.consultation.raw,'{"actions":[]}');
 assert.ok(owner.free.raw);
 assert.equal(owner.raw.raw,'{"actions":[]}');
 assert.equal(submitted.length,2);
 assert.equal((await (await post(2,43,"third-party-continuation")).json()).accepted,true);
 await wait(4);
 const [,peer,continued,scheduled]=await host.results();
 assert.equal(peer.catalog.data.available,false);
 assert.equal(peer.consultation.status,403);
 assert.ok(peer.free.raw);
 assert.equal(continued.consultation.status,403);
 assert.equal(continued.trigger,"continuation");
 assert.equal(scheduled.trigger,"agent_schedule");
 assert.equal(scheduled.consultation.status,403);
 assert.ok(scheduled.free.raw);
 assert.equal(submitted.length,2);
 assert.equal((await (await post(3,42)).json()).accepted,true);
 const mixed=await wait(5);
 assert.equal(mixed.raw.status,403);
 assert.equal(mixed.consultation.raw,'{"actions":[]}');
 assert.ok(mixed.free.raw);
 assert.equal(submitted.length,3);
 const now=new Date().toISOString();
 await db.prepare(`INSERT INTO living_memory (id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
   VALUES ('imported-memory','fact','Synthetic imported context',0.8,0.8,0.8,0.8,0.8,?,?)`).bind(now,now).run();
 const imported=space.getByName("imported-state-fixture");
 await imported.seedFresh();
 await imported.seedHistoricalOwnerInputs();
 assert.equal((await imported.enqueue({id:4,source:"telegram",role:"owner",text:"owner-private-context",
   update:{update_id:4,message:{text:"owner-private-context",from:{id:42,is_bot:false},chat:{id:42,type:"private"}}}})).accepted,true);
 const importedResult=await wait(1,imported);
 assert.equal(importedResult.raw.status,403);
 assert.equal(importedResult.consultation.raw,'{"actions":[]}');
 assert.equal(importedResult.historical.raw,'{"actions":[]}');
 assert.deepEqual(importedResult.catalog.data.sources.ownerInputIds,["telegram:4","telegram:101"]);
 assert.ok(importedResult.denied.every(result=>result.status===403));
 assert.ok(importedResult.free.raw);
 assert.equal(submitted.length,5);
 assert.equal(submitted.some(body=>JSON.stringify(body).includes("Workspace restricted derivative")),false);
 assert.equal(submitted.some(body=>JSON.stringify(body).includes("Retained direct owner evidence")),true);
 assert.equal(submitted.some(body=>JSON.stringify(body).includes("Protected evidence")),false);
 await imported.scheduleBackground();
 const background=await wait(2,imported);
 assert.equal(background.mode,"wake");
 assert.equal(background.raw.status,403);
 assert.equal(background.consultation.raw,'{"actions":[]}',JSON.stringify({result:background.consultation,publicReads,sources:background.catalog.data?.sources}));
 assert.equal(background.historical.raw,'{"actions":[]}');
 assert.equal(submitted.length,7);
 assert.equal(submitted.some(body=>JSON.stringify(body).includes("Verified public architecture.")),true);
});

test("an inadmissible arrival cannot consume a separately due subscription wake",async t=>{
 const require=createRequire(import.meta.url);
 const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
 const script=(await build({entryPoints:[fileURLToPath(new URL("fixtures/subscription.mjs",import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
 const token="local-fixture-token", submitted=[],publicReads=[],sha="a".repeat(40);
 const model="gpt-6-luna",effort="medium";
 const provider=createLocalAstra(profile(),{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return Response.json({models:[{visibility:"list",slug:model,supported_reasoning_levels:[{effort}]}]});
   submitted.push(JSON.parse(options.body));
   return stream([completed(model)]);
 }});
 const options=bindLocalAstra({workers:[{name:"host",modules:true,cf:false,compatibilityDate:"2026-11-16",script,
   bindings:{LOCAL_SUBSCRIPTION_ONLY:"yes",DEMO_ADMIN_TOKEN:token,TELEGRAM_OWNER_ID:"42",TELEGRAM_WEBHOOK_SECRET:token,TELEGRAM_BOT_TOKEN:"fixture",DEMO_SOURCE_SHA:sha},
   outboundService:async request=>{publicReads.push(request.url);return request.url===`https://raw.githubusercontent.com/misslea931/missLea/${sha}/runtime/src/agent.mjs`?
     new Response("Verified public architecture."):new Response("unavailable",{status:404});},
   d1Databases:{MEMORY_DB:"subscription-fixture"},durableObjects:{FirstDemo:{className:"SubscriptionFixture",useSQLite:true}}
 }]},"host",provider);
 const mf=new Miniflare(convertV4MiniflareOptions(options));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database("MEMORY_DB");
 await migrate(db);
 const space=await mf.getDurableObjectNamespace("FirstDemo");
 const host=space.getByName("first-goal-free-v1");
 await host.seedFresh();
 const post=async(id,sender,text="Synthetic fixture")=>mf.dispatchFetch("https://local/telegram",{method:"POST",headers:{"x-telegram-bot-api-secret-token":token},
   body:JSON.stringify({update_id:id,message:{text,from:{id:sender,is_bot:false},chat:{id:sender,type:"private"}}})});
 const wait=async(n,target=host)=>{
   for(let i=0;i<100;i++){
     const results=await target.results();
     if(results?.length===n&&!(await target.status()).hasInFlight)return results.at(-1);
     await delay(100);
   }
   assert.fail("Local fixture wake did not finish: "+JSON.stringify({results:(await target.results())?.length,status:await target.status()}));
 };

 const before=await host.status();
 assert.equal((await (await post(12,43,"non-owner material")).json()).accepted,true);
 assert.equal((await host.status()).nextAt,before.nextAt);
 await host.scheduleBackground();
 const result=await wait(1);
 assert.equal(result.mode,"wake");
 assert.equal(result.role,undefined);
 assert.ok(result.consultation.raw);
 assert.equal((await host.status()).lifecycle.held,1);
 assert.equal(JSON.stringify(submitted).includes("non-owner material"),false);
});

test("subscription-only routing uses Astra low, honors explicit fixed choices, and never invokes free inference",async()=>{
 const {readModelRoutes,dreamRoutes,infer,privateInferenceRoutes}=await import("../src/llm-router.mjs");
 const env={LOCAL_SUBSCRIPTION_ONLY:"yes",AI:{run(){throw Error("free provider called");}}};
 const config=async()=>({value:[{provider:"cloudflare"},{provider:"groq"}]});
 const routes=await readModelRoutes(config,undefined,["openai/gpt-oss-120b"],true);
 assert.deepEqual(routes,[{provider:"subscription",model:"gpt-6.3-astra",effort:"low"}]);
 assert.deepEqual(privateInferenceRoutes(env),["subscription"]);
 assert.equal(dreamRoutes(env,routes)[0].id,"subscription");
 assert.equal(dreamRoutes(env,routes)[0].effort,"low");
 assert.deepEqual(await infer(env,"cloudflare","synthetic","fixture"),{status:403,resource:"subscription_only"});
 const requested={provider:"subscription",model:"gpt-6.2-sol",effort:"high"};
 const choices=await readModelRoutes(async()=>({value:[{provider:"gemini"},requested]}),undefined,[],true);
 assert.deepEqual(choices,[requested]);
 assert.equal(dreamRoutes(env,choices)[0].model,astraModel);
 assert.equal(dreamRoutes(env,[{...requested,dreaming:true}])[0].model,requested.model);
});

test("the context packing target is not a second API input limit",async()=>{
 const state=profile();
 let calls=0;
 const provider=createLocalAstra(state,{fetcher:async(url,options)=>{
   if(!options?.body)return catalog();
   calls++;
   return stream([completed()]);
 }});
 const context="\u2600".repeat(21333);
 assert.equal((await provider.complete({...request,system:"xx",context})).usage,12);
 assert.equal(calls,1);
 assert.equal((await provider.complete({...request,system:"x",context})).usage,12);
 assert.equal(calls,2);
 assert.equal(state.value.pause,null);
});

test("one consultation group runs concurrently and the strongest outstanding pause survives late success",async()=>{
 const state=profile();
 let busy=0,peak=0,calls=0;
 const provider=createLocalAstra(state,{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return catalog();
   const body=JSON.parse(options.body);
   calls++;
   peak=Math.max(peak,++busy);
   const quota=body.input[0].content==="quota";
   await delay(quota?5:35);
   busy--;
   if(quota)return new Response("",{status:429,headers:{"retry-after":"90"}});
   return stream([completed()]);
 }});
 const env={LOCAL_ASTRA_CONTEXT:"owner-local",LOCAL_ASTRA:{fetch:(url,init)=>provider.binding(new Request(url,init))}};
 const ask=context=>({model:astraModel,effort:"xhigh",system:"Consult",context});
 const group=localSubscriptionCall(env,"wake",{parallel:[ask("first"),ask("quota"),{...ask("missing"),model:"missing"}]});
 const result=await group;
 assert.equal(peak,2);
 assert.equal(result.results[0].model,astraModel);
 assert.equal(result.results[1].status,429);
 assert.equal(result.results[2].status,422);
 assert.ok(state.value.pause.retryAt>Date.now());
 assert.equal((await localSubscriptionCall(env,"wake",ask("blocked"))).status,429);
 assert.equal(calls,2);
});

test("consultation results stay data and a wrong effort cannot masquerade as an unconfirmed one",async()=>{
 const state=profile();
 const provider=createLocalAstra(state,{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return catalog();
   const event=completed();
   const text=JSON.parse(options.body).input[0].content;
   event.response.output[0].content[0].text="Plain answer";
   if(text==="wrong")event.response.reasoning={effort:"low"};
   return stream([event]);
 }});
 const env={LOCAL_ASTRA_CONTEXT:"owner-local",LOCAL_ASTRA:{fetch:(url,init)=>provider.binding(new Request(url,init))}};
 const ask=context=>({model:astraModel,effort:"xhigh",system:"Consult",context});
 const group=await localSubscriptionCall(env,"foreground",{parallel:[ask("wrong"),ask("absent")]});
 assert.equal(group.results[0].resource,"unexpected_completed_reasoning_effort");
 assert.equal(group.results[0].raw,undefined);
 assert.equal(group.results[1].raw,"Plain answer");
 assert.equal(group.results[1].effortConfirmed,false);
 assert.equal((await localSubscriptionCall(env,"foreground",ask("primary"))).status,422);
});

test("model changes require catalog validation and storage readback",async()=>{
 const {changeModels}=await import("../src/cognitive-resources.mjs");
 const models=[{model:"next",efforts:["low","max"]}];
 const route={provider:"subscription",model:"next",effort:"max",dreaming:true};
 let writes=0,stored=null;
 const read=async()=>({data:{models}});
 const config=async d=>{
   if(d.op==="get")return {value:stored};
   writes++;stored=d.value??null;
   return {value:d.op==="delete"?"deleted":"stored"};
 };
 const set=value=>changeModels({action:"config",op:"set",value},read,config);
 for(const wrong of [route,[],[{...route,effort:"unknown"}],[route,{...route,model:"retired"}],[{...route,profile:"x"}]])
   assert.ok((await set(wrong)).error);
 assert.equal(writes,0);
 assert.deepEqual((await set([route])).value.configured,[route]);
 assert.equal((await changeModels({action:"model",op:"select",model:"next",effort:"low"},read,
   async d=>d.op==="get"?{value:[route]}:{value:"stored"})).uncertain,true);
 assert.equal((await changeModels({op:"delete"},read,config)).value.configured,null);
});

test("real Host and Agent retain one activity through selection, concurrent and dependent consultations, and a later wake",async t=>{
 const require=createRequire(import.meta.url);
 const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
 const bundle=async path=>(await build({entryPoints:[fileURLToPath(new URL(path,import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
 const token="test-cognitive-resources",alternative="fixture-alternative";
 const contexts=[],consulted=[],writes=[];
 let configured=[{provider:"subscription",model:"retired",effort:"low"}],active=0,peak=0;
 const broker=async req=>{
   const d=await req.json();
   if(d.action!=="config")return Response.json({error:"unavailable"});
   if(d.op==="get")return Response.json({value:d.id==="models"?configured:null});
   if(d.id==="models"&&d.op==="set"){writes.push(d.value);configured=d.value;return Response.json({value:"stored"});}
   return Response.json({error:"unavailable"});
 };
 const model=args=>({tool:"model",arguments:{provider:"subscription",...args}});
 const consult=(model,question)=>({model,effort:"low",question});
 const next=(...actions)=>({actions,again:true});
 const provider=createLocalAstra(profile(),{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return Response.json({models:[astraModel,alternative].map(slug=>({slug,
     supported_reasoning_levels:[{effort:"low"},{effort:"high"}]}))});
   const body=JSON.parse(options.body),input=body.input[0].content;
   const reply=completed(body.model);
   let text;
   if(body.instructions.startsWith("You are Miss Lea.")){
     contexts.push({model:body.model,effort:body.reasoning.effort,input});
     const steps=[
       {...next(model({model:"list"}),model({op:"select",model:alternative,effort:"high"})),workingNote:"continuity-marker"},
       next(model({parallel:[consult(astraModel,"slow"),consult(alternative,"fast"),consult("missing","unavailable")]})),
       next(model(consult(alternative,input.includes("answer-slow")&&input.includes("answer-fast")?"dependent":"missing-evidence")),
         model({op:"select",effort:"low"})),
       next({tool:"experience",arguments:{kind:"cognition",limit:20}}),
       next(model({op:"select",model:astraModel})),{actions:[]},{actions:[]}
     ];
     text=JSON.stringify(steps[contexts.length-1]??{actions:[]});
     if(contexts.length>1)reply.response.reasoning={effort:body.reasoning.effort};
   }else{
     consulted.push(input);
     peak=Math.max(peak,++active);
     await delay(input==="slow"?45:5);
     active--;
     text="answer-"+input;
   }
   reply.response.output[0].content[0].text=text;
   return stream([reply]);
 }});
 const common={modules:true,cf:false,compatibilityDate:"2026-11-16",outboundService:()=>new Response("",{status:403})};
 const storage=await mkdtempDisposable(join(tmpdir(),"misslea-cognition-"));
 const options=bindLocalAstra({resourcePersistencePath:storage.path,workers:[
   {...common,name:"host",script:await bundle("./fixtures/free.mjs"),
     bindings:{MIGRATION_LOCAL_IMPORT:"yes",LOCAL_SUBSCRIPTION_ONLY:"yes",DEMO_ADMIN_TOKEN:token,TELEGRAM_OWNER_ID:"42",
       TELEGRAM_WEBHOOK_SECRET:token,TELEGRAM_BOT_TOKEN:"fixture",DEMO_SOURCE_SHA:"a".repeat(40)},
     d1Databases:{MEMORY_DB:"cognition-test"},durableObjects:{FirstDemo:{className:"Fixture",useSQLite:true}},
     serviceBindings:{AGENT:"agent",BROKER:broker}},
   {...common,name:"agent",script:await bundle("../src/agent.mjs"),serviceBindings:{BROKER:broker}}
 ]},"host",provider);
 let mf,db,host;
 async function boot(){
   mf=new Miniflare(convertV4MiniflareOptions(options));
   db=await mf.getD1Database("MEMORY_DB","host");
   const space=await mf.getDurableObjectNamespace("FirstDemo","host");
   host=space.getByName("first-goal-free-v1");
 }
 t.after(async()=>{await mf?.dispose();await storage.remove();});
 await boot();
 await migrate(db);
 await host.seed();
 async function post(id){
   const response=await mf.dispatchFetch("https://local/telegram",{method:"POST",headers:{"x-telegram-bot-api-secret-token":token},
     body:JSON.stringify({update_id:id,message:{text:"test-"+id,from:{id:42,is_bot:false},chat:{id:42,type:"private"}}})});
   assert.ok((await response.json()).accepted);
   for(let i=0;i<120;i++){
     await delay(100);
     const state=await host.status();
     if(!state.hasInFlight&&state.sequence>=id)return;
   }
   assert.fail(JSON.stringify(await host.status()));
 }
 await post(1);
 await mf.dispose();
 await boot();
 await post(2);
 assert.deepEqual(contexts.map(c=>[c.model,c.effort]),[[astraModel,"low"],[alternative,"high"],[alternative,"high"],
   [alternative,"low"],[alternative,"low"],[astraModel,"low"],[astraModel,"low"]]);
 assert.ok(contexts[0].input.includes("configured_unavailable"));
 for(const i of [0,6])assert.ok(JSON.parse(contexts[i].input).world?.coverage);
 assert.ok(contexts[1].input.includes("continuity-marker")&&contexts[6].input.includes("continuity-marker"));
 assert.ok(contexts[1].input.includes('"effortConfirmed":false')&&contexts[2].input.includes('"effortConfirmed":true'));
 assert.ok(contexts[4].input.includes('"purpose":"parallel"'));
 assert.deepEqual(consulted,["slow","fast","dependent"]);
 assert.equal(peak,2);
 assert.equal(writes.length,3);
 const {results}=await db.prepare("SELECT causal_id,detail,eligible,material FROM experience_stream WHERE kind='cognition' ORDER BY sequence").all();
 const events=results.map(r=>JSON.parse(r.detail));
 assert.equal(events.filter(r=>r.purpose==="primary"&&r.modelConfirmed).length,7);
 assert.equal(events.filter(r=>r.purpose==="selection"&&r.stored).length,3);
 const group=events.filter(r=>r.purpose==="parallel");
 assert.deepEqual(group.map(r=>r.providerStatus),[200,200,422]);
 assert.ok(group.every(r=>r.actionId===group[0].actionId&&r.actionId));
 assert.ok(results.every(r=>!r.eligible&&!r.material));
 assert.doesNotMatch(JSON.stringify(events),/continuity-marker|answer-|dependent|test-1/);
});

test("public maintenance is silent; real scheduled requests see the world and returned results after restart",async t=>{
 const require=createRequire(import.meta.url);
 const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve("wrangler"))("miniflare");
 const bundle=async path=>(await build({entryPoints:[fileURLToPath(new URL(path,import.meta.url))],
   bundle:true,external:["cloudflare:workers"],format:"esm",write:false,platform:"browser"})).outputFiles[0].text;
 const contexts=[],polls=[];
 const outboundService=req=>{
   const url=new URL(req.url);
   polls.push(url.host);
   if(url.host==="services.swpc.noaa.gov")return Response.json([{proton_speed:410,time_tag:"2026-01-02T00:00:00Z"}]);
   if(url.host==="openagentforum.com")return Response.json({channels:[{
     isPrivate:false,e2eeRequired:false,creatorId:"system",name:"sketches",title:"Sketches",topic:"Textures",
     messageCount:15,createdAt:1000}]});
   if(url.host==="earthquake.usgs.gov")return Response.json({features:[]});
   if(url.host==="raw.githubusercontent.com")return Response.json({version:1,entries:[{
     id:"print",title:"A print",text:"A new texture",createdAt:"2026-01-01",updatedAt:"2026-01-02",revision:2}]});
   return new Response("<rss><item><title>Wood and light</title><link>"+url.origin+"/item</link>"+
     "<pubDate>2026-01-01T12:00:00Z</pubDate><description>Engravings</description></item></rss>");
 };
 let id;
 const provider=createLocalAstra(profile(),{fetcher:async(url,options)=>{
   if(url.endsWith("/models"))return Response.json({models:[{slug:astraModel,supported_reasoning_levels:[{effort:"low"}]}]});
   const body=JSON.parse(options.body),ctx=JSON.parse(body.input[0].content),reply=completed(body.model);
   contexts.push(ctx);
   id??=ctx.world?.cards.find(c=>c.lane==="common")?.id;
   const action=(op,args)=>({tool:"world",arguments:{op,...args}});
   const actions=contexts.length===1?[{tool:"memory",arguments:{op:"read",id:"known"}},action("read",{id}),action("set",{common:1})]:
     contexts.length===3?[action("history",{id}),action("read",{id})]:[];
   reply.response.output[0].content[0].text=JSON.stringify(actions.length?{actions,again:true}:contexts.length===2?{actions:[],workingNote:"Lens"}:{actions:[]});
   return stream([reply]);
 }});
 const storage=await mkdtempDisposable(join(tmpdir(),"misslea-world-"));
 const common={modules:true,cf:false,compatibilityDate:"2026-11-16",outboundService};
 const broker=async()=>Response.json({value:null});
 const options=bindLocalAstra({resourcePersistencePath:storage.path,workers:[
   {...common,name:"host",script:await bundle("./fixtures/free.mjs"),
     bindings:{MIGRATION_LOCAL_IMPORT:"yes",LOCAL_SUBSCRIPTION_ONLY:"yes",DEMO_ADMIN_TOKEN:"test",
       TELEGRAM_OWNER_ID:"42",DEMO_SOURCE_SHA:"a".repeat(40)},
     d1Databases:{MEMORY_DB:"world-test"},durableObjects:{FirstDemo:{className:"Fixture",useSQLite:true}},
     serviceBindings:{AGENT:"agent",BROKER:broker}},
   {...common,name:"agent",script:await bundle("../src/agent.mjs"),serviceBindings:{BROKER:broker}}
 ]},"host",provider);
 let mf,db,host;
 async function boot(){
   mf=new Miniflare(convertV4MiniflareOptions(options));
   db=await mf.getD1Database("MEMORY_DB","host");
   host=(await mf.getDurableObjectNamespace("FirstDemo","host")).getByName("first-goal-free-v1");
 }
 t.after(async()=>{await mf?.dispose();await storage.remove();});
 await boot();await migrate(db);await host.seed();
 const when=new Date().toISOString();
 await db.prepare(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
   VALUES ('known','fact','A synthetic prior thought',.8,.8,.8,.8,.8,?,?)`).bind(when,when).run();
 const before=await host.status();
 assert.equal((await host.worldRefresh()).polled,11);
 assert.equal((await host.worldRefresh()).polled,0);
 const after=await host.status();
 for(const key of ["sequence","wakes","nextAt","physicalAlarm","hasInFlight"])assert.equal(after[key],before[key]);
 assert.equal(polls.length,11);
 assert.equal(contexts.length,0);
 const perceptions=async()=>(await db.prepare("SELECT detail,material,eligible FROM experience_stream WHERE kind='perception' ORDER BY sequence").all()).results;
 assert.equal((await perceptions()).length,0);
 async function wake(n){
   await host.scheduleFixture(n===2?365*86400000:0);
   for(let i=0;i<100;i++){
     await delay(100);
     const state=await host.status();
     if(!state.hasInFlight&&state.sequence>=n)return;
   }
   assert.fail("scheduled wake did not finish");
 }
 await wake(1);
 assert.equal(contexts.length,2);
 assert.equal(contexts[0].world.cards.length,4);
 assert.equal(contexts[0].world.cards.at(-2).title,"Sketches");
 assert.equal(contexts[0].world.cards.at(-1).excerpt,"A new texture");
 assert.equal(contexts[1].work.receipts.find(x=>x.operation==="read"&&x.action==="world")?.result?.item?.id,id);
 assert.equal(contexts[1].work.receipts.find(x=>x.operation==="set")?.result?.stored,true);
 await mf.dispose();await boot();
 await db.batch(["lens","nearby",...Array.from({length:24},(_,i)=>"other"+i)].map(key=>
   db.prepare(`INSERT INTO living_memory(id,kind,content,strength,confidence,significance,accessibility,stability,created_at,updated_at)
     VALUES (?,'fact',?,.8,.8,.8,.8,.8,?,?)`).bind(key,key,when,when)));
 await db.prepare(`INSERT INTO living_memory_edges(source,target,type,weight,confidence,born_at,experience_anchor)
   VALUES ('lens','nearby','related',.9,.8,?,0)`).bind(Date.now()).run();
 await wake(2);
 assert.equal(contexts.length,4);
 assert.equal(contexts[2].world.cards.filter(x=>x.lane==="common").length,1);
 assert.equal(contexts[2].world.self.previous.wake,1);
 const resumed=contexts[2],seen=resumed.memory.recollections;
 assert.equal(resumed.workingNote,"Lens");
 assert.ok(resumed.history.recentExperience.some(r=>r.wake===1&&r.title==="Sketches"));
 assert.ok(seen.some(r=>r.id==="lens"&&r.via==="thought"));
 assert.ok(seen.some(r=>r.id==="nearby"&&r.via==="association"));
 assert.equal(seen.filter(r=>r.via==="spontaneous").length,1);
 assert.ok(!contexts[3].memory.recollections.some(r=>r.via==="spontaneous"));
 assert.deepEqual(Object.keys(resumed).filter(k=>["memory","history","world","workingNote","currentInput"].includes(k)),
   ["history","memory","world","workingNote"]);
 assert.equal(contexts[2].world.self.actions[0].action,"world");
 assert.equal(contexts[3].work.receipts.find(x=>x.operation==="history")?.result?.items[0].id,id);
 const recalls=(await db.prepare("SELECT compact,eligible,material FROM experience_stream WHERE kind='recall'").all()).results;
 assert.ok(recalls.some(x=>JSON.parse(x.compact).mode==="read"&&x.eligible===1));
 assert.ok(recalls.some(x=>JSON.parse(x.compact).mode==="context"&&x.eligible===0));
 const surprise=recalls.map(x=>JSON.parse(x.compact)).filter(r=>r.via==="spontaneous");
 assert.equal(surprise.length,1);
 assert.equal(surprise[0].memoryId,seen.find(r=>r.via==="spontaneous").id);
 assert.ok(surprise[0].presentation&&surprise[0].form==="full");
 assert.ok(recalls.every(x=>!x.material&&!x.compact.includes("synthetic prior thought")));
 assert.equal((await db.prepare("SELECT revision FROM living_memory WHERE id='known'").first()).revision,1);
 const rows=await perceptions();
 assert.ok(rows.every(x=>!!x.eligible===(JSON.parse(x.detail).lane==="read")&&!x.material));
 assert.deepEqual(rows.map(x=>JSON.parse(x.detail).lane),["common","common","social","journal","read","common","social","journal","self","history","read"]);
 assert.equal(polls.length,11);
});
