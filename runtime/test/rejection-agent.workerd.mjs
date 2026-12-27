import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve('wrangler'))('miniflare');

test('invalid subscription batch is never dispatched and retains only safe rejection coordinates',async t=>{
 const source=`import {think} from '../src/agent.mjs';
 import {experienceEvent} from '../src/experience.mjs';
 export default {async fetch(req,env){
  const rows=[];
  let calls=0,dispatches=0,plans=0;
  const secret='privateFixtureMarker';
  const io={
   history:async()=>[],
   subscriptionDecision:async()=>{
    calls++;
    return {status:200,raw:JSON.stringify({actions:[
     {tool:'send',arguments:{chat_id:'owner',text:secret}},
     {tool:'journal',arguments:{op:'delete',id:secret}}
    ]})};
   },
   beginDecision:async()=>{plans++;return false;},
   send:async()=>{dispatches++;return {ok:true};},
   experienceEvent:async(kind,data)=>{
    if(kind!=='decision_rejected')return;
    experienceEvent({exec(_query,_priority,json){rows.push(JSON.parse(json));}},kind,data);
   }
  };
  const result=await think(env,io,{sequence:1,messages:[],subscriptionOnly:true,subscriptionMode:true,privateInferenceRoutes:['subscription']});
  return Response.json({rows,calls,dispatches,plans,code:result.code});
 }};`;
 const script=(await build({stdin:{contents:source,resolveDir:fileURLToPath(new URL('.',import.meta.url))},bundle:true,external:['cloudflare:workers'],platform:'browser',format:'esm',write:false})).outputFiles[0].text;
 const commands=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'rejection-fixture',modules:true,compatibilityDate:'2026-11-16',cf:false,script,serviceBindings:{BROKER:async req=>{const command=await req.json();commands.push(command);return Response.json({value:null});}}}]}));
 t.after(()=>mf.dispose());
 const response=await mf.dispatchFetch('https://local/');
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.code,'decision_error');
 assert.ok(result.calls>0);
 assert.equal(result.plans,0);
 assert.equal(result.dispatches,0);
 assert.deepEqual(commands,[{action:'config',op:'get',id:'models'}]);
 assert.equal(result.rows.length,result.calls);
 assert.ok(!JSON.stringify(result.rows).includes('privateFixtureMarker'));
 for(const row of result.rows){
  for(const body of [row.compact,row.detail]){
   const event=JSON.parse(body);
   assert.equal(event.reason,'invalid_action');
   assert.equal(event.issueCode,'required');
   assert.equal(event.rejectedTool,'journal');
   assert.equal(event.rejectedOperation,'delete');
   assert.equal(event.rejectedIndex,1);
   assert.equal(event.rejectedField,'revision');
  }
 }
});
