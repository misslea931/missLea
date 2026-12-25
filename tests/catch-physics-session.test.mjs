import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,universe,advance,transfer} from '../site/catch/physics.mjs';
import {readSession} from '../site/catch/session.mjs';

function finish(ball,parts,world){
  for(let i=0;i<7200;i++){
    const result=advance(ball,parts,world);
    if(result.exit)return transfer(ball);
    if(result.timeout)break;
  }
  throw Error('Room has no exit');
}
const deps={initial,universe,finish,unpack:([x,y,u,v,m,k])=>({x,y,u,v,m,bell:!!k})};
const link=(seed,rooms)=>'#'+btoa(JSON.stringify([1,seed,rooms]));

test('completed link preserves the physical entrance to the final room',()=>{
  const seed=42;
  const rooms=Array.from({length:8},()=>[]);
  const handoff=readSession(link(seed,rooms.slice(0,7)),deps);
  const replay=readSession(link(seed,rooms),deps);
  assert.equal(handoff.complete,false);
  assert.equal(replay.complete,true);
  assert.deepEqual(replay.start,handoff.start);
  assert.equal(replay.start.t,0);
  const world=universe(seed);
  let expected=initial();
  for(const room of rooms)expected=finish(expected,room,world);
  const actual=finish({...replay.start},replay.parts,world);
  assert.deepEqual(actual,expected);
});

test('a completed session retains the last room objects',()=>{
  const rooms=Array.from({length:7},()=>[]);
  rooms.push([[800,500,800,500,0,1]]);
  const session=readSession(link(42,rooms),deps);
  assert.equal(session.complete,true);
  assert.deepEqual(session.parts,[{x:800,y:500,u:800,v:500,m:0,bell:true}]);
  assert.equal(session.rooms.length,7);
});

test('a physically unfinished final room cannot be replayed as complete',()=>{
  const rooms=Array.from({length:7},()=>[]);
  rooms.push([[10,10,10,10,0,1]]);
  assert.throws(()=>readSession(link(42,rooms),deps),/Room has no exit/);
});
