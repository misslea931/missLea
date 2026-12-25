import test from 'node:test';
import assert from 'node:assert/strict';
import {score} from '../site/catch/pitch.mjs';
import {createVoice} from '../site/catch/voice.mjs';

test('score and voice agree on rapid contacts, independent of audio clock and restart',()=>{
  const parts=[0,1].map(m=>({x:0,y:100,u:120,v:100,m,bell:false}));
  const hits=[[0,120],[0,125],[1,126],[0,131]].map(([index,tick])=>({index,tick,time:tick/240}));
  assert.deepEqual(score(hits,parts).map(n=>n.tick),[120,126,131]);
  let starts=0;
  const audio={currentTime:3,sampleRate:48000,destination:{},createOscillator(){return {frequency:{},connect(){return {connect(){}}},start(){starts++},stop(){}}},createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}}};
  const play=createVoice();
  for(const h of hits)play(audio,parts[h.index],true,h.time);
  assert.equal(starts,6);
  play.reset();play(audio,parts[0],true,131/240);
  assert.equal(starts,8);
});
