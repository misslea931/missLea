import test from 'node:test';
import assert from 'node:assert/strict';
import {pitch,score} from '../site/catch/pitch.mjs';

const board=(length,m=0)=>({x:0,y:100,u:length,v:100,m,bell:false});
const finale=[140,120,100,80,60].map((length,i)=>board(length,[0,1,2,1,0][i]));

test('Five notes: original finale tuning',()=>{
  assert.deepEqual(finale.map(p=>pitch(p).name),['A4','C5','E♭5','G5','C6']);
  assert.deepEqual(finale.map(p=>pitch(p).n),[9,12,15,19,24]);
});
test('board pitch follows length, not material or orientation',()=>{
  assert.deepEqual(pitch(board(120)),pitch({x:20,y:10,u:20,v:130,m:2,bell:false}));
  assert.equal(pitch(board(240)).hz,261.63);
  assert.equal(pitch(board(480)).name,'C3');
  assert.equal(pitch(board(10)).hz,pitch(board(40)).hz);
});
test('bell tuning preserves position and material offsets',()=>{
  for(const y of [0,45,270,540])for(const m of [0,1,2]){
    const p={bell:true,y,m};
    assert.equal(pitch(p).hz,261.63*2**((Math.round((540-y)/45)+m*3)/12));
  }
});
test('score keeps repeated collisions and exact simulation timing',()=>{
  const hits=[{index:1,tick:120,time:.5},{index:0,tick:240,time:1},{index:1,tick:360,time:1.5}];
  const notes=score(hits,finale);
  assert.deepEqual(notes.map(n=>n.name),['C5','A4','C5']);
  assert.deepEqual(notes.map(({index,tick,time})=>({index,tick,time})),hits);
  assert.deepEqual(score([],[]),[]);
});
