import {pitch} from './pitch.mjs';
import {contactGate} from './contact-gate.mjs';

// Each room starts with a fresh gate, just like its predicted score.
export function createVoice(){
  let accept=contactGate();
  function play(audio,p,enabled,time=audio?.currentTime){
    if(!audio||!enabled||!accept(p,time))return;
    const t=audio.currentTime;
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
  }
  play.reset=()=>{accept=contactGate();};
  return play;
}
