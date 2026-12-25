import {advance,dt,W,H} from './physics.mjs';

// A prediction never advances the live ball or changes the room.
export function forecast(start,parts,world){
  const b={...start},points=[[b.x,b.y]],hits=[];
  for(let n=0;n<7200;n++){
    const result=advance(b,parts,world);
    const stop=result.exit||result.timeout||result.lost;
    if(b.t%4===0||result.hits.length||stop)points.push([b.x,b.y]);
    for(const index of result.hits)hits.push({index,tick:b.t,time:b.t*dt,x:b.x,y:b.y});
    if(stop)return {points,hits,end:b,exit:result.exit,lost:result.lost??null,timeout:result.timeout};
  }
  return {points,hits,end:b,exit:false,lost:null,timeout:true};
}

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function pick(parts,x,y,radius=16){
  for(let i=parts.length-1;i>=0;i--){
    const p=parts[i],dx=p.u-p.x,dy=p.v-p.y;
    const a=Math.hypot(x-p.x,y-p.y),b=Math.hypot(x-p.u,y-p.v);
    if(!p.bell&&Math.min(a,b)<=Math.min(radius,Math.hypot(dx,dy)/3))return {index:i,handle:a<=b?'start':'end'};
    const f=clamp(((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy||1),0,1);
    if(Math.hypot(x-p.x-f*dx,y-p.y-f*dy)<=radius)return {index:i,handle:'move'};
  }
  return null;
}

// Use the original coordinates throughout a gesture to avoid accumulated drift.
export function transform(p,handle,dx,dy){
  dx=Math.round(dx);dy=Math.round(dy);
  if(p.bell||handle==='move'){
    dx=clamp(dx,-Math.min(p.x,p.u),W-Math.max(p.x,p.u));
    dy=clamp(dy,-Math.min(p.y,p.v),H-Math.max(p.y,p.v));
    return {...p,x:p.x+dx,y:p.y+dy,u:p.u+dx,v:p.v+dy};
  }
  const q=handle==='start'?{...p,x:clamp(p.x+dx,0,W),y:clamp(p.y+dy,0,H)}:{...p,u:clamp(p.u+dx,0,W),v:clamp(p.v+dy,0,H)};
  return Math.hypot(q.x-q.u,q.y-q.v)>=10?q:p;
}
