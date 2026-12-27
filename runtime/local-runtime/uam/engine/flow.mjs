import {DAY} from './field.mjs'
// Rebuild solely from authorized occurrences. Never use a delivery as evidence of reading.
export function evidence(m,f,aliases=new Set()){
 const visible=f.byKey,events=[],frames=new Map(),wakes=new Map(),reads=new Map()
 const add=(map,id,k)=>{if(!map.has(id))map.set(id,new Set());map.get(id).add(k)}
 const push=(eid,kind,keys,day)=>events.push({eid,kind,keys,day,complete:true})
 const q=m.db.prepare("select seq,kind,at,key,payload from stream where kind in ('encounter','working_note','read_confirmed','authored','version_on_file') and scope='private' and at<=? order by at,seq")
 for(const r of q.iterate(f.now)){
  if(!visible.has(r.key))continue
  const p=JSON.parse(r.payload),v=f.rows[visible.get(r.key)]
  if(v.source==='result')continue
  const w=p.wake??v.wake
  if(r.kind==='encounter'||r.kind==='read_confirmed'){
   if(p.presentation){
    const id=JSON.stringify([w,p.presentation])
    if(!frames.has(id))frames.set(id,{day:r.at/DAY,keys:new Set(),read:false})
    const g=frames.get(id)
    g.day=Math.max(g.day,r.at/DAY)
    g.keys.add(r.key);g.read||=r.kind==='read_confirmed'
   }
  }
  if(w==null)continue
  if(r.kind==='read_confirmed')add(reads,w,r.key)
  else if(r.kind==='working_note'){
   const born=[...(wakes.get(w)??[])]
   if(born.length)push('note:'+w,'close',[r.key,...born],r.at/DAY)
   for(const k of reads.get(w)??[])push('read:'+w+':'+k,'use',[r.key,k],r.at/DAY)
  }else if(!v.fragment&&r.kind==='encounter')add(wakes,w,r.key)
 }
 for(const [id,g] of frames)if(g.keys.size>1)push(id,g.read?'use':'episode',[...g.keys],g.day)
 // Source-backed joint use only. An inherited context pointer alone proves nothing.
 const byEvent=new Map(),evidence=[]
 for(const c of m.db.prepare("select * from citation where role in ('evidence','encounter') order by owner,event").iterate()){
  if(!visible.has(c.owner))continue
  if(c.role==='encounter')byEvent.set(c.event,c.owner)
  else evidence.push(c)
 }
 for(const c of evidence){
  const k=byEvent.get(c.event),v=f.rows[visible.get(c.owner)]
  if(!k||k===c.owner||f.rows[visible.get(k)].at>v.at)continue
  const via=f.links(visible.get(c.owner)).find(l=>l.from===c.owner&&l.to===k&&l.relation==='cites')
  if(via)aliases.add(JSON.stringify([c.owner,k,via.at]))
  else push(JSON.stringify(['cited',c.owner,c.event]),'use',[c.owner,k],v.at/DAY)
 }
 return events
}
