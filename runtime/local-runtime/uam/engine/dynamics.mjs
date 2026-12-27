// Append-only index of an already authorized prefix. Time units are supplied by the caller.
export function randomFor(seed) {
  // A deterministic pair of 32 bit draws for reproducible numerical experiments.
  let s=seed>>>0
  function word(){
    s=(s+0x6d2b79f5)|0
    let x=Math.imul(s^(s>>>15),s|1)
    x^=x+Math.imul(x^(x>>>7),x|61)
    return (x^(x>>>14))>>>0
  }
  return ()=>((word()>>>5)*67108864+(word()>>>6))/9007199254740992
}
export function words(text){
  return [...new Set(text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[])]
}
export class Tape {
  constructor(at){this.first=at;this.last=at;this.gaps=0;this.list=[]}
  push(at,item){
    if(at<this.last)throw Error('unordered tape')
    if(at>this.last)this.gaps++
    this.last=at;this.list.push(item)
  }
  distance(now,unit){
    const interval=this.gaps?(this.last-this.first)/this.gaps:unit
    return (now-this.last)/interval
  }
}
function lower(a,id){
  let l=0,r=a.length
  while(l<r){const m=Math.floor((l+r)/2);if(a[m]<id)l=m+1;else r=m}
  return l
}
const base=Math.LN2
// A tape's integral mass and its inverse CDF. Ranks are one-based, newest first.
export function bin(rank,idle){return Math.log1p(1/(rank+idle))}
export function rankAt(n,idle,u){
  return Math.min(n,1+Math.floor((1+idle)*Math.expm1(u*Math.log1p(n/(1+idle)))))
}
export class Dynamics {
  constructor(unit){
    if(!(Number.isFinite(unit)&&unit>0))throw Error('supply the cold observation interval')
    this.unit=unit;this.nodes=[];this.index=new Map();this.all=null;this.last=-Infinity
  }
  add(at,features=[],family=this.nodes.length,form=this.nodes.length){
    if(!Number.isFinite(at)||at<this.last)throw Error('out of order')
    const keys=[...new Set(features)],id=this.nodes.length
    this.nodes.push({keys,family,form,tape:null})
    for(const k of keys){
      if(!this.index.has(k))this.index.set(k,new Tape(at))
      this.index.get(k).push(at,id)
    }
    this.all??=new Tape(at);this.all.push(at,id);this.last=at
    return id
  }
  // An admitted shared receipt, or a star centred on the first member for a close.
  bind(at,members,kind='episode',star=false,receipt=null,weight=1){
    if(!Number.isFinite(at)||at<this.last)throw Error('out of order')
    const ids=[...new Set(members)]
    if(ids.some(i=>!Number.isInteger(i)||!this.nodes[i]))throw Error('unknown endpoint')
    if(ids.length<2)return
    const event={ids,kind,star,receipt,at,weight}
    for(const id of ids){
      const tape=this.nodes[id].tape??=new Tape(at)
      tape.push(at,event)
    }
    this.last=at
  }
  // The lexical lane carries at most the evidence of one fresh observation.
  channels(id,now,cfg={},recalled=false){
    if(!Number.isFinite(now)||now<this.last)throw Error('not a valid prefix')
    const node=this.nodes[id],out=[]
    if(id!=null&&!node)throw Error('missing pivot')
    const push=(t,via,key,skip,scale)=>{
      const n=t.list.length-(skip>=0?1:0)
      if(!n)return
      const d=cfg.noIdle||recalled&&cfg.reinstate?0:t.distance(now,this.unit)
      const z=Math.log1p(n/(1+d))
      const near=skip>=0&&cfg.near&&!cfg.uniform
      const left=near?Math.log1p(skip/(1+d)):0,right=near?Math.log1p((n-skip)/(1+d)):0
      out.push({t,via,key,skip,n,d,z,mass:z*scale,near,left,right})
    }
    if(id==null&&cfg.spontaneous&&this.all)push(this.all,'spontaneous',null,-1,1)
    if(node?.tape&&!cfg.noJoint)push(node.tape,'joint',null,-1,1)
    if(!cfg.noLex){
      const active=new Set(node?.keys)
      const fresh=new Set(recalled?[]:cfg.cue??[])
      const own=new Set(active)
      // Repeating the whole note contributes no new evidence. A narrower request
      // can focus a single word of the note without counting that word twice.
      if(cfg.pooledWords){for(const k of fresh)active.add(k);fresh.clear()}
      else if([...active].every(k=>fresh.has(k)))for(const k of active)fresh.delete(k)
      else for(const k of fresh)active.delete(k)
      for(const features of [active,fresh]){
        let norm=0,start=out.length
        for(const k of features){
          const t=this.index.get(k)
          if(!t)continue
          const has=own.has(k)
          const n=t.list.length-(has?1:0)
          if(!n)continue
          const w=cfg.flatWords?1:1/n
          norm+=w
          push(t,'word',k,has?lower(t.list,id):-1,w*base/Math.log1p(n))
        }
        for(let i=start;i<out.length;i++)out[i].mass/=norm
      }
    }
    if(!recalled)for(const [target,weight] of cfg.soft??[]){
      if(this.nodes[target]&&Number.isFinite(weight)&&weight>0&&weight<=1)
        out.push({via:'grounded',n:1,skip:-1,t:{list:[target]},d:0,mass:weight*base,z:base})
    }
    const quiet=base*(recalled?1:cfg.nullScale??1)
    return {out,quiet,total:out.reduce((s,c)=>s+c.mass,quiet)}
  }
  item(ch,rank,id){
    let j=ch.t.list.length-rank
    if(ch.skip>=0&&j<=ch.skip)j--
    const v=ch.t.list[j]
    return ch.via==='joint'?v:{ids:[v],kind:ch.via,receipt:null}
  }
  // The slow enumerator is for audit. The fast path never expands a posting list.
  distribution(id,now,cfg={},recalled=false){
    const {out,quiet,total}=this.channels(id,now,cfg,recalled)
    const p=new Map(),routes=[]
    for(const ch of out)for(let r=1;r<=ch.n;r++){
      const e=this.item(ch,r,id)
      const peers=e.star&&id!==e.ids[0]?[e.ids[0]]:e.ids.filter(j=>j!==id)
      const split=ch.n-ch.skip
      const delta=r<=split?split-r+1:r-split
      const share=ch.near?bin(delta,ch.d)/(ch.left+ch.right):cfg.uniform?1/ch.n:bin(r,ch.d)/ch.z
      const mass=ch.mass/total*share*(e.weight??1)/peers.length
      for(const next of peers){
        p.set(next,(p.get(next)??0)+mass)
        routes.push({next,via:e.kind,key:ch.key,rank:r,receipt:e.receipt,mass})
      }
    }
    return {p,quiet:Math.max(0,1-[...p.values()].reduce((a,b)=>a+b,0)),routes}
  }
  walk(root,now,random,cfg={}){
    const path=[],steps=[],families=new Set(cfg.blocked),forms=new Set()
    const mark=i=>{
      const a=this.nodes[i]
      if(!a)throw Error('missing pivot')
      families.add(a.family);forms.add(a.form)
      if(cfg.exclude)for(const f of cfg.exclude(i))families.add(f)
    }
    if(root!=null)mark(root)
    let id=root
    for(;;){
      const {out,quiet,total}=this.channels(id,now,cfg,path.length>0)
      let x=random()*total-quiet,c=null
      if(x>=0)for(const ch of out)if((x-=ch.mass)<0){c=ch;break}
      if(!c)return {path,steps,stop:out.length?'quiet':'empty'}
      let r
      if(c.near){
        const x=random()*(c.left+c.right),split=c.n-c.skip
        r=x<c.left?split+rankAt(c.skip,c.d,x/c.left):
          split+1-rankAt(split,c.d,(x-c.left)/c.right)
      }else r=cfg.uniform?1+Math.floor(random()*c.n):rankAt(c.n,c.d,random())
      const e=this.item(c,r,id)
      if(e.weight<1&&random()>=e.weight)return {path,steps,stop:'weak'}
      let next
      if(c.via!=='joint'||e.star&&e.ids[0]!==id)next=e.ids[0]
      else {
        const pos=Math.floor(random()*(e.ids.length-1))
        next=e.ids[pos]===id?e.ids.at(-1):e.ids[pos]
      }
      const a=this.nodes[next]
      if(families.has(a.family)||forms.has(a.form))return {path,steps,stop:'return'}
      if(cfg.trace)steps.push({from:id,next,via:e.kind,receipt:e.receipt,key:c.key,rank:r,n:c.n,idle:c.d})
      path.push(next);mark(next);id=next
    }
  }
}

