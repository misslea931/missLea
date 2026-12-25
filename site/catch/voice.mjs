import {pitch} from './pitch.mjs';

// Both voices use the same fundamental as the score and pitch labels.
export function createVoice(){
  const previous=new WeakMap();
  return function play(audio,p,enabled){
    if(!audio||!enabled)return;
    const t=audio.currentTime;
    if(t-(previous.get(p)??-1)<.045)return;
    previous.set(p,t);
    const {hz}=pitch(p);
    const partials=p.bell?[[1,.065,1.35],[2.71,.018,.8],[4.13,.009,.42]]:
      [[1,.073,[.22,.42,.65][p.m]],[[3.8,2.01,4.2][p.m],.021,[.106,.202,.312][p.m]]];
    for(const [ratio,level,duration] of partials){
      if(hz*ratio>=audio.sampleRate/2)continue;
      const o=audio.createOscillator(),g=audio.createGain();
      o.frequency.value=hz*ratio;
      g.gain.setValueAtTime(.0001,t);
      g.gain.exponentialRampToValueAtTime(level,t+.004);
      g.gain.exponentialRampToValueAtTime(.0001,t+duration);
      o.connect(g).connect(audio.destination);
      o.start(t);o.stop(t+duration+.01);
    }
  };
}
