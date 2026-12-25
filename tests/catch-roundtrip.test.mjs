import test from 'node:test';
import assert from 'node:assert/strict';
import {readSession,writeSession} from '../site/catch/session.mjs';

const pack = p => [p.x,p.y,p.u,p.v,p.m,+p.bell];
const deps = {
  initial:()=>({room:0}), universe:seed=>({seed}),
  unpack:([x,y,u,v,m,k])=>({x,y,u,v,m,bell:!!k}),
  finish:b=>{b.room++;return {...b}}
};
for(let n=1;n<=8;n++)test(`round trip of ${n} rooms`,()=>{
  const rooms=Array.from({length:n},(_,i)=>[{x:20+i,y:30,u:60+i,v:40,m:i%3,bell:false}]);
  const original=structuredClone(rooms);
  const hash=writeSession(42,rooms.slice(0,-1),rooms.at(-1),pack);
  assert.equal(hash,'#'+btoa(JSON.stringify([1,42,rooms.map(room=>room.map(pack))])));
  const s=readSession(hash,deps);
  assert.equal(s.complete,n===8);
  assert.equal(s.start.room,Math.min(n,7));
  assert.deepEqual(s.rooms,original.slice(0,7));
  assert.deepEqual(s.parts,n===8?original.at(-1):[]);
  assert.deepEqual(rooms,original);
  if(s.complete)assert.equal(writeSession(s.seed,s.rooms,s.parts,pack),hash);
});
test('no ninth room or oversized room',()=>{
  assert.throws(()=>writeSession(42,Array.from({length:8},()=>[]),[],pack));
  assert.throws(()=>writeSession(42,[],Array(25).fill({}),pack));
});
