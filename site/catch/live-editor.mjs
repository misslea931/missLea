import {forecast,pick,transform} from './editor.mjs';
import {editorUI,scoreUI,ru} from './ru.mjs';
import {pitch,score} from './pitch.mjs';
import {dt} from './physics.mjs';

export function liveEditor(canvas,shape,redraw){
  const option=document.createElement('option');
  option.value='move';option.textContent=editorUI.move;shape.add(option,2);
  const row=canvas.previousElementSibling;
  function checkbox(title){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.checked=true;input.onchange=redraw;
    label.append(input,' '+title);row.append(label);return input;
  }
  const toggle=checkbox(editorUI.trajectory),notes=checkbox(scoreUI.notes);
  const strip=document.createElement('div'),timeline=document.createElement('canvas'),caption=document.createElement('div');
  timeline.width=900;timeline.height=76;
  timeline.style.cssText='margin:4px 0;cursor:default;touch-action:auto;border-radius:10px';
  caption.className='hint';caption.style.cssText='font-size:14px;overflow-wrap:anywhere';
  strip.append(timeline,caption);canvas.before(strip);
  const ctx=timeline.getContext('2d');
  let cacheKey='',prediction,rendered=null;
  function showScore(parts){
    if(rendered===prediction)return;
    rendered=prediction;
    const list=score(prediction.hits,parts),duration=Math.max(dt,prediction.end.t*dt);
    ctx.clearRect(0,0,900,76);ctx.font='13px system-ui';ctx.textAlign='center';
    ctx.fillStyle='#a7bdc8';ctx.fillText('0'+ru.seconds,24,69);ctx.fillText(duration.toFixed(2)+ru.seconds,862,69);
    ctx.fillStyle='#405469';ctx.fillRect(24,46,852,1);
    const lanes=[-100,-100];
    for(const n of list){
      const x=24+852*n.time/duration;
      ctx.fillStyle=n.color;ctx.fillRect(x-1,39,2,14);
      const lane=lanes.findIndex(last=>x-last>38);
      if(lane>=0){ctx.fillText(n.name,x,16+18*lane);lanes[lane]=x;}
    }
    caption.textContent=list.length?scoreUI.hits+list.slice(0,48).map(n=>n.name).join(' · ')+(list.length>48?' … ('+list.length+')':''):scoreUI.silent;
    timeline.setAttribute('aria-label',caption.textContent+scoreUI.duration+duration.toFixed(2)+ru.seconds);
  }
  function preview(c,start,parts,world){
    strip.hidden=!notes.checked;
    if(!toggle.checked&&!notes.checked)return;
    const key=JSON.stringify([start,parts,world]);
    if(key!==cacheKey){prediction=forecast(start,parts,world);cacheKey=key;}
    if(notes.checked)showScore(parts);
    if(!toggle.checked)return;
    c.save();c.beginPath();c.setLineDash([5,6]);c.lineWidth=2;
    c.strokeStyle=prediction.exit?'#91eddaaa':'#ffb19baa';
    c.moveTo(...prediction.points[0]);
    for(const point of prediction.points)c.lineTo(...point);
    c.stroke();c.setLineDash([]);
    for(const hit of prediction.hits){c.fillStyle=notes.checked?pitch(parts[hit.index]).color:'#ffe2a9';c.beginPath();c.arc(hit.x,hit.y,3,0,Math.PI*2);c.fill();}
    c.restore();
  }
  function handles(c,parts){
    c.save();
    if(notes.checked){
      c.font='bold 15px system-ui';c.textAlign='center';c.textBaseline='middle';
      for(const p of parts){
        const n=pitch(p),x=Math.max(26,Math.min(874,(p.x+p.u)/2)),mid=(p.y+p.v)/2,y=mid<35?mid+26:mid-23;
        c.fillStyle='#101823ef';c.fillRect(x-24,y-10,48,20);
        c.fillStyle=n.color;c.fillText(n.name,x,y);
      }
    }
    if(shape.value==='move'){
      c.lineWidth=1.5;c.strokeStyle='#fff0c8';c.fillStyle='#152338';
      for(const p of parts){
        for(const [x,y] of p.bell?[[p.x,p.y]]:[[p.x,p.y],[p.u,p.v]]){
          c.beginPath();c.arc(x,y,p.bell?15:6,0,Math.PI*2);if(!p.bell)c.fill();c.stroke();
        }
      }
    }
    c.restore();
  }
  function begin(parts,x,y,id){
    const target=pick(parts,x,y);
    return target?{...target,x,y,id,original:parts[target.index]}:null;
  }
  function moved(parts,drag,x,y){
    const next=parts.slice();
    next[drag.index]=transform(drag.original,drag.handle,x-drag.x,y-drag.y);
    return next;
  }
  shape.addEventListener('change',()=>{canvas.style.cursor=shape.value==='move'?'grab':'crosshair';redraw();});
  return {preview,handles,begin,moved,notes,strip};
}
