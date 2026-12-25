import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,initial,universe,transfer,R,W,H} from '../site/catch/physics.mjs';
import {forecast} from '../site/catch/editor.mjs';
import {readSession,writeSession} from '../site/catch/session.mjs';
const cases={left:{x:R,vx:-100},top:{y:R,vy:-100},bottom:{y:H-R,vy:100}};
for(const [side,change] of Object.entries(cases))test(`open ${side} ends flight and forecast on the same tick`,()=>{
 const start=Object.freeze({...initial(),...change}),world=universe(42,2),b={...start};
 const r=advance(b,[],world),f=forecast(start,[],world);
 assert.equal(r.lost,side);assert.equal(r.exit,false);assert.equal(r.timeout,false);
 assert.equal(f.lost,side);assert.deepEqual(f.end,b);assert.equal(b.t,1);
 assert.deepEqual(f.points.at(-1),[b.x,b.y]);
 const old={...start},legacy=advance(old,[],universe(42));
 assert.ok(!legacy.lost);assert.ok(old.x>=R&&old.y>=R&&old.y<=H-R);
});
test('right exit transfers safely through the left entrance',()=>{
 const world=universe(42,2),b={...initial(),x:W-R};
 assert.equal(advance(b,[],world).exit,true);
 const next=transfer(b);assert.equal(next.x,R);assert.ok(!advance(next,[],world).lost);
});
test('timeout remains distinct from losing a ball',()=>{
 const r=advance({...initial(),t:7199},[],universe(42,2));
 assert.equal(r.timeout,true);assert.ok(!r.lost);assert.ok(!r.exit);
});
test('session restores rules before checking each room',()=>{
 const deps={initial,universe,unpack:x=>x,finish:(b,ps,w)=>{assert.equal(w.version,2);return b}};
 const hash=writeSession(42,[],[],x=>x,2);
 const s=readSession(hash,deps);assert.equal(s.version,2);
 assert.throws(()=>writeSession(42,[],[],x=>x,3));
 assert.throws(()=>readSession('#'+btoa('[3,42,[]]'),deps));
});
