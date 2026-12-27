import {Dynamics,randomFor,words} from './dynamics.mjs'
import {Consequences,receipt} from './meaning.mjs'
import {ref,DAY,forCore} from './field.mjs'
import {evidence} from './flow.mjs'
export function project(m,f,{lexical=true,unit=DAY,duplicate=false,noJoint=false}={}){
 const d=new Dynamics(unit),meaning=new Consequences(unit),facts=[],transitions=[]
 const stats={cites:0,aliases:0,events:0,owners:0,direct:0,notes:0,jointNotes:0}
 const touched=new Set(),meta=new Map(),aliases=new Set()
 for(const [i,r] of f.rows.entries()){
  d.add(r.at,lexical?words(r.text):[],r.family??r.id,r.text.normalize('NFKC').trim())
  if(r.kind==='plan')try{
   const p=JSON.parse(r.text)
   p.actions?.forEach((a,index)=>{if(a.op)meta.set('intent-'+r.wake+':'+r.id.split('-').at(-1)+':'+index,{at:r.at,op:a.op})})
  }catch{}
  if(r.kind==='dialogue'&&r.author==='owner')stats.owners++
  if(r.kind==='working_note')stats.notes++
 }
 // Materialize the event tape in time order after indexing editions. No prefix is served until complete.
 d.last=-Infinity
 
 const add=(at,ids,kind,proof,star=false,weight=1)=>{
  if(ids.length<2||new Set(ids).size<2)return
  facts.push({at,ids,kind,star,proof,weight})
 }
 for(const ev of evidence(m,f,aliases)){
  const ids=ev.keys.map(k=>f.byKey.get(k)),at=Math.round(ev.day*DAY)

  add(at,ids,ev.kind,ev.eid,ev.kind==='close')
 }
 for(const r of m.db.prepare('select seq,a,b,type,at,body from route where at<=? and (until is null or until>?) order by at,seq').iterate(f.now,f.now)){
  const i=f.byKey.get(r.a),j=f.byKey.get(r.b)
  if(i==null||j==null)continue
  const a=f.rows[i],b=f.rows[j],v=JSON.parse(r.body)
  if(r.type==='receipt'){
   const t=receipt({...a,operation:meta.get(a.id)?.at<=r.at?meta.get(a.id).op:undefined},b,r.at,[b.id,b.revision])
   if(t)transitions.push({...t,wake:b.wake})
  }
  if(r.type==='cites'){
   stats.cites++
   if(aliases.has(JSON.stringify([r.a,r.b,r.at]))){
    stats.aliases++
    if(duplicate)add(r.at,[i,j],'use','diagnostic:'+r.seq)
   }
  }
  if(['supersedes','contradicts','corrects'].includes(r.type)||v.weight===0)continue
  add(r.at,[i,j],r.type,'route:'+r.seq,false,v.weight??1)
 }
 // Additional typed witnesses can only come from the trusted observation boundary.
 for(const row of m.db.prepare("select at,key,payload from stream where kind='transition' and scope='private' and at<=? order by at,seq").iterate(f.now)){
  if(!f.byKey.has(row.key))continue
  const {cue,tags,act,outcome}=JSON.parse(row.payload)
  transitions.push({at:row.at,cue,tags,act,outcome,ref:JSON.parse(row.key)})
 }
 for(const t of transitions.sort((x,y)=>x.at-y.at))meaning.observe(t)
 for(const x of facts.sort((a,b)=>a.at-b.at)){
  if(noJoint)continue
  for(const id of x.ids)touched.add(id)
  const members=x.ids.map(i=>f.rows[i]).filter(r=>r.kind==='dialogue')
  if(members.some(r=>r.author==='owner')&&members.some(r=>r.author==='Miss Lea'))stats.direct++
  d.bind(x.at,x.ids,x.kind,x.star,x.proof,x.weight);stats.events++
 }
 stats.jointNotes=[...touched].filter(i=>f.rows[i].kind==='working_note').length
 d.last=f.now
 return {d,meaning,transitions,stats}
}
export function activate(f,index,{pin,cue='',seed=1,blocked=[],soft=[],deliberate=false,now=f.now}={}){
 const {d}=index,root=f.byKey.get(pin)??null
 const random=randomFor(seed)
 const exclude=i=>[...f.component(i)].map(j=>d.nodes[j].family)
 const cfg={trace:true,near:true,reinstate:true,blocked,exclude,soft,cue:words(cue)}
 // Always start at the actual pin, even when its text occurs in the cue.
 // Without a pin, sample one entry before the optional continuation.
 if(root==null){
  if(!cfg.cue.some(w=>d.index.has(w))&&!soft.length)cfg.spontaneous=true
  if(!deliberate)cfg.nullScale=0
 }
 const w=d.walk(root,now,random,cfg)
 return w
}
export function recall(m,f,{pin,cues,saved,auto,seed,deliberate}){
 const result=[],blocked=new Set()
 const family=i=>f.rows[i].family??f.rows[i].id
 const mark=i=>{for(const j of f.component(i))blocked.add(family(j))}
 if(pin)mark(f.byKey.get(pin))
 for(const v of saved)if(v.enabled){
  const i=v.ref?f.byKey.get(v.ref):f.search(v.query).find(x=>x.m.at>=(v.since??0)&&(!v.source||[x.m.source,x.m.origin].includes(v.source)))?.i
  if(i==null||blocked.has(family(i)))continue
  result.push(f.present(i,null,'saved'));mark(i)
 }
 if(!auto)return {cards:forCore(result)}
 const cue=Object.values(cues).filter(Boolean).join(' ')
 const index=project(m,f)
 const text=pin?f.rows[f.byKey.get(pin)].text:''
 const expectations=index.meaning.active(cue+' '+text,f.now)
 const soft=new Map()
 // Grounders return candidates only. Resolve each proposed address again inside this cut.
 if(m.grounding){
  const candidates=m.grounding({cue,pivot:text,at:f.now})
  for(const {id,revision,weight} of candidates){
   const i=f.byKey.get(ref({id,revision}))
   if(i!=null&&Number.isFinite(weight)&&weight>0&&weight<=1)soft.set(i,Math.max(weight,soft.get(i)??0))
  }
 }
 const walk=activate(f,index,{pin,cue,seed,blocked,soft:[...soft],deliberate})
 for(const step of walk.steps){
  const card=f.present(step.next,null,'association')
  card.connection={via:step.via,from:step.from==null?undefined:JSON.parse(ref(f.rows[step.from]))}
  result.push(card)
 }
 return {cards:forCore(result),expectations:expectations.length?expectations:undefined}
}
