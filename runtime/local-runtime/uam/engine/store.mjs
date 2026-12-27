import {DatabaseSync} from 'node:sqlite'
import {Field,ref,terms,forCore,decay,DAY} from './field.mjs'
import {randomUUID} from 'node:crypto'

const schema=[
 'CREATE TABLE IF NOT EXISTS edition(seq INTEGER PRIMARY KEY, id TEXT, rev INTEGER, key TEXT UNIQUE, at INTEGER, scope TEXT, body TEXT, legacy TEXT, UNIQUE(id,rev))',
 'CREATE TABLE IF NOT EXISTS stream(seq INTEGER PRIMARY KEY, eid TEXT UNIQUE, at INTEGER, kind TEXT, key TEXT, scope TEXT, payload TEXT)',
 'CREATE TABLE IF NOT EXISTS route(seq INTEGER PRIMARY KEY, a TEXT REFERENCES edition(key), b TEXT REFERENCES edition(key), type TEXT, at INTEGER, until INTEGER, body TEXT)',
 'CREATE TABLE IF NOT EXISTS setting(key TEXT PRIMARY KEY, body TEXT)',
 'CREATE INDEX IF NOT EXISTS time_line ON stream(at,seq)',
 'CREATE INDEX IF NOT EXISTS mentions ON stream(key,at)',
 'CREATE INDEX IF NOT EXISTS reverse_link ON route(b,a)'
].join(';')
const json=JSON.stringify, parse=JSON.parse
const check=(condition,reason)=>{if(!condition)throw Error(reason)}
const open=m=>m.scope==='private'
export const localOnly=m=>m.scope==='private'||m.scope==='restricted'
const isText=x=>typeof x==='string'&&x.trim().length
export class Memory{
 constructor(db=new DatabaseSync(':memory:'),receiptId=randomUUID){
  this.receiptId=receiptId
  this.db=db
  db.exec('PRAGMA foreign_keys=ON;PRAGMA temp_store=MEMORY;'+schema)

 }
 atomic(f){
  if(this.db.isTransaction)return f()
  this.db.exec('BEGIN IMMEDIATE')
  try{const x=f();this.db.exec('COMMIT');return x}
  catch(e){if(this.db.isTransaction)this.db.exec('ROLLBACK');throw e}
 }
 get(key){return parse(this.db.prepare('SELECT body FROM setting WHERE key=?').get(key)?.body??'null')}
 put(key,body){this.db.prepare('INSERT OR REPLACE INTO setting VALUES(?,?)').run(key,json(body))}
 setting(key,value,at){
  return this.atomic(()=>{this.put(key,value);this.event({kind:'setting',at,meta:{key,value},scope:'restricted'})})
 }
 event({eid=this.receiptId(),at,kind,key=null,scope='private',meta={}}){
  check(Number.isSafeInteger(at)&&isText(kind)&&isText(eid),'invalid occurrence')
  if(key){
   const m=this.lookup(key)
   check(m&&at>=m.at,'missing or future version')
   scope=m.scope==='restricted'?'restricted':scope
  }
  const payload=json(meta)
  const r=this.db.prepare('INSERT OR IGNORE INTO stream(eid,at,kind,key,scope,payload) VALUES(?,?,?,?,?,?)')
    .run(eid,at,kind,key,scope,payload)
  if(!r.changes){
   const old=this.db.prepare('SELECT * FROM stream WHERE eid=?').get(eid)
   check(old.kind===kind&&old.key===key&&old.at===at&&old.scope===scope&&old.payload===payload,'receipt collision')
  }
  return !!r.changes
 }
 lookup(key){
  const r=this.db.prepare('SELECT * FROM edition WHERE key=?').get(key)
  return r?this.unpack(r):null
 }
 unpack(r){return {...parse(r.body),id:r.id,revision:r.rev,at:r.at,scope:r.scope}}
 latest(id){
  const r=this.db.prepare('SELECT * FROM edition WHERE id=? ORDER BY rev DESC LIMIT 1').get(id)
  return r?this.unpack(r):null
 }
 insert(m,legacy=null){
  const {id,revision,at,scope='private',...rest}=m
  check(isText(id)&&Number.isSafeInteger(revision)&&revision>=1&&Number.isSafeInteger(at)&&
   ['private','restricted'].includes(scope)&&isText(m.text),'invalid version')
  check(!m.parts||Array.isArray(m.parts)&&m.parts.every(p=>isText(p)&&m.text.includes(p)),'passages must be verbatim')
  check((m.strength==null||Number.isFinite(m.strength)&&m.strength>=0&&m.strength<=1)&&
   (m.halfDays==null||Number.isFinite(m.halfDays)&&m.halfDays>0),'invalid dynamics')
  check(m.validFrom==null||m.validUntil==null||m.validFrom<=m.validUntil,'invalid interval')
  this.db.prepare('INSERT INTO edition(id,rev,key,at,scope,body,legacy) VALUES(?,?,?,?,?,?,?)')
   .run(id,revision,ref(m),at,scope,json(rest),legacy?json(legacy):null)
 }
 write({id=randomUUID(),expected=0,at,own=true,...data}){
  return this.atomic(()=>{
   const old=this.latest(id)
   check((old?.revision??0)===expected,'conflict')
   check(!old||at>=old.at,'out of order')
   check(!old||old.own===own,'wrong authoring path')
   check(!this.db.prepare("SELECT 1 FROM setting WHERE key=?").get('absent:'+id),'missing original')
   const m={...old,...data,own,id,at,revision:expected+1}
   if(old&&(!data.text||data.text===old.text)){
    const start=old.restAt??old.anchor??old.at
    m.restBase=data.strength??(old.restBase??old.strength??1)*decay((at-start)/DAY,old.halfDays??30)
    m.restAt=at
   }
   if(old&&data.text!=null&&old.text!==data.text){
    delete m.restAt;delete m.restBase
    if(!data.parts)delete m.parts
    if(!data.gist)delete m.gist
    delete m.anchor;delete m.fragment;delete m.family
    if(!data.sourceIds)delete m.sourceIds
   }
   if(old?.scope==='restricted'||data.sensitivity==='restricted')m.scope='restricted'
   m.scope??='private'
   if(own){m.author=m.fragment?.of?this.lookup(m.fragment.of)?.author:'Miss Lea';m.origin=data.origin??'deliberate'}
   this.insert(m)
   this.event({kind:own?'authored':'available',key:ref(m),at,meta:{wake:data.wake}})
   if(old)this.link({from:ref(m),to:ref(old),type:'supersedes',at,author:m.author})
   return m
  })
 }
 link(e){
  const {from,to,type,at,weight=1}=e
  const a=this.lookup(from),b=this.lookup(to)
  check(a&&b&&from!==to&&Number.isSafeInteger(at)&&at>=a.at&&at>=b.at&&isText(type),'invalid relation')
  check(weight>=0&&weight<=1&&Number.isFinite(weight)&&(e.halfDays==null||Number.isFinite(e.halfDays)&&e.halfDays>0),'invalid weight')
  for(const [m,p] of [[a,e.fromPart],[b,e.toPart]])check(p==null||Number.isInteger(p)&&m.parts?.[p],'unknown part')
  return this.atomic(()=>{
   const q='a=? AND b=? AND type=? AND until IS NULL AND json_extract(body,\'$.fromPart\') IS ? AND json_extract(body,\'$.toPart\') IS ?'
   const args=[from,to,type,e.fromPart??null,e.toPart??null]
   check(!this.db.prepare('SELECT 1 FROM route WHERE '+q+' AND at>?').get(...args,at),'out of order')
   this.db.prepare('UPDATE route SET until=? WHERE '+q).run(at,...args)
   if(!e.retire)this.db.prepare('INSERT INTO route(a,b,type,at,body) VALUES(?,?,?,?,?)').run(from,to,type,at,json(e))
   this.event({kind:e.retire?'detached':'linked',at,key:from,scope:b.scope,meta:{to,type,fromPart:e.fromPart,toPart:e.toPart,recordedSince:e.legacy?.born_at}})
  })
 }
 timeline({now=Date.now(),from=0,after,limit=Infinity,allow=open,kind,source,query,key}={}){
  check(limit>0,'page size')
  const head=after?.head??this.db.prepare('SELECT max(seq) n FROM stream').get().n??0
  const rows=[],wanted=terms(query)
  const q=this.db.prepare('SELECT s.*,e.body AS doc FROM stream s LEFT JOIN edition e ON e.key=s.key WHERE s.seq<=? AND s.at BETWEEN ? AND ? AND (s.at,s.seq)>(?,?) ORDER BY s.at,s.seq')
  for(const r of q.iterate(head,from,now,after?.at??-1,after?.seq??0)){
   if(!allow(r)||kind&&r.kind!==kind||key&&r.key!==key)continue
   const doc=parse(r.doc)
   if(source&&doc?.source!==source)continue
   const payload=parse(r.payload)
   if(wanted.length){
    const words=new Set(terms([doc?.text,payload?.detail,payload?.compact].join(' ')))
    if(!wanted.some(w=>words.has(w)))continue
   }
   if(rows.length>=limit){
    const last=rows.at(-1)
    return {rows,status:'partial',next:{head,seq:last.seq,at:last.at}}
   }
   const {doc:unused,...entry}=r
   rows.push({...entry,payload})
  }
  return {rows,status:rows.length?'complete':'empty',next:null}
 }
 exact(id,revision,now,allow=open){
  const current=revision==null?this.db.prepare('SELECT * FROM edition WHERE id=? AND at<=? ORDER BY rev DESC LIMIT 1').get(id,now):null
  const m=revision==null?current&&this.unpack(current):this.lookup(ref({id,revision}))
  if(!m||m.at>now||!allow(m))return {status:'unavailable'}
  return {status:'complete',memory:m}
 }
 // A provenance link is not a semantic association. Raw legacy events
 // are only available to a trusted local audit, never offered to a model.
 evidence(id,revision,allow=open){
  const m=this.lookup(ref({id,revision}))
  if(!m||!allow(m)||!allow({scope:'restricted'}))return {status:'unavailable'}
  const links=(this.get('legacySources')??[]).filter(x=>x.memory_id===id&&x.revision===revision)
  const query=this.db.prepare('SELECT * FROM stream WHERE eid=?')
  const rows=links.map(x=>{
   const event=query.get('event:'+x.event_id)
   return {...x,event:event&&allow(event)?parse(event.payload):null}
  })
  return {status:!rows.length?'empty':rows.some(x=>!x.event)?'partial':'complete',rows}
 }
 // The cursor pins a version. On resumption, re-check purpose and access epoch.
 page({id,revision,now,limit,epoch,purpose,cursor},allow=open){
  check(Number.isSafeInteger(limit)&&limit>0&&isText(purpose)&&Number.isSafeInteger(epoch),'invalid page')
  if(cursor&&(epoch!==cursor.epoch||purpose!==cursor.purpose||id!==cursor.id||
   (revision!=null&&revision!==cursor.revision)))return {status:'stale'}
  const {memory:m}=this.exact(id,cursor?.revision??revision,now,allow)
  if(!m)return {status:'unavailable'}
  const text=Array.from(m.text),off=cursor?.off??0
  check(Number.isSafeInteger(off)&&off>=0&&off<text.length,'invalid offset')
  const end=off+limit
  return {id,revision:m.revision,at:m.at,author:m.author,text:text.slice(off,end).join(''),
   status:end<text.length?'partial':'complete',next:end<text.length?{id,revision:m.revision,epoch,purpose,off:end}:null}
 }
 // No irreversible operation exists in the prototype, even under pressure.
 pressure({free,write,recovery}={}){
  if(![free,write,recovery].every(v=>Number.isSafeInteger(v)&&v>=0))return 'unknown'
  if(free>=write+recovery)return 'room'
  this.db.exec('PRAGMA shrink_memory')
  return 'reclaim rebuildable data, remeasure or pause'
 }
}
