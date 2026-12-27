import assert from 'node:assert/strict';
import test from 'node:test';
import {apiModels} from '../local-astra/openai-models.mjs';
import {withOpenAI} from '../local-astra/openai-api.mjs';

const model='gpt-6-luna';
const job={mode:'foreground',model:'openai-api/'+model,effort:'medium',system:'Synthetic decision fixture.',context:'Synthetic input.'};
function completed(text){
  const event={type:'response.completed',response:{status:'completed',model,reasoning:{effort:'medium'},output:[{type:'message',role:'assistant',content:[{type:'output_text',text}]}],usage:{total_tokens:12}}};
  return new Response('data: '+JSON.stringify(event)+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
}
async function invoke(text,extra={}){
  const sent=[];
  const component=withOpenAI({binding:async()=>{throw Error('unexpected SIWC request');}},'fixture',async(url,init)=>{
    sent.push({url,body:JSON.parse(init.body)});
    return completed(text);
  });
  const response=await component.binding(new Request('http://misslea-astra.internal/decision',{method:'POST',body:JSON.stringify({...job,...extra})}));
  return {status:response.status,result:await response.json(),sent};
}

test('API primary explicitly requests one JSON object',async()=>{
  const {status,result,sent}=await invoke('{"actions":[]}');
  assert.equal(status,200);
  assert.equal(result.raw,'{"actions":[]}');
  assert.equal(result.model,job.model);
  assert.equal(sent.length,1);
  assert.equal(sent[0].url,'https://api.openai.com/v1/responses');
  const body=sent[0].body;
  assert.deepEqual(body.text,{format:{type:'json_object'}});
  assert.match(body.instructions,/JSON/);
  assert.ok(body.instructions.startsWith(job.system));
  assert.deepEqual(body.input,[{role:'user',content:'Return JSON.\n'+job.context}]);
  assert.equal(body.store,false);
  assert.equal(body.stream,true);
});

test('API consultations retain unrestricted text output',async()=>{
  const {status,result,sent}=await invoke('Plain answer',{consultation:true});
  assert.equal(status,200);
  assert.equal(result.raw,'Plain answer');
  assert.equal(sent[0].body.text,undefined);
  assert.equal(sent[0].body.instructions,job.system);
});

test('API parallel consultations also retain text output',async()=>{
  const {status,result,sent}=await invoke('Plain answer',{parallel:[job,job]});
  assert.equal(status,200);
  assert.equal(sent.length,2);
  assert.ok(sent.every(({body})=>body.text===undefined&&body.instructions===job.system));
  assert.deepEqual(result.results.map(r=>r.raw),['Plain answer','Plain answer']);
});

test('completed SSE with invalid decision stays a local 422 without exposing output',async()=>{
  for(const text of ['private fixture text','```json\n{"actions":[]}\n```','[]','null','42','{"actions":']){
    const {status,result,sent}=await invoke(text);
    assert.equal(status,422);
    assert.deepEqual(result,{status:422,resource:'decision_output_json'});
    assert.equal(sent.length,1);
  }
});

test('catalog retains SIWC and exposes each API route with a price and effort list',async()=>{
  const siwc={model:'gpt-6.3-astra',efforts:['low']};
  const component=withOpenAI({binding:async()=>Response.json({available:true,models:[siwc]})},'fixture');
  const response=await component.binding(new Request('http://misslea-astra.internal/catalog',{
    method:'POST',body:JSON.stringify({mode:'wake',model:'list'})
  }));
  const {models,openaiApi}=await response.json();
  assert.deepEqual(models[0],siwc);
  assert.deepEqual(models.slice(1),[...apiModels.values()]);
  for(const entry of models.slice(1)){
    const name=entry.model.slice('openai-api/'.length);
    const family=name.replace(/-\d{4}-\d{2}-\d{2}$/,'');
    assert.ok(openaiApi.prices[family]);
    assert.ok(entry.efforts.length);
  }
});

test('API aliases accept only documented snapshots and reject unsupported efforts before billing',async()=>{
  const sent=[];
  const component=withOpenAI({},'fixture',async(url,init)=>{
    sent.push(JSON.parse(init.body));
    const data={status:'completed',model:'gpt-5.4-2026-03-05',reasoning:{effort:'medium'},
      output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'{}'}]}]};
    return new Response('data: '+JSON.stringify({type:'response.completed',response:data})+'\n\n');
  });
  const call=async(model,effort='medium')=>component.binding(new Request('http://misslea-astra.internal/decision',{
    method:'POST',body:JSON.stringify({...job,model:'openai-api/'+model,effort})
  }));
  assert.equal((await call('gpt-5.4')).status,200);
  assert.equal((await call('gpt-5.4-mini')).status,422);
  assert.equal((await call('gpt-6.3-astra','none')).status,422);
  assert.equal((await call('gpt-4o','none')).status,422);
  assert.equal(sent.length,3);
  assert.equal(sent[2].reasoning,undefined);
});
