import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVoice} from '../site/catch/voice.mjs';
import {pitch} from '../site/catch/pitch.mjs';

test('voices follow the displayed pitch and respect mute and repeated contacts',()=>{
 const frequencies=[];
 const audio={currentTime:0,sampleRate:48000,destination:{},createOscillator(){return {frequency:{},connect(){return {connect(){}}},start(){frequencies.push(this.frequency.value)},stop(){}}},createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}}};
 const play=createVoice();
 const board={x:0,y:300,u:120,v:300,m:0,bell:false};
 const bell={...board,u:0,bell:true};
 play(audio,board,false);assert.equal(frequencies.length,0);
 play(audio,board,true);assert.equal(frequencies[0],pitch(board).hz);assert.equal(frequencies.length,2);
 play(audio,board,true);assert.equal(frequencies.length,2);
 play(audio,bell,true);assert.equal(frequencies[2],pitch(bell).hz);assert.equal(frequencies.length,5);
 audio.currentTime=.1;play(audio,board,true);assert.equal(frequencies.length,7);
});
