import test from 'node:test';
import assert from 'node:assert/strict';
import {readSession,writeSession} from '../site/catch/session.mjs';
import {initial,universe,advance,transfer} from '../site/catch/physics.mjs';
const pack=p=>[p.x,p.y,p.u,p.v,p.m,+p.bell];
const unpack=([x,y,u,v,m,k])=>({x,y,u,v,m,bell:!!k});
function finish(b,ps,w){for(let i=0;i<7200;i++){const r=advance(b,ps,w);if(r.exit)return transfer(b);if(r.timeout)break}throw Error('No exit')}
const deps={initial,universe,unpack,finish};
test('legacy handoff remains byte-compatible',()=>{
 const p={x:20,y:90,u:110,v:95,m:1,bell:false};
 const hash=writeSession(42,[],[p],pack);
 assert.equal(hash,'#'+btoa(JSON.stringify([1,42,[[[20,90,110,95,1,0]]]])));
});
test('finished link round-trips without changing the last entrance',()=>{
 const seed=42, rooms=Array.from({length:7},()=>[]);
 const parts=[{x:20,y:90,u:110,v:95,m:1,bell:false}];
 const hash=writeSession(seed,rooms,parts,pack);
 const mock={...deps,initial:()=>({x:0}),finish:b=>{b.x++;return {...b}}};
 const s=readSession(hash,mock);
 assert.equal(s.complete,true);assert.equal(s.start.x,7);
 assert.deepEqual(s.parts,parts);assert.deepEqual(s.rooms,rooms);
 assert.equal(writeSession(s.seed,s.rooms,s.parts,pack),hash);
});
test('empty initial session uses actual physics initial state',()=>{
 const s=readSession('#'+btoa(JSON.stringify([1,42,[]])),deps);
 assert.deepEqual(s.start,initial());assert.equal(s.complete,false);
});
test('writer rejects excess rooms and invalid seeds',()=>{
 assert.throws(()=>writeSession(42,Array(8).fill([]),[],pack));
 for(const seed of [-1,4294967296,1.5])assert.throws(()=>writeSession(seed,[],[],pack));
});
