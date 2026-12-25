import {H} from './physics.mjs';
import {contactGate} from './contact-gate.mjs';

// Semitones relative to C4. Preserve the tuning of the original game.
const names=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
export function pitch(p){
  const n=p.bell?Math.round((H-p.y)/45)+p.m*3:
    Math.round(12*Math.log2(240/Math.max(40,Math.hypot(p.u-p.x,p.v-p.y))));
  const index=((n%12)+12)%12;
  const octave=4+Math.floor(n/12);
  return {n,hz:261.63*2**(n/12),name:names[index]+octave,
    color:`hsl(${index*30} 78% ${Math.max(52,Math.min(82,64+(octave-4)*5))}%)`};
}

export function score(hits,parts){
  const accept=contactGate();
  return hits.filter(({index,time})=>accept(index,time)).map(({index,tick,time})=>({index,tick,time,...pitch(parts[index]),bell:!!parts[index].bell}));
}
