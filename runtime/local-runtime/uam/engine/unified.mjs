import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {Living} from './living.mjs'
import {ref} from './field.mjs'
import {recall} from './access.mjs'
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const requireOK=(b,msg)=>{if(!b)throw Error(msg)}
const visible=x=>typeof x==='string'&&x.trim()&&!x.includes('[redacted]')
export class Unified extends Living{
 constructor(db,{grounding=null,...options}={}){
  super(db,options)
  this.grounding=grounding
  this.db.exec('CREATE TABLE IF NOT EXISTS boundary(id TEXT PRIMARY KEY,hash TEXT);CREATE INDEX IF NOT EXISTS by_wake ON stream(json_extract(payload,\'$.wake\'),key) WHERE key IS NOT NULL')
 }
 once(id,data,run){
  return this.atomic(()=>{
   const prior=this.db.prepare('select hash from boundary where id=?').get(id)
   const hash=digest(data)
   if(prior){requireOK(hash===prior.hash,'boundary_collision');return {repeated:true}}
   run()
   this.db.prepare('insert into boundary values(?,?)').run(id,hash)
   return {committed:true}
  })
 }
 // Called with actual admitted surfaces only after provider confirmation.
 meet({wake,presentation,at,iteration,observations=[],exposures=[],reads=[]}){
  const data={wake,presentation,at,iteration,observations,exposures,reads}
  return this.once('seen:'+presentation,data,()=>{
   const meta={wake,iteration,presentation}
   const shown=new Set()
   const record=(key,kind)=>{
    if(shown.has(key))return
    this.event({kind,key,at,meta});shown.add(key)
   }
   for(const {id,revision,actionId,text} of reads){
    const key=ref({id,revision}),v=this.lookup(key)
    if(actionId&&this.allowed(v)&&v.at<=at&&v.text===text)
     this.once('read:'+actionId,{key,wake},()=>record(key,'read_confirmed'))
   }
   for(const o of observations){
    if(!['owner','world','result'].includes(o.source)||!visible(o.text)||o.restricted||!o.identity)continue
    if(o.source==='owner'&&o.eventId){
     const prior=this.lookup(ref({id:'in-'+o.eventId,revision:1}))
     if(prior){
      if(this.allowed(prior)&&prior.text===o.text&&at>=prior.at){
       const marker='encountered:'+o.eventId
       record(ref(prior),this.get(marker)?'presented':'encounter')
       this.put(marker,true)
      }
      continue
     }
    }
    if(o.source==='result'){
     this.put('outcome:'+o.identity,true)
     const prior=this.lookup(ref({id:'result-'+o.identity,revision:1}))
     if(prior&&prior.at<=at&&this.allowed(prior)){record(ref(prior),'receipt_shown');continue}
    }
    const id='met-'+digest([o.source,o.identity,o.text]).slice(0,32)
    const v={id,revision:1,scope:'private',own:false,experienced:true,at,origin:'experienced',source:o.source,
     author:o.source==='owner'?'owner':o.source==='result'?'Agent Core':'world',kind:o.source,
     text:o.text,wake,sourceIds:o.eventId?[o.eventId]:[],coverage:o.coverage??'displayed'}
    const key=ref(v),old=this.lookup(key)
    if(!old){
     this.insert(v)
     if(o.eventId)this.db.prepare('INSERT OR IGNORE INTO citation VALUES(?,?,?)').run(key,o.eventId,'encounter')
    }
    if(this.allowed(old??v))record(key,old?'presented':'encounter')
   }
   for(const e of exposures){
    const key=ref({id:e.memoryId,revision:e.revision}),v=this.lookup(key)
    if(this.allowed(v)&&v.at<=at)record(key,'presented')
   }
  })
 }
 // One distinct, immutable closing edition per effective change. Never turn
 // replacements into an ever-growing supersession bundle.
 closeWake({wake,at,note}){
  const text=note?.text??'',scope=note?.private?'restricted':'private'
  requireOK(Number.isSafeInteger(wake)&&wake>0&&(text===''||typeof text==='string'&&text.trim()),'invalid_close')
  return this.once('closed:'+wake,{at,text,scope},()=>{
   requireOK(wake>(this.get('lastClose')??0),'stale_close')
   // Last actions may have no further model call in this wake. Preserve
   // just their confirmed ledger status, even without an explicit read.
   const sql="SELECT payload FROM stream WHERE eid LIKE 'incoming:%' AND kind='action_result' AND json_extract(payload,'$.wake')=? AND at<=?"
   for(const row of this.db.prepare(sql).all(wake,at)){
    const r=JSON.parse(row.payload),v=JSON.parse(r.detail??r.compact)
    if(r.origin!=='agent_action'||!r.eligible||!v.status||!v.action||!r.causal_id||this.get('outcome:'+r.causal_id))continue
    this.meet({wake,at:r.at,iteration:r.iteration,presentation:'ledger:'+r.id,
     observations:[{source:'result',identity:r.causal_id,coverage:'status',eventId:r.id,text:v.action+' '+v.status}]})
   }
   const previous=this.get('pin'),v=previous&&this.lookup(previous)
   this.put('lastClose',wake)
   this.db.prepare('DELETE FROM setting WHERE key=?').run('draft:'+wake)
   if(!text){
    if(previous){
     this.put('pin',null)
     this.event({kind:'unpinned',at,meta:{wake}})
    }
    return
   }
   if(v?.text===text&&v.scope===scope)return
   const next={id:'note-'+wake,revision:1,own:true,author:'Miss Lea',scope,kind:'working_note',origin:'workingNote',at,text,wake}
   this.insert(next);this.put('pin',ref(next))
   this.event({kind:'working_note',at,meta:{wake},key:ref(next)})
  })
 }
 retrieve(meta,options={}){
  this.authorize(meta)
  const {cues={},seed,deliberate=false,excludeSourceIds=[]}=options
  const key=this.get('pin')
  const note=key&&this.lookup(key)
  const matches=note&&note.text===options.note
  const f=this.projection(meta.now,excludeSourceIds)
  const pin=matches&&f.byKey.has(key)?key:null
  const draft=!!options.note&&!matches&&options.iteration>1&&this.get('draft:'+meta.wake)===digest(options.note)
  // A sealed DO note is a draft during an ongoing wake. A revoked or
  // inaccessible archive pointer cannot be resurfaced via that replica.
  const selected=pin?{id:note.id,revision:1,at:note.at}:draft?{draft:true}:null
  const auto=deliberate||this.get('overview')!==false
  const {cards,expectations}=recall(this,f,{pin,cues:{...cues,thought:draft||deliberate?cues.thought:null},
   saved:deliberate?[]:this.get('views')??[],auto,seed:seed??meta.wake,deliberate})
  this.authorize(meta)
  return {selected,...(pin?{text:note.text}:{}),cards,expectations}
 }
 sample(meta,options){return this.retrieve(meta,options).cards}
 dispatch(q){
  this.authorize(q.meta)
  if(q.method==='pagePermission'){
   const key=this.get('pin'),v=key&&this.lookup(key)
   return {ok:v?.text===q.text?this.projection(q.meta.now).byKey.has(key):this.get('draft:'+q.wake)===digest(q.text)}
  }
  if(q.method==='meet')return this.meet(q)
  if(q.method==='close')return this.closeWake(q)
  if(q.method==='context'){
   const reflecting=this.get('dream:'+q.wake)===true
   const focus=reflecting?this.get('focus:'+q.wake):null
   return {reflecting,...this.retrieve(q.meta,focus?{...q.options,deliberate:true,cues:{thought:focus}}:q.options)}
  }
  return super.dispatch(q)
 }
}
