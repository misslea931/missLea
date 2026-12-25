import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,universe,advance} from '../site/catch/physics.mjs';
import {forecast,pick,transform} from '../site/catch/editor.mjs';
const board=Object.freeze({x:100,y:200,u:240,v:200,m:1,bell:false});
const bell=Object.freeze({x:120,y:250,u:120,v:250,m:0,bell:true});

test('prediction agrees with playback without modifying the entrance',()=>{
  const start=Object.freeze(initial()),world=universe(1765821153),parts=Object.freeze([board,bell]);
  const prediction=forecast(start,parts,world),live={...start},hits=[];
  let r;
  do{r=advance(live,parts,world);for(const index of r.hits)hits.push([index,live.t]);}while(!r.exit&&!r.timeout);
  assert.deepEqual(prediction.end,live);
  assert.equal(prediction.exit,r.exit);
  assert.deepEqual(prediction.hits.map(h=>[h.index,h.tick]),hits);
  assert.deepEqual(prediction.points.at(-1),[live.x,live.y]);
  assert.deepEqual(start,initial());
});
test('pick distinguishes board ends, body and bells',()=>{
  assert.equal(pick([board],100,200).handle,'start');
  assert.equal(pick([board],240,200).handle,'end');
  assert.equal(pick([board],170,200).handle,'move');
  assert.equal(pick([bell],120,250).handle,'move');
  assert.equal(pick([board],400,400),null);
});
test('moving a board against a boundary preserves its shape',()=>{
  assert.deepEqual(transform(board,'move',-300,500),{...board,x:0,y:540,u:140,v:540});
});
test('moving a bell keeps both coordinates coincident',()=>{
  assert.deepEqual(transform(bell,'move',800,-500),{...bell,x:900,y:0,u:900,v:0});
});
test('stretching leaves the other end fixed and refuses tiny boards',()=>{
  assert.deepEqual(transform(board,'end',20,-30),{...board,u:260,v:170});
  assert.deepEqual(transform(board,'start',140,0),board);
});
