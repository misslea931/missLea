import {boundaryUI} from './ru.mjs';
// Small bitmap lettering, independent of installed fonts.
const glyphs={
 G:[14,17,16,23,17,17,14],A:[14,17,17,31,17,17,17],
 M:[17,27,21,21,17,17,17],E:[31,16,16,30,16,16,31],
 O:[14,17,17,17,17,17,14],V:[17,17,17,17,17,10,4],
 R:[30,17,17,30,20,18,17]
};
const edges={left:boundaryUI.left,top:boundaryUI.top,bottom:boundaryUI.bottom};
export function lossMessage(side){return boundaryUI.loss(edges[side])}
export function gameOver(c,side){
 if(!Object.hasOwn(edges,side))return;
 c.save();
 c.fillStyle='#0b1323ed';c.fillRect(212,202,476,136);
 c.strokeStyle='#ffae85';c.lineWidth=3;c.strokeRect(215,205,470,130);
 function letters(y,color){
  c.fillStyle=color;
  [...'GAME OVER'].forEach((letter,i)=>{
   glyphs[letter]?.forEach((row,j)=>{
    for(let k=0;k<5;k++)if(row&(16>>k))c.fillRect(238+i*48+k*8,y+j*8,8,8);
   });
  });
 }
 letters(232,'#8e3b58');letters(227,'#ffcb86');
 c.fillStyle='#e7edf7';c.font='bold 17px monospace';c.textAlign='center';c.textBaseline='middle';
 c.fillText(boundaryUI.caption(edges[side]),450,310);
 c.restore();
}
