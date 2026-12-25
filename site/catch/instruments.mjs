import {contours} from './contours.mjs';
import {ru} from './ru.mjs';
// Optional instruments. Rendering and sound only; no simulation state changes.
export function instruments(canvas, redraw) {
 const row=document.createElement('div');row.className='row';
 const title=document.createElement('strong');title.textContent=ru.glasses;row.append(title);
 for(const name of [ru.field,ru.rings,ru.vectors,ru.music]){
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';label.append(input,' '+name);row.append(label);
 }
 canvas.before(row);
 const [combined,rings,vectors,music]=row.querySelectorAll('input');
 music.checked=true;
 combined.onchange=rings.onchange=vectors.onchange=redraw;
 const layer=document.createElement('canvas');layer.width=canvas.width;layer.height=canvas.height;
 const ctx=layer.getContext('2d');let last='';
 function field(c,parts,w,colors){
  if(!combined.checked&&!rings.checked&&!vectors.checked)return;
  const key=JSON.stringify([combined.checked,rings.checked,vectors.checked,parts,w,colors]);
  if(key!==last){
   ctx.clearRect(0,0,layer.width,layer.height);
   const sources=parts.map(p=>({x:(p.x+p.u)/2,y:(p.y+p.v)/2,a:w.attraction*w.materials[p.m].mass*(p.bell?3:1),color:colors[p.m]}));
   if(combined.checked)contours(ctx,sources,layer.width,layer.height);
   if(rings.checked)for(const p of sources){
    const scale=Math.sqrt(Math.abs(p.a)/1000000);
    for(const r of [14,22,32,45,63,88,124,176,250,355]){
     const radius=r*Math.sqrt(scale);
     ctx.globalAlpha=Math.min(.48,.08+.24*scale)/(1+radius/125);
     ctx.strokeStyle=p.color;ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(p.x,p.y,radius,0,2*Math.PI);ctx.stroke();
    }
   }
   ctx.globalAlpha=.72;ctx.strokeStyle='#c2dfef';ctx.lineWidth=1.25;
   if(vectors.checked)for(let x=15;x<layer.width;x+=30)for(let y=15;y<layer.height;y+=30){
    let ax=0,ay=w.g;
    for(const p of sources){const dx=p.x-x,dy=p.y-y,k=p.a/Math.pow(dx*dx+dy*dy+2500,1.5);ax+=dx*k;ay+=dy*k}
    const a=Math.hypot(ax,ay),l=13*Math.tanh(a/260);if(l<.6)continue;
    const u=ax/a,v=ay/a,h=Math.min(3.5,l*.4),tx=x+u*l*.5,ty=y+v*l*.5;
    ctx.beginPath();ctx.moveTo(x-u*l*.5,y-v*l*.5);ctx.lineTo(tx,ty);ctx.lineTo(tx-h*u+h*v*.6,ty-h*v-h*u*.6);ctx.moveTo(tx,ty);ctx.lineTo(tx-h*u-h*v*.6,ty-h*v+h*u*.6);ctx.stroke();
   }
   ctx.globalAlpha=1;last=key;
  }
  c.drawImage(layer,0,0);
 }
 const previous=new WeakMap();
 function strike(audio,p){
  if(!audio||!music.checked)return;
  const t=audio.currentTime;if(t-(previous.get(p)??-1)<.045)return;previous.set(p,t);
  const length=Math.hypot(p.u-p.x,p.v-p.y);
  const note=Math.round(12*Math.log2(240/Math.max(40,length)));
  const hz=261.63*2**(note/12);
  const tones=[[1,3.8],[1,2.01],[1,4.2]][p.m];
  tones.forEach((ratio,i)=>{
   const o=audio.createOscillator(),g=audio.createGain(),duration=[.22,.42,.65][p.m]*(i?.48:1);
   o.frequency.value=hz*ratio;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(i?.021:.073,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
   o.connect(g).connect(audio.destination);o.start(t);o.stop(t+duration+.01);
  });
 }
 return {field,strike,music};
}
