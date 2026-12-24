import test from 'node:test';
import assert from 'node:assert/strict';
import {readSession} from '../site/catch/session.mjs';
const link = rooms => '#' + btoa(JSON.stringify([1,1765821153,rooms]));
const deps = {
  initial:()=>({x:0}), universe:seed=>({seed}),
  unpack:a=>{if(!Array.isArray(a)||a.length!==6)throw Error('Invalid piece');return a},
  finish:(b,room)=>{if(room[0]?.[0]===999)throw Error('No exit');b.x++;return {...b}}
};
for(let n=0;n<=7;n++)test(`handoff after ${n} rooms`,()=>{
  const s=readSession(link(Array.from({length:n},()=>[])),deps);
  assert.equal(s.complete,false);assert.equal(s.rooms.length,n);
  assert.equal(s.start.x,n);assert.deepEqual(s.parts,[]);
});
test('completed game preserves the eighth entrance and room',()=>{
  const last=[[35,502,175,502,0,0]];
  const s=readSession(link([...Array.from({length:7},()=>[]),last]),deps);
  assert.equal(s.complete,true);assert.equal(s.rooms.length,7);
  assert.equal(s.start.x,7);assert.deepEqual(s.parts,last);
  assert.equal(s.seed,1765821153);
});
test('unfinished eighth room cannot become a replay',()=>{
  assert.throws(()=>readSession(link([...Array.from({length:7},()=>[]),[[999,0,0,0,0,0]]]),deps),/No exit/);
});
test('rejects a ninth room, malformed pieces and oversized rooms',()=>{
  assert.throws(()=>readSession(link(Array.from({length:9},()=>[])),deps));
  assert.throws(()=>readSession(link([[[1]]]),deps));
  assert.throws(()=>readSession(link([Array(25).fill([0,0,0,0,0,0])]),deps));
});
