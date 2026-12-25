import {forecast,pick,transform} from './editor.mjs';
import {editorUI} from './ru.mjs';

export function liveEditor(canvas,shape,redraw){
  const option=document.createElement('option');
  option.value='move';option.textContent=editorUI.move;shape.add(option,2);
  const label=document.createElement('label'),toggle=document.createElement('input');
  toggle.type='checkbox';toggle.checked=true;toggle.onchange=redraw;
  label.append(toggle,' '+editorUI.trajectory);canvas.previousElementSibling.append(label);
  let cacheKey='',prediction;
  function preview(c,start,parts,world){
    if(!toggle.checked)return;
    const key=JSON.stringify([start,parts,world]);
    if(key!==cacheKey){prediction=forecast(start,parts,world);cacheKey=key;}
    c.save();c.beginPath();c.setLineDash([5,6]);c.lineWidth=2;
    c.strokeStyle=prediction.exit?'#91eddaaa':'#ffb19baa';
    c.moveTo(...prediction.points[0]);
    for(const point of prediction.points)c.lineTo(...point);
    c.stroke();c.setLineDash([]);
    c.fillStyle='#ffe2a9';
    for(const hit of prediction.hits){c.beginPath();c.arc(hit.x,hit.y,3,0,Math.PI*2);c.fill();}
    c.restore();
  }
  function handles(c,parts){
    if(shape.value!=='move')return;
    c.save();c.lineWidth=1.5;c.strokeStyle='#fff0c8';c.fillStyle='#152338';
    for(const p of parts){
      for(const [x,y] of p.bell?[[p.x,p.y]]:[[p.x,p.y],[p.u,p.v]]){
        c.beginPath();c.arc(x,y,p.bell?15:6,0,Math.PI*2);if(!p.bell)c.fill();c.stroke();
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
  return {preview,handles,begin,moved};
}
