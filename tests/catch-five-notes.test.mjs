import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,universe,advance,transfer} from '../site/catch/physics.mjs';
import {readSession,writeSession} from '../site/catch/session.mjs';

const seed=1765821153;
const bells=entries=>entries.map(([x,y,m])=>[x,y,x,y,m,1]);
const rooms=[
 bells([[93,304,0],[212,209,0],[384,315,0],[541,209,0],[768,309,0],[119,214,1],[206,298,1],[338,221,1],[487,326,1],[448,224,2],[591,230,2],[657,315,2],[269,212,2],[314,315,2],[735,230,2],[675,228,1],[787,208,0],[821,175,1],[844,307,1],[866,181,2],[878,271,2]]),
 bells([[305,233,0],[470,28,1],[750,137,2]]),
 bells([[117,115,2],[169,133,2],[331,334,2],[146,275,2],[464,103,2],[452,364,2],[544,410,2],[596,280,1],[564,262,1],[588,231,1],[411,230,0],[728,268,0],[765,187,0],[788,180,0],[763,166,0],[217,206,0]]),
 [[12,420,150,495,0,0],[200,510,340,485,1,0],[535,512,665,490,2,0]],
 [[30,381,80,381,0,0],[170,377,247,376,1,0],[316,378,376,378,2,0],[578,374,632,375,1,0],[453,374,519,374,0,0],[697,411,768,410,2,0]],
 [],
 [[125,472,184,474,0,0],[244,490,291,491,0,0],[342,506,384,501,1,0],[439,511,494,483,2,0],[573,464,573,464,2,1]],
 [[35,502,175,502,0,0],[205,510,325,510,1,0],[365,510,465,510,2,0],[525,510,605,510,1,0],[695,510,755,510,0,0]]
];
const unpack=([x,y,u,v,m,k])=>({x,y,u,v,m,bell:!!k});
const pack=p=>[p.x,p.y,p.u,p.v,p.m,+p.bell];
function finish(ball,parts,world){
 for(let i=0;i<7200;i++){
  const r=advance(ball,parts,world);
  if(r.exit)return transfer(ball);
  if(r.timeout)break;
 }
 throw Error('Room has no exit');
}

test('Five notes: completed replay preserves all eight rooms and exact collision ticks',()=>{
 const deps={initial,universe,unpack,finish};
 const handoff=readSession('#'+btoa(JSON.stringify([1,seed,rooms.slice(0,7)])),deps);
 const hash=writeSession(seed,handoff.rooms,rooms[7].map(unpack),pack);
 const replay=readSession(hash,deps);
 assert.equal(replay.complete,true);
 assert.equal(replay.seed,seed);
 assert.deepEqual(replay.start,handoff.start);
 assert.deepEqual([...replay.rooms,replay.parts].map(room=>room.map(pack)),rooms);
 const ball={...replay.start},world=universe(replay.seed),hits=[];
 let exit=null;
 for(let i=0;i<7200;i++){
  const r=advance(ball,replay.parts,world);
  for(const index of r.hits)hits.push([index,ball.t]);
  if(r.exit){exit=ball.t;break;}
  if(r.timeout)break;
 }
 assert.deepEqual(hits,[[0,122],[1,351],[2,502],[3,689],[4,858]]);
 assert.equal(exit,1232);
});
