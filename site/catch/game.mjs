import {W,H,R,dt,universe,initial,advance,transfer} from './physics.mjs';
import {instruments} from './instruments.mjs';
import {readSession,writeSession} from './session.mjs';
import {liveEditor} from './live-editor.mjs';
import {pitch} from './pitch.mjs';
import {ru,ui,editorUI} from './ru.mjs';
import {gameOver,lossMessage} from './game-over.mjs';
const $=id=>document.getElementById(id),canvas=$('field'),c=canvas.getContext('2d');
for(const el of document.querySelectorAll('[data-ui]'))el.textContent=ui[el.dataset.ui];
for(const el of document.querySelectorAll('[data-ru]'))el.textContent=ru[el.dataset.ru];
for(const el of document.querySelectorAll('[data-label]'))el.setAttribute('aria-label',ui[el.dataset.label]);
document.title=ru.title+' · Miss Lea';$('cmd').placeholder=ui.example;
const colors=['#ffbe68','#7fe3cc','#c69bff'];
const tools=instruments(canvas,draw);
const editor=liveEditor(canvas,$('shape'),draw);
const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
let version=2,lost=null,seed=randomSeed(),world,rooms=[],start=initial(),parts=[],ball,paths=[],path=[],running=false,done=false,won=false,drag=null,ghost=null,history=[],log=[],audio,replaying=false,scene=0,previous=0,acc=0;
const say=s=>$('status').textContent=s;
function pack(p){return [p.x,p.y,p.u,p.v,p.m,+p.bell]}
function unpack(a){if(!Array.isArray(a)||a.length!==6||!a.every(Number.isInteger))throw Error();const [x,y,u,v,m,k]=a;if(Math.min(x,y,u,v,m,k)<0||x>W||u>W||y>H||v>H||m>2||k>1||(k&&(x!==u||y!==v)))throw Error();return {x,y,u,v,m,bell:!!k}}
function finish(b,ps,w){for(let i=0;i<7200;i++){const r=advance(b,ps,w);if(r.exit)return transfer(b);if(r.timeout||r.lost)break}throw Error(ru.unfinished)}
function setWorld(){world=universe(seed,version);const hint=document.querySelector('[data-ui="hint"]');if(hint)hint.textContent=ui.hint+(version===2?' Вылет слева, сверху или снизу завершает попытку.':' В этой вселенной стены отражают шарик.')}
function load(){let warning='',complete=false;try{if(location.hash){({version,seed,rooms,start,parts,complete}=readSession(location.hash,{initial,universe,unpack,finish}))}}catch{warning=ru.broken}setWorld();reset(false);if(complete){won=true;controls();say(ru.complete)}else if(warning)say(warning)}
function controls(){const locked=replaying||!!drag;$('room').textContent=(replaying?ru.replay:ru.room)+(replaying?scene+1:rooms.length+1)+' / 8';$('run').textContent=running?ru.pause:done?ru.again:ru.run;$('run').disabled=!!drag;$('pass').textContent=rooms.length===7?ru.share:ru.pass;$('pass').disabled=locked||!won;$('replay').disabled=locked||!won;for(const id of ['undo','clear','shape','material','cmd','step'])$(id).disabled=locked;$('undo').disabled=locked||!history.length;$('clear').disabled=locked||!parts.length}
function observe(){const b=ball;$('obs').textContent=`${ru.time}${(b.t*dt).toFixed(2)}${ru.seconds} · x=${b.x.toFixed(1)} y=${b.y.toFixed(1)} · vx=${b.vx.toFixed(1)} vy=${b.vy.toFixed(1)}\n`+active().map((p,i)=>`${i+1}. ${p.bell?ru.bell:ru.board} ${p.x} ${p.y} ${p.bell?'':p.u+' '+p.v+' '}${p.m+1}`).join('\n')+'\n'+log.slice(-12).join('\n')}
function active(){return replaying&&scene<rooms.length?rooms[scene]:parts}
function reset(keep=true){tools.resetVoice();if(keep&&!replaying&&path.length>1){paths.push(path);paths=paths.slice(-5)}lost=null;replaying=false;running=done=won=false;ball={...start};path=[[ball.x,ball.y]];log=[];drag=ghost=null;acc=0;$('sharing').hidden=true;say(ru.ready);controls();observe();draw()}
function line(a,b,color,width){c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke()}
function circle(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
function trace(a,color){if(a.length<2)return;c.beginPath();c.moveTo(...a[0]);for(const pt of a.slice(1))c.lineTo(...pt);c.lineWidth=1.6;c.strokeStyle=color;c.stroke()}
function paint(p){
  const musical=editor.notes.checked,color=musical?pitch(p).color:colors[p.m];
  if(p.bell){
    circle(p.x,p.y,11,color);circle(p.x,p.y,7,'#162638');circle(p.x,p.y+3,3,color);
    if(musical)for(let i=0;i<=p.m;i++)circle(p.x+(i-p.m/2)*4,p.y-3,1.3,color);
  }else{
    line([p.x,p.y],[p.u,p.v],color,8);
    line([p.x,p.y-2],[p.u,p.v-2],'#ffffff55',1.8);
    if(musical&&p.m){
      c.save();c.setLineDash(p.m===1?[4,6]:[.1,6]);
      line([p.x,p.y],[p.u,p.v],'#10182399',2.5);c.restore();
    }
  }
}
function draw(){
  c.clearRect(0,0,W,H);c.lineCap='round';
  for(let x=30;x<W;x+=30)for(let y=30;y<H;y+=30)circle(x,y,1,'#324658');
  const visible=ghost??active();
  tools.field(c,visible,world,colors);
  c.setLineDash([6,9]);line([W-8,12],[W-8,H-12],'#7fe3cc77',2);c.setLineDash([]);
  if($('traces').checked){if(!replaying)for(const a of paths)trace(a,'#93b7d24d');trace(path,'#f9d99d99')}
  editor.strip.style.visibility=replaying?'hidden':'visible';
  editor.strip.hidden=!editor.notes.checked;
  if(!replaying&&!running)editor.preview(c,start,visible,world);
  visible.forEach((p,i)=>{if(ghost&&i===(drag.index??parts.length))c.globalAlpha=.72;paint(p);c.globalAlpha=1});
  if(!replaying&&!running)editor.handles(c,visible);
  const shown=ghost?start:ball;
  c.shadowBlur=16;c.shadowColor='#ffcf88';circle(shown.x,shown.y,R,'#ffe0a2');c.shadowBlur=0;circle(shown.x-3,shown.y-3,2.5,'white');
  if(lost&&!drag)gameOver(c,lost);
}
function soundOn(){try{audio??=new AudioContext();audio.resume()}catch{}}
function tick(){
 const ps=active(),r=advance(ball,ps,world);
 if(ball.t%4===0||r.exit||r.lost||r.timeout)path.push([ball.x,ball.y]);
 for(const i of r.hits){tools.strike(audio,ps[i],ball.t*dt);log.push(`${(ball.t*dt).toFixed(2)}${ru.seconds} · ${ru.contact}${i+1} → ${Math.round(ball.vx)}, ${Math.round(ball.vy)}`)}
 if(r.exit||r.timeout||r.lost){
  if(replaying&&r.exit&&scene<rooms.length){scene++;tools.resetVoice();ball=transfer(ball);path=[[ball.x,ball.y]];log=[];controls();return true}
  running=false;done=true;won=r.exit;lost=r.lost??null;const was=replaying;replaying=false;
  say(lost?lossMessage(lost):won?(was?ru.finished:rooms.length===7?ru.eighth:ru.success):ru.timeout);
  controls();observe();return false;
 }
 return true;
}
function frame(now){if(running){acc+=Math.min(.08,(now-previous)/1000);while(acc>=dt){acc-=dt;if(!tick())break}draw();observe()}previous=now;requestAnimationFrame(frame)}
$('run').onclick=()=>{soundOn();if(done)reset();running=!running;say(running?ru.watch:ru.paused);controls();draw()};$('reset').onclick=()=>reset();$('step').onclick=()=>{soundOn();if(done)reset();running=false;for(let i=0;i<120;i++)if(!tick())break;if(!done)say(ru.stepped);controls();observe();draw()};
$('traces').onchange=draw;$('forget').onclick=()=>{paths=[];draw()};
function edit(next){if(replaying||drag)return;if(next.length>24){say(ru.full);return}history.push(parts);history=history.slice(-60);parts=next;reset();say(ru.changed)}
$('undo').onclick=()=>{if(history.length){parts=history.pop();reset()}};$('clear').onclick=()=>edit([]);
function point(e){const a=canvas.getBoundingClientRect();return [Math.max(0,Math.min(W,Math.round((e.clientX-a.left)*W/a.width))),Math.max(0,Math.min(H,Math.round((e.clientY-a.top)*H/a.height)))]}
function distance(p,x,y){const dx=p.u-p.x,dy=p.v-p.y,f=Math.max(0,Math.min(1,((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x-p.x-f*dx,y-p.y-f*dy)}
canvas.onpointerdown=e=>{
  if(replaying||drag||e.button!==0)return;
  const [x,y]=point(e),mode=$('shape').value,m=$('material').selectedIndex;
  if(mode==='erase'){const i=parts.findLastIndex(p=>distance(p,x,y)<20);if(i>=0)edit(parts.filter((_,j)=>j!==i));return}
  if(mode==='bell'){edit([...parts,{x,y,u:x,v:y,m,bell:true}]);return}
  if(mode==='move'){
    drag=editor.begin(parts,x,y,e.pointerId);
    if(!drag){say(editorUI.pick);return}
  }else{
    if(parts.length>=24){say(ru.full);return}
    drag={x,y,m,id:e.pointerId};
  }
  canvas.setPointerCapture(e.pointerId);running=false;controls();draw();
};
function proposed(u,v){
  if(drag.original)return editor.moved(parts,drag,u,v);
  const {x,y,m}=drag;
  return Math.hypot(x-u,y-v)>=10?[...parts,{x,y,u,v,m,bell:false}]:null;
}
canvas.onpointermove=e=>{if(drag?.id!==e.pointerId)return;ghost=proposed(...point(e));draw()};
canvas.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return;
  const next=proposed(...point(e)),d=drag;
  drag=ghost=null;controls();
  if(!next){say(ru.longer);draw();return}
  if(d.original&&pack(next[d.index]).every((v,i)=>v===pack(d.original)[i])){draw();return}
  edit(next);
};
function cancelDrag(e){if(drag?.id!==e.pointerId)return;drag=ghost=null;controls();draw()}
canvas.onpointercancel=canvas.onlostpointercapture=cancelDrag;
$('editor').onsubmit=e=>{e.preventDefault();if(replaying||drag)return;try{const [cmd,...args]=$('cmd').value.trim().toLowerCase().split(/\s+/),a=args.map(Number);let p;if(cmd===ru.bell&&a.length===3)p=unpack([a[0],a[1],a[0],a[1],a[2]-1,1]);else if(cmd===ru.board&&a.length===5&&Math.hypot(a[0]-a[2],a[1]-a[3])>=10)p=unpack([...a.slice(0,4),a[4]-1,0]);else throw Error();edit([...parts,p]);$('cmd').value=''}catch{say(ru.invalid)}};
$('pass').onclick=()=>{if(!won||replaying)return;try{$('link').value=location.href.split('#')[0]+writeSession(seed,rooms,parts,pack,version);$('sharing').querySelector('p').textContent=rooms.length===7?ru.finalLink:ru.nextLink;$('sharing').hidden=false;$('link').select()}catch{say(ru.linkError)}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('link').value);say(ru.copied)}catch{$('link').select();say(ru.manual)}};
$('replay').onclick=()=>{if(!won)return;soundOn();tools.resetVoice();scene=0;lost=null;replaying=running=true;done=won=false;ball=initial();path=[[ball.x,ball.y]];acc=0;log=[];drag=ghost=null;say(ru.first);controls();draw();observe()};
$('new').onclick=()=>{if((parts.length||rooms.length)&&!confirm(ru.confirm))return;window.history.replaceState(null,'',location.pathname+location.search);seed=randomSeed();version=2;setWorld();rooms=[];parts=[];history=[];paths=[];start=initial();reset(false)};
window.addEventListener('hashchange',()=>location.reload());load();requestAnimationFrame(frame);
