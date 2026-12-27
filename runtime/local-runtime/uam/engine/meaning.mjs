// The same rank integral drives access and conditional prediction.
// Only the adapter for verified receipts knows about the execution vocabulary.
import {Tape,bin,words} from './dynamics.mjs'
import {DAY} from './field.mjs'
const key=JSON.stringify
function add(index,k,at,x){
 if(!index.has(k))index.set(k,new Tape(at))
 index.get(k).push(at,x)
}
const norm=m=>Math.sqrt([...m.values()].reduce((v,x)=>v+x*x,0))
export class Consequences {
 constructor(unit=DAY){this.unit=unit;this.events=new Map();this.tags=new Map();this.cues=new Set()}
 observe({at,cue,act=null,tags=[],outcome,ref}){
  if(!Number.isSafeInteger(at)||!cue||!outcome||!Array.isArray(tags))throw Error('observation')
  tags=[...new Set(tags)]
  this.cues.add(cue)
  add(this.events,key([cue,act]),at,{tags,outcome,ref})
  for(const a of tags)for(const b of tags)if(a!==b)add(this.tags,a,at,b)
 }
 near(a,b,now){
  if(a===b)return 1
  const profile=t=>{
   const counts=new Map(),tape=this.tags.get(t)
   if(tape){
    const d=tape.distance(now,this.unit)
    tape.list.forEach((v,i)=>counts.set(v,(counts.get(v)??0)+bin(tape.list.length-i,d)))
   }
   return counts
  }
  const x=profile(a),y=profile(b)
  let dot=0
  for(const [k,v] of x)dot+=v*(y.get(k)??0)
  return dot?Math.min(1,dot/(norm(x)*norm(y)))**2:0
 }
 forecast(cue,now,{act=null,tags=[],pooled=false,flat=false}={}){
  const t=this.events.get(key([cue,act])),p=Object.create(null)
  let count=0,total=Math.LN2,witness
  if(t){
   if(now<t.last)throw Error('build the requested prefix first')
   const idle=t.distance(now,this.unit)
   t.list.forEach((e,i)=>{
    const a=pooled||!tags.length?1:e.tags.reduce((mx,y)=>tags.reduce((s,x)=>Math.max(s,this.near(x,y,now)),mx),0)
    if(!a)return
    count++;witness=e.ref
    const w=a*(flat?Math.LN2:bin(t.list.length-i,idle))
    p[e.outcome]=(p[e.outcome]??0)+w
    total+=w
   })
  }
  for(const k in p)p[k]/=total
  return {cue,act,p,unknown:Math.LN2/total,count,witness}
 }
 extend(first,now,opts={}){
  const p=Object.create(null)
  for(const [middle,x] of Object.entries(first.p))
   for(const [y,z] of Object.entries(this.forecast(middle,now,opts).p))p[y]=(p[y]??0)+x*z
  return {p,unknown:Math.max(0,1-Object.values(p).reduce((a,b)=>a+b,0))}
 }
 active(text,now){
  const tokens=new Set(words(text)),out=[]
  for(const cue of this.cues){
   if(!words(cue).every(x=>tokens.has(x)))continue
   const f=this.forecast(cue,now)
   if(f.count)out.push(f)
  }
  return out
 }
}
function parse(s){try{return JSON.parse(s)}catch{return null}}
export function receipt(a,b,at,ref){
 // Historical sealed-intent projection, new trusted structured metadata, or compact ledger.
 const a1=parse(a.text),b1=parse(b.text)
 const x=a1??parse(a.text.slice(a.text.indexOf(' ')+1))
 const tool=a1?.action??a.text.split(' ')[0]
 const status=b1?.status??b.text.split(' ')[1]
 if(!/^[a-z][a-z0-9_]*$/i.test(tool)||!['confirmed','failed','uncertain','rejected'].includes(status))return
 const op=a.operation??x?.op
 return {at,ref,cue:op?tool+'.'+op:tool,outcome:status}
}
