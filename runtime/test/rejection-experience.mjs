import test from 'node:test';
import assert from 'node:assert/strict';
import {readDecision} from '../src/decision-protocol.mjs';
import {rejectionDetail} from '../src/rejection-detail.mjs';
import {experienceEvent} from '../src/experience.mjs';

const secret='privateFixtureMarker';
function reject(actions){
 const result=readDecision('json','subscription',{raw:JSON.stringify({actions})});
 assert.equal(result.plan,undefined);
 assert.equal(result.reason,'invalid_action');
 return result;
}
function serialize(data,pressure=false){
 let envelope;
 const sql={exec(query,rank,json){
  assert.match(query,/INSERT INTO experience_outbox/);
  assert.equal(rank,1);
  envelope=JSON.parse(json);
 }};
 const id=experienceEvent(sql,'decision_rejected',{status:'rejected',reason:'invalid_action',...data},1000,pressure);
 assert.equal(envelope.id,id);
 assert.ok(!JSON.stringify(envelope).includes(secret));
 return envelope;
}

test('subscription rejection retains safe schema coordinates in both retention modes',()=>{
 const bad=reject([{tool:'inventory',arguments:{}},{tool:'journal',arguments:{op:'delete',id:secret}}]);
 const expected={issueCode:'required',rejectedTool:'journal',rejectedOperation:'delete',rejectedIndex:1,rejectedField:'revision'};
 assert.deepEqual(rejectionDetail(bad),expected);
 for(const pressure of [false,true]){
  const row=serialize(rejectionDetail(bad),pressure);
  if(pressure)assert.equal(row.detail,null);
  else assert.ok(row.detail);
  for(const body of [row.compact,row.detail].filter(Boolean)){
   const event=JSON.parse(body);
   assert.equal(event.status,'rejected');
   assert.equal(event.reason,'invalid_action');
   for(const [key,value] of Object.entries(expected))assert.equal(event[key],value);
  }
 }
});

test('unknown argument names and values never reach the serialized journal',()=>{
 const bad=reject([{tool:'reply',arguments:{text:secret,[secret]:secret}}]);
 const safe=rejectionDetail(bad);
 assert.equal(safe.issueCode,'unknown_field');
 assert.equal(safe.rejectedField,undefined);
 const row=serialize(safe);
 assert.equal(JSON.parse(row.detail).issueCode,'unknown_field');
});

test('Host independently rejects forged diagnostic fields',()=>{
 const row=serialize({issueCode:'required',rejectedTool:'journal',rejectedOperation:secret,rejectedField:'chat_id',rejectedIndex:-1,issue:{path:secret},raw:secret});
 for(const body of [row.detail,row.compact]){
  const event=JSON.parse(body);
  assert.equal(event.rejectedOperation,undefined);
  assert.equal(event.rejectedField,undefined);
  assert.equal(event.rejectedIndex,undefined);
 }
 serialize({issueCode:secret,rejectedTool:secret,rejectedOperation:secret,rejectedField:secret});
});
