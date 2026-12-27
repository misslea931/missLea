// Both the detached importer and the continuing Host write the native ULM tables.
import {Unified} from './unified.mjs'
import {ref} from './field.mjs'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const json=JSON.stringify
export function hash(bytes){return createHash('sha256').update(bytes).digest('hex')}
const key=id=>json([id,1])
export class Biography extends Unified{
 constructor(db=new DatabaseSync(':memory:'),options={}){
  super(db,options)
  db.exec('CREATE TABLE IF NOT EXISTS applied_batch(id TEXT PRIMARY KEY, digest TEXT NOT NULL); CREATE INDEX IF NOT EXISTS by_cited ON citation(event,role)')
  this.q=Object.fromEntries(Object.entries({
   body:'INSERT INTO edition(id,rev,key,at,scope,body) VALUES(?,?,?,?,?,?)',
   log:'INSERT INTO stream(eid,at,kind,key,scope,payload) VALUES(?,?,?,?,?,?)',
   ref:'INSERT INTO citation VALUES(?,?,?)',
   link:'INSERT INTO route(a,b,type,at,body) VALUES(?,?,?,?,?)',
   prior:'SELECT digest FROM applied_batch WHERE id=?',mark:'INSERT INTO applied_batch VALUES(?,?)',
   edition:'SELECT at,scope FROM edition WHERE key=?',event:'SELECT at FROM stream WHERE eid=? OR eid=?',
  }).map(([name,s])=>[name,db.prepare(s)]))
 }
 // All packets in an envelope commit together with the retry receipt.
 commit(id,packets){
  const digest=hash(json(packets)),q=this.q
  return this.atomic(()=>{
   const old=q.prior.get(id)
   if(old){assert.equal(old.digest,digest,'conflicting delivery');return false}
   let j=0
   for(const p of packets){
    const at=p.at
    assert(Number.isSafeInteger(at))
    const emit=(kind,k,meta,scope='private',eid='fact:'+id+':'+j++)=>q.log.run(eid,at,kind,k,scope,json(meta))
    const requireKey=k=>{
     const x=q.edition.get(k)
     assert(x && x.at<=at,'future or absent endpoint')
     return x.scope
    }
    switch(p.op){
     case 'log':{
      const r=p.row;assert.equal(r.at,at)
      emit(r.kind,null,r,'restricted','event:'+r.id);break
     }
     case 'edition':{
      const {id,revision,scope,...b}=p.doc
      assert(id&&Number.isSafeInteger(revision)&&revision>=1&&['private','restricted'].includes(scope)&&b.text.trim())
      if(revision>1)requireKey(json([id,revision-1]))
      if(b.halfDays!=null)assert(b.halfDays>0)
      const k=ref(p.doc)
      q.body.run(id,revision,k,at,scope,json(b))
      emit('recorded',k,{wake:b.wake,coverage:b.coverage},scope)
      break
     }
     case 'occurrence':emit(p.kind,p.key,{wake:p.wake,...p.meta},p.key?requireKey(p.key):'private');break
     case 'route':{
      const {a,b,type,proof,weight=1,...extra}=p
      const x=requireKey(a),y=requireKey(b)
      assert(a!==b&&proof&&type&&weight>=0&&weight<=1)
      q.link.run(a,b,type,at,json({from:a,to:b,type,author:'recorded evidence',proof,weight,...extra}))
      emit('linked',a,{to:b,type,proof},x==='private'&&y==='private'?'private':'restricted')
      break
     }
     case 'citation':{
      requireKey(p.owner)
      const e=q.event.get('event:'+p.event,'incoming:'+p.event)
      assert(e&&e.at<=at)
      q.ref.run(p.owner,p.event,p.role);break
     }
     case 'setting':this.put(p.name,p.value);break
     default:throw Error('unknown packet')
    }
   }
   q.mark.run(id,digest)
   return true
  })
 }
 // Evidence from the Host journal. This path does not depend on a following inference.
 ingest(events){
  return this.atomic(()=>{
   let last=this.get('watermark')??0
   for(const event of events){
    assert(Number.isSafeInteger(event.sequence)&&event.sequence>0&&event.sequence<=last+1,'noncontiguous sequence')
    if(event.sequence<=last){
     const prior=this.db.prepare("select payload from stream where eid=?").get('incoming:'+event.id);if(prior)assert.deepEqual(JSON.parse(prior.payload),{...event,sequence:event.sequence+(this.get('sequenceBase')??0)})
     assert(prior,'conflicting sequence')
    }
    last=Math.max(last,event.sequence)
   }
   const after=super.ingest(events)
   for(const r of events){
    if(this.q.prior.get('host/'+r.id))continue
    const x=JSON.parse(r.detail??r.compact),p=[],w=r.wake,at=r.at,id=r.causal_id,d='decision-'+w+'-'+r.iteration
    const put=(id,kind,author,text,coverage)=>{
     p.push({op:'edition',at,doc:{id,revision:1,kind,author,text,wake:w,coverage,locator:'event/'+r.id,origin:kind,source:kind,own:author==='Miss Lea',experienced:author!=='Miss Lea',scope:'private',sourceIds:[r.id]}})
    }
    const edge=(a,b,type)=>{if(this.q.edition.get(key(a)))p.push({op:'route',at,a:key(a),b:key(b),type,proof:r.id})}
    if(r.kind==='decision_accepted'&&!this.q.edition.get(key(d)))put(d,'decision','Miss Lea',json(x),'accepted decision metadata')
    if(r.kind==='decision_rejected')put('rejected-'+r.id,'rejected_decision','Host',json(x),'reason')
    if(r.kind==='action_attempt'&&id){
     const k='intent-'+id
     if(!this.lookup(key(k))){put(k,'action','Miss Lea',json(x),'attempt');edge(d,k,'commands')}
    }
    if(r.kind==='action_result'&&id&&!this.q.edition.get(key('result-'+id))){
     const k='result-'+id
     put(k,'outcome','Host',json(x),'ledger status, reading unknown')
     edge('intent-'+id,k,'receipt')
     this.put('outcome:'+id,true)
    }
    if(r.kind==='wake_finished'&&!this.q.edition.get(key('receipt-'+w)))put('receipt-'+w,'wake_receipt','Host',json(x),'recorded outcome')
    if(p.length)this.commit('host/'+r.id,p)
   }
   return after
  })
 }
 // The Host owns this stream. No item can call a tool or authorize its own sources.
 capture({id,at,wake,kind,text,author,coverage,privateScope=false}){
  assert(['dialogue','plan','working_note','outcome','world','action','self_view','decision','publication','proposal'].includes(kind))
  const doc={id,revision:1,kind,text,wake,author,coverage,source:kind,origin:kind,scope:privateScope?'restricted':'private',
   experienced:author!=='Miss Lea',own:author==='Miss Lea',locator:'host/'+id}
  if(id.startsWith('in-'))doc.sourceIds=[id.slice(3)]
  if(id.startsWith('out-'))doc.sourceIds=[id.slice(4)]
  const packets=[{op:'edition',at,doc}]
  for(const event of doc.sourceIds??[])if(this.q.event.get('event:'+event,'incoming:'+event))packets.push({op:'citation',at:Math.max(at,this.q.event.get('event:'+event,'incoming:'+event).at),owner:key(id),event,role:'encounter'})
  return this.commit('capture/'+id,packets)
 }
 dispatch(q){
  if(q.method==='observation'){
   this.authorize(q.meta)
   const {witness,at,cue,act=null,tags=[],outcome,id,wake}=q
   const valid=x=>typeof x==='string'&&!!x.trim()
   assert(valid(cue)&&valid(outcome)&&valid(id)&&Array.isArray(tags)&&tags.every(valid)&&(act===null||valid(act)))
   assert(this.projection(at).byKey.has(witness)&&at<=q.meta.now,'unavailable witness')
   return {written:this.event({eid:'transition:'+id,key:witness,at,kind:'transition',meta:{cue,act,tags,outcome,wake}})}
  }
  if(q.method==='draft'){
   this.authorize(q.meta)
   return this.once('draft:'+q.wake+':'+q.iteration,[q.text,q.at,q.restricted],()=>{
    this.put('draft:'+q.wake,q.restricted?null:hash(json(q.text)))
    this.event({at:q.at,kind:'draft_changed',scope:'restricted',meta:{wake:q.wake,iteration:q.iteration,digest:hash(json(q.text))}})
   })
  }
  if(q.method==='capture'){this.authorize(q.meta);return {written:this.capture(q)}}
  return super.dispatch(q)
 }
}


