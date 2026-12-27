import {createHash,randomUUID} from 'node:crypto'
import {admitted} from './recall.mjs'
import {Memory} from './store.mjs'
import {Field,ref,forCore,terms} from './field.mjs'
import {acceptsLM} from './contract.mjs'
import {sqlView} from './projection.mjs'
const json=JSON.stringify,parse=JSON.parse
const check=(x,why)=>{if(!x)throw Error(why)}
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
const digest=x=>createHash('sha256').update(canonical(x)).digest('hex')
const decode=x=>{try{return parse(x)}catch{return null}}
const safe=x=>x.scope==='private'
const mutation=new Set(['remember','revise','fragment','link','unlink','reflect','view','unview','policy'])
const fixed=(id,revision)=>ref({id,revision})
const address=v=>({id:v.id,revision:v.revision,at:v.at})
const labels=e=>({from:parse(e.from),to:parse(e.to),relation:e.relation,author:e.author,at:e.at,recordedSince:e.recordedSince,weight:e.w,confidence:e.confidence})
const tokenMatch=(q,t)=>!q.length||terms(t).some(w=>q.includes(w))
const typed=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined))
const eventKey=id=>'event:'+id
function eventView(row){
 const r=parse(row.payload),c=decode(r.compact)??{}
 // The old expiry clock is historical metadata. Do not invent missing detail.
 const allowed=r.origin!=='external'||c.provenance==='independent'
 if(!allowed)return {id:r.id,at:r.at,sequence:r.sequence,kind:'withheld',coverage:'withheld',material:0,eligible:0}
 return {id:r.id,sequence:r.sequence,at:r.at,kind:r.kind,origin:r.origin,wake:r.wake,iteration:r.iteration,
  causalId:r.causal_id,material:r.material,eligible:r.eligible,detail:decode(r.detail),compact:c,
  sourceRef:r.source_ref,detailUntil:r.detail_until,expiresAt:r.expires_at,
  coverage:r.detail==null?'compact':'retained'}
}
function paginateText(text,offset=0,limit=1536){
 const chars=Array.from(text)
 check(offset<=chars.length,'offset')
 const stop=Math.min(chars.length,offset+limit)
 return {text:chars.slice(offset,stop).join(''),offset,nextOffset:stop<chars.length?stop:null,
  status:offset||stop<chars.length?'partial':'complete',length:chars.length}
}
export class Living extends Memory {
 constructor(db,{uid=randomUUID}={}){
  super(db,uid)
  this.uid=uid
  this.db.exec('CREATE TABLE IF NOT EXISTS applied(action TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT NOT NULL);CREATE TABLE IF NOT EXISTS citation(owner TEXT, event TEXT, role TEXT, PRIMARY KEY(owner,event,role));CREATE INDEX IF NOT EXISTS by_kind ON stream(kind,at,seq)')
  if(!this.get('initialized')){
   this.atomic(()=>{
    const q=this.db.prepare('INSERT OR IGNORE INTO citation VALUES(?,?,?)')
    for(const s of this.get('legacySources')??[])q.run(fixed(s.memory_id,s.revision),s.event_id,s.role)
    this.put('initialized',true)
    this.put('epoch',1)
    this.put('generation',1)
   })
  }
 }
 get epoch(){return this.get('epoch')}
 get generation(){return this.get('generation')}
 fence(){this.put('generation',this.generation+1);return this.generation}
 authorize(meta){
  check(meta.generation===this.generation,'stale_writer')
  check(meta.epoch===this.epoch,'stale_authority')
  check(meta.purpose==='owner-local','unavailable')
 }
 revoke(id){
  this.atomic(()=>{this.put('blocked:'+id,true);this.put('epoch',this.epoch+1)})
 }
 allowed(v){return v&&safe(v)&&!this.get('blocked:'+v.id)}
 getVersion(id,rev,now){
  const v=this.exact(id,rev,now,x=>this.allowed(x)).memory
  check(v,'unavailable')
  return v
 }
 // Current closure is rechecked even for snapshots. A cursor cannot create a grant.
 projection(now,exclude=[],fence=null){
  const block=new Set(this.db.prepare("SELECT substr(key,9) id FROM setting WHERE key LIKE 'blocked:%'").all().map(r=>r.id))
  const skip=new Set(exclude),rows=[]
  const q=this.db.prepare('SELECT * FROM edition WHERE at<=? AND seq<=? ORDER BY seq')
  for(const r of q.iterate(now,fence?.edition??Number.MAX_SAFE_INTEGER)){
   if(!safe(r)||block.has(r.id))continue
   const m=this.unpack(r)
   if(!m.own&&!m.experienced||m.sourceIds?.some(k=>skip.has(k)||block.has(k))||m.fragment?.of&&block.has(parse(m.fragment.of)[0]))continue
   const {sourceIds,...item}=m
   if(item.fragment)item.fragment=true
   if(item.family&&block.has(item.family))delete item.family
   rows.push({...item,seq:r.seq})
  }
  const edges=this.db.prepare('SELECT body,until FROM route WHERE at<=? AND (until IS NULL OR until>?) AND seq<=? ORDER BY seq')
   .all(now,now,fence?.route??Number.MAX_SAFE_INTEGER).map(r=>{
    const {legacy,...edge}=parse(r.body);return {...edge,until:r.until}
   })
  return new Field(...admitted(rows,edges,block),now)
 }
 ingest(events){
  return this.atomic(()=>{
   for(const r of events){
    const id='incoming:'+r.id
    const prior=this.db.prepare('select payload from stream where eid=?').get(eventKey(r.id))
    if(prior)check(canonical(parse(prior.payload))===canonical(r),'replay_conflict')
    else this.event({eid:id,kind:r.kind,at:r.at,scope:'restricted',meta:{...r,sequence:r.sequence+(this.get('sequenceBase')??0)}})
    this.put('watermark',Math.max(this.get('watermark')??0,r.sequence))
   }
   return this.get('watermark')??0
  })
 }
 *occurrences(now,head=Number.MAX_SAFE_INTEGER){
  const blocked=new Set(this.db.prepare("select substr(key,9) id from setting where key like 'blocked:%'").all().map(r=>r.id))
  for(const row of this.db.prepare("SELECT * FROM stream WHERE (eid LIKE 'event:%' OR eid LIKE 'incoming:%') AND seq<=? AND at<=? ORDER BY at,seq").iterate(head,now)){
   const r=eventView(row)
   if(r&&!blocked.has(r.id))yield r
  }
 }
 occurrence(id,now){
  const row=this.db.prepare('SELECT * FROM stream WHERE eid IN (?,?) AND at<=?').get(eventKey(id),'incoming:'+id,now)
  return row&&!this.get('blocked:'+id)?eventView(row):null
 }
 experience(filters,meta){
  this.authorize(meta)
  const {before,wake,id,kind,limit=12,material}=filters
  const items=[...this.occurrences(meta.now)].filter(e=>e.coverage!=='withheld'&&(!before||e.sequence<before)&&
   (wake==null||e.wake===wake)&&(!id||e.id===id)&&(!kind||kind===e.kind)&&(material==null||!!e.material===material))
   .sort((a,b)=>b.sequence-a.sequence)
  const page=items.slice(0,limit)
  return {items:page.map(e=>({...e,version:1,detail:e.detail??e.compact})),
   before:items.length>limit?page.at(-1).sequence:null,status:items.length>limit?'partial':items.length?'complete':'empty'}
 }
 // Timeline joins version and occurrence identities. The stable, visible tie-breaker is stream.seq.
 *entries(o,pin){
  const readable=this.projection(pin.at,[],pin).byKey
  const q=terms(o.query),test=e=>(o.wake==null||e.wake===o.wake)&&(!o.source||o.source===e.source||o.source===e.origin)&&
   (!o.id||e.id===o.id||e.record?.id===o.id||e.missing===o.id)&&(!o.kind||o.kind===e.kind)
  const sql='SELECT * FROM stream WHERE at BETWEEN ? AND ? AND seq<=? AND (at,seq)>(?,?) ORDER BY at,seq'
  for(const row of this.db.prepare(sql).iterate(o.since??0,Math.min(pin.at,o.until??pin.at),pin.stream,pin.last?.at??-1,pin.last?.order??0)){
   const past=row.eid.startsWith('event:')||row.eid.startsWith('incoming:')
   if(past){
    const e=eventView(row)
    if(!e||!test(e)||this.get('blocked:'+e.id)||!tokenMatch(q,json([e.detail,e.compact,e.kind,e.origin])))continue
    yield {id:e.id,at:e.at,order:row.seq,kind:e.kind,wake:e.wake,origin:e.origin,coverage:e.coverage,read:{op:'event',id:e.id}}
   }else if(safe(row)){
    const v=row.key&&this.lookup(row.key),p=parse(row.payload)
    if(row.key&&!readable.has(row.key))continue
    const e={id:row.eid,order:row.seq,kind:row.kind,at:row.at,origin:v?.origin,source:v?.source,author:v?.author,
     record:v?address(v):undefined,priorUnavailable:p.priorUnavailable,wake:p.wake??v?.wake}
    if(row.kind==='historical_gap'){e.coverage=p.coverage;e.boundaryOnly=p.boundaryOnly}
    if(v){e.coverage??=v.coverage;e.read={op:'read',id:v.id,revision:v.revision}}
    if(p.to&&!readable.has(p.to))continue
    if(p.to)e.link={to:parse(p.to),type:p.type,recordedSince:p.recordedSince}
    if(row.kind==='original_unavailable'){if(this.get('blocked:'+p.id))continue;e.missing=p.id
     const head=this.latest(p.id)
     if(!this.allowed(head))continue
     const first=this.db.prepare('select rev from edition where id=? order by rev limit 1').get(p.id)
     e.unavailableThrough=first.rev-1;e.evidence={op:'sources',id:p.id,revision:1}}
    if(!test(e)||!tokenMatch(q,[v?.text,row.kind].join(' ')))continue
    yield e
   }
  }
 }
 pin(){
  const p={}
  for(const table of ['edition','route','stream'])p[table]=this.db.prepare('SELECT coalesce(max(seq),0) n FROM '+table).get().n
  return p
 }
 list(d,meta,enumerate){
  const {limit=16,cursor,...args}=d
  const hash=digest([args,meta.purpose,meta.epoch,meta.generation])
  let pin={...this.pin(),at:meta.now,hash,offset:0}
  if(cursor){
   pin=this.get('page:'+cursor)
   check(pin&&pin.hash===hash,'stale_cursor')
   if(['associate','inspect','views','sources'].includes(d.op)&&pin.graph!==(this.get('graph')??0))throw Error('stale_cursor')
  }else pin.graph=this.get('graph')??0
  const items=[];let n=0,more=false
  for(const item of enumerate(pin)){
   if(n++<pin.offset)continue
   if(items.length>=limit){more=true;break}
   items.push(item)
  }
  let nextCursor=null
  if(more){
   if(d.op==='timeline')pin.last={at:items.at(-1).at,order:items.at(-1).order}
   else pin.offset+=items.length
   nextCursor=digest(pin)
   this.put('page:'+nextCursor,pin)
  }
  return {items,nextCursor,status:more?'partial':items.length?'complete':'empty'}
 }
 action(d,meta){
  try{
   this.authorize(meta)
   check(acceptsLM(d),'invalid_memory_action')
   const op=d.op??d.action
   if(!mutation.has(op))return this.readTool({...d,op},meta)
   check(typeof meta.actionId==='string'&&meta.actionId,'action_id_required')
   return this.atomic(()=>{
    const hash=digest([d,meta.wake,meta.purpose,meta.restricted??false])
    const old=this.db.prepare('SELECT * FROM applied WHERE action=?').get(meta.actionId)
    if(old){check(old.fingerprint===hash,'receipt_conflict');return parse(old.result)}
    const result=this.change({...d,op},meta)
    this.authorize(meta)
    this.db.prepare('INSERT INTO applied VALUES(?,?,?)').run(meta.actionId,hash,json(result))
    return result
   })
  }catch(e){if(e.errcode===13)return {error:'storage_full',retryAfterRecovery:true};return {error:/^[a-z_]+$/.test(e.message)?e.message:'invalid_change'}}
 }
 readTool(d,meta){
  const {op,id,revision}=d,now=meta.now
  if(op==='event'){
   const r=this.occurrence(id,now)
   check(r,'unavailable')
   if(r.coverage==='withheld')return {event:{id,at:r.at,status:'withheld'}}
   return {event:{id,at:r.at,kind:r.kind,origin:r.origin,coverage:r.coverage,sourceRef:r.sourceRef,
    ...paginateText(json(r.detail??r.compact),d.offset,d.limit)}}
  }
  if(op==='timeline')return this.list(d,meta,p=>this.entries(d,p))
  if(op==='read'){
   const v=this.getVersion(id,revision,now)
   const f=this.projection(now),i=f.byKey.get(ref(v))
   check(i!=null,'unavailable')
   const peers=[...f.component(i)].filter(j=>j!==i).map(j=>address(f.rows[j]))
   const page=paginateText(v.text,d.offset,d.limit)
   return {memory:typed({...address(v),...page,author:v.author,kind:v.kind,origin:v.origin,coverage:v.coverage,confidence:v.confidence,
    observedAt:v.observedAt,validFrom:v.validFrom,validUntil:v.validUntil,fragment:!!v.fragment,
    fidelity:page.status==='complete'?'full':'fragment',disagreement:peers.length?peers:undefined})}
  }
  if(op==='associate'||op==='inspect'){
   return this.list(d,meta,p=>{
    const v=this.getVersion(id,revision,p.at)
    const f=this.projection(p.at,[],p),i=f.byKey.get(ref(v))
    check(i!==undefined,'unavailable')
    const links=f.links(i),peers=[...new Set(links.map(x=>x.i))]
    return peers.map(j=>({record:address(f.rows[j]),relations:links.filter(x=>x.i===j).map(labels)}))
   })
  }
  if(op==='search'||op==='export'){
   const page=this.list(d,meta,p=>{
    const f=this.projection(p.at,[],p)
    const rows=d.query?f.search(d.query).map(x=>x.m):[...f.rows].reverse()
    return rows.filter(v=>(!d.kind||v.kind===d.kind)&&(!d.source||[v.origin,v.source].includes(d.source))&&
      (d.since==null||v.at>=d.since)&&(d.until==null||v.at<=d.until)&&(!d.before||v.seq<d.before))
     .map(v=>({...address(v),sequence:v.seq,author:v.author,kind:v.kind,origin:v.origin,fragment:!!v.fragment,
       read:{op:'read',id:v.id,revision:v.revision}}))
   })
   const {items,...more}=page
   return {[op==='export'?'memories':'matches']:items,...more}
  }
  if(op==='sources')return this.list(d,meta,p=>{
   const base=this.db.prepare('SELECT rev FROM edition WHERE id=? AND legacy IS NOT NULL AND at<=? ORDER BY rev LIMIT 1').get(id,p.at)
   const missing=revision!=null&&base&&revision<base.rev
   const v=this.getVersion(id,missing?base.rev:revision,p.at)
   check(this.projection(p.at,[],p).byKey.has(ref(v)),'unavailable')
   const links=this.db.prepare('SELECT event,role FROM citation WHERE owner=? ORDER BY event,role').all(missing?fixed(id,revision):ref(v))
   const items=[]
   for(const l of links){
    const e=this.occurrence(l.event,p.at)
    if(e&&e.coverage!=='withheld')items.push({id:e.id,role:l.role,at:e.at,coverage:e.coverage})
    else if(!this.db.prepare('SELECT 1 FROM stream WHERE eid IN (?,?)').get(eventKey(l.event),'incoming:'+l.event))items.push({role:l.role,coverage:'unavailable'})
   }
   if(missing)return items.map(x=>({...x,version:{id,revision,textAvailable:false}}))
   if(v.fragment?.of&&this.allowed(this.lookup(v.fragment.of)))items.push({role:'passage',...v.fragment,of:parse(v.fragment.of)})
   return items
  })
  if(op==='views')return this.list(d,meta,()=> (this.get('views')??[]).filter(v=>!v.ref||this.allowed(this.lookup(v.ref))))
  if(op==='spontaneous'){
   const r=this.retrieve(meta,{cues:{input:d.query},deliberate:true,seed:meta.seed??parseInt(digest([meta.wake,meta.actionId??this.uid()]).slice(0,8),16)})
   return {matches:r.cards,expectations:r.expectations}
  }
  if(op==='quota')return {...this.db.prepare('select page_count*page_size bytes from pragma_page_count(),pragma_page_size()').get(),pressure:this.pressure()}
  throw Error('unsupported')
 }
 change(d,meta){
  const {op,action,id,revision,parent,target,targetRevision,type,...body}=d
  const {now:at,wake}=meta
  const state='dream:'+wake
  const origin=this.get(state)?'dream':'deliberate'
  const changed=()=>this.put('graph',(this.get('graph')??0)+1)
  if(op==='policy'||op==='reflect'){
   if(op==='reflect'||d.dreaming!=null)this.setting(state,op==='reflect'?d.enabled:d.dreaming,at)
   if(op==='reflect'||d.dreaming!=null)this.put('focus:'+wake,d.enabled?d.query??null:null)
   if(op==='policy'&&d.enabled!=null)this.setting('overview',d.enabled,at)
   return {dreaming:this.get(state)===true,overview:this.get('overview')!==false,automatic:false}
  }
  if(op==='view'||op==='unview'){
   const views=(this.get('views')??[]).filter(v=>v.name!==d.name)
   if(op==='view')views.push({...body,ref:id?ref(this.getVersion(id,revision,at)):undefined,enabled:d.enabled??true})
   this.setting('views',views,at);changed();return {name:d.name,saved:op==='view'}
  }
  if(op==='link'||op==='unlink'){
   const a=this.getVersion(id,revision,at),b=this.getVersion(target,targetRevision,at)
   check(ref(a)!==ref(b),'same_endpoint')
   if(op==='unlink')check(this.db.prepare('SELECT 1 FROM route WHERE a=? AND b=? AND type=? AND until IS NULL').get(ref(a),ref(b),type),'absent')
   this.link({from:ref(a),to:ref(b),at,type,...body,author:'Miss Lea',origin,retire:op==='unlink'})
   changed()
   return {relation:type,from:address(a),to:address(b),active:op==='link',origin}
  }
  const v=id?this.getVersion(id,revision,at):null
  const p=parent?this.getVersion(parent,null,at):null
  if(v)check(this.projection(at).byKey.has(ref(v)),'unavailable')
  if(op==='revise'){
   check(v.own&&!['workingNote','dialogue','plan','decision','proposal','action','publication','working_note'].includes(v.origin),'immutable_source')
   check(this.latest(id).revision===revision,'conflict')
  }
  const data={...body,origin,at,wake,id:op==='revise'?id:this.uid(),expected:op==='revise'?revision:0}
  if(meta.restricted)data.scope='restricted'
  if(op==='fragment'){
   if(d.start!=null){
    const points=Array.from(v.text)
    check(d.end<=points.length,'invalid_range')
    data.text=points.slice(d.start,d.end).join('')
    data.family=v.family??v.id
    data.fragment={of:ref(v),start:d.start,end:d.end}
    data.kind??=v.kind
    delete data.start;delete data.end
   }else data.kind??='interpretation'
  }
  for(const s of d.sourceIds??[])check(this.occurrence(s,at)&&this.occurrence(s,at).coverage!=='withheld','unknown_source')
  const next=this.write(data)
  if(op==='fragment'||p)this.link({from:ref(next),to:ref(p??v),type:'derived_from',at,origin,author:'Miss Lea'})
  for(const s of new Set(next.sourceIds??[]))this.db.prepare('INSERT INTO citation VALUES(?,?,?)').run(ref(next),s,'evidence')
  changed()
  return {...address(next),origin,fragment:!!next.fragment}
 }
 dispatch(q){
  const meta=q.meta
  this.authorize(meta)
  switch(q.method){
   case 'summary':{
    const s=this.db.prepare("select count(distinct id) n, min(at) oldest, count(*)-count(distinct id) revisions from edition").get()
    const seen=this.db.prepare("select count(*) n from stream where eid like 'event:%' or eid like 'incoming:%'").get().n
    const incoming=this.db.prepare("select coalesce(sum(json_extract(payload,'$.material')),0) n from stream where eid like 'incoming:%'").get().n
    const prev=this.get('dreaming_checkpoint')?.[0]
    const dream=this.db.prepare("select count(*) n,max(at) last from edition where json_extract(body,'$.origin')='dream'").get()
    return {...s,archive:{v:1,...this.pin(),watermark:this.get('watermark'),closed:this.get('lastClose'),selected:!!this.get('pin'),automaticDreaming:false},days:[],experience:{recorded:seen,material:(this.get('experience_meta')?.[0].material_count??0)+incoming,compacted:this.get('experience_meta')?.[0].compacted??0,expired:this.get('experience_meta')?.[0].expired??0},
     dreaming:{batches:prev?.batches??0,retained:dream.n,last:dream.last},storage:{pressure:null,evicted:this.get('living_memory_policy')?.[0].evicted??0}}
   }
   case 'action':return this.action(q.command,meta)
   case 'experience':return this.experience(q.filters,meta)
   case 'sql':return sqlView(this.projection(meta.now),this.occurrences(meta.now),q)
   case 'sync':return {after:this.ingest(q.events)}
   case 'watermark':return {after:this.get('watermark')??0}
   case 'guard':return {ok:true}
   default:throw Error('unknown_method')
  }
 }
}
