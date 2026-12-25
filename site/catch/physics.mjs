// Version 1 reflects at walls; version 2 has open boundaries.
export const W=900,H=540,dt=1/240,R=9;
export function universe(seed,version=1){
 let s=seed>>>0;
 function random(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
 const g=[0,-1,1,1][Math.floor(random()*4)]*(90+random()*210);
 const attraction=120000+random()*850000;
 const materials=Array.from({length:3},(_,i)=>({bounce:[.32,.65,.95][i]+random()*.35,mass:.25+random()*1.7}));
 return {g,attraction,materials,version};
}
export function initial(){return {x:12,y:270,vx:205,vy:-32,t:0}}
export function advance(b,parts,world){
 let ax=0,ay=world.g;
 for(const p of parts){
  const dx=(p.x+p.u)/2-b.x,dy=(p.y+p.v)/2-b.y;
  const k=world.attraction*world.materials[p.m].mass*(p.bell?3:1)/Math.pow(dx*dx+dy*dy+2500,1.5);
  ax+=dx*k;ay+=dy*k;
 }
 b.vx+=ax*dt;b.vy+=ay*dt;
 const speed=Math.hypot(b.vx,b.vy);if(speed>850){b.vx*=850/speed;b.vy*=850/speed}
 b.x+=b.vx*dt;b.y+=b.vy*dt;b.t++;
 const hits=[];
 for(let i=0;i<parts.length;i++){
  const p=parts[i],dx=p.u-p.x,dy=p.v-p.y;
  const f=Math.max(0,Math.min(1,((b.x-p.x)*dx+(b.y-p.y)*dy)/(dx*dx+dy*dy||1)));
  const x=b.x-p.x-f*dx,y=b.y-p.y-f*dy,d=Math.hypot(x,y),r=R+(p.bell?10:4);
  if(d>=r||d<1e-8)continue;
  const nx=x/d,ny=y/d,v=b.vx*nx+b.vy*ny;
  b.x+=nx*(r-d);b.y+=ny*(r-d);
  if(v<0){const j=(1+world.materials[p.m].bounce)*v;b.vx-=nx*j;b.vy-=ny*j;if(v< -12)hits.push(i)}
 }
 if(world.version===2){
  const lost=b.y<R?'top':b.y>H-R?'bottom':b.x<R?'left':null;
  if(lost)return {hits,exit:false,timeout:false,lost};
 }else{
  if(b.y<R){b.y=R;b.vy=Math.abs(b.vy)*.91}
  if(b.y>H-R){b.y=H-R;b.vy=-Math.abs(b.vy)*.91}
  if(b.x<R){b.x=R;b.vx=Math.abs(b.vx)*.91}
 }
 return {hits,exit:b.x>=W-R&&b.vx>0,timeout:b.t>=240*30};
}
export function transfer(b){return {x:R,y:b.y,vx:b.vx,vy:b.vy,t:0}}
