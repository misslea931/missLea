// Equipotential contours of the combined object field. No simulation changes.
export function contours(ctx,sources,width,height){
 if(!sources.length)return;
 const step=6,nx=Math.ceil(width/step)+1,ny=Math.ceil(height/step)+1;
 const grid=new Float64Array(nx*ny);
 let lo=Infinity,hi=-Infinity;
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  let value=0;
  for(const p of sources){const dx=i*step-p.x,dy=j*step-p.y;value+=p.a/Math.sqrt(dx*dx+dy*dy+2500)}
  grid[j*nx+i]=value;lo=Math.min(lo,value);hi=Math.max(hi,value);
 }
 if(!(hi>lo))return;
 const gap=(hi-lo)/17;
 ctx.save();ctx.strokeStyle='#94ded7';ctx.lineWidth=1.15;
 for(let k=1;k<=17;k++){
  const level=lo+(k-.5)*gap;
  ctx.globalAlpha=k%4===0?.48:.29;ctx.beginPath();
  for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
   const q=j*nx+i,a=grid[q],b=grid[q+1],c=grid[q+nx+1],d=grid[q+nx];
   if(level<=Math.min(a,b,c,d)||level>Math.max(a,b,c,d))continue;
   const x=i*step,y=j*step,points=[];
   if((a>=level)!==(b>=level))points.push([x+step*(level-a)/(b-a),y]);
   if((b>=level)!==(c>=level))points.push([x+step,y+step*(level-b)/(c-b)]);
   if((c>=level)!==(d>=level))points.push([x+step*(level-d)/(c-d),y+step]);
   if((d>=level)!==(a>=level))points.push([x,y+step*(level-a)/(d-a)]);
   if(points.length===4&&(a-level)*(c-level)<(b-level)*(d-level))points.push(points.shift());
   for(let z=0;z+1<points.length;z+=2){ctx.moveTo(...points[z]);ctx.lineTo(...points[z+1])}
  }
  ctx.stroke();
 }
 ctx.restore();
}
