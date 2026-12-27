import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {Biography,hash} from '../engine/bio.mjs'
import {bindLiving} from '../engine/port.mjs'
const location=root=>join(root,'archive','archive.sqlite')
function audit(db){
 const ok=db.prepare("pragma quick_check").get().quick_check==='ok'&&!db.prepare("pragma foreign_key_check").get()
 if(!ok||!db.prepare("select id from applied_batch where id='biography/v1'").get())throw Error('archive_integrity')
 const setting=k=>JSON.parse(db.prepare('select body from setting where key=?').get(k).body)
 const count=db.prepare("select count(*) n from stream where eid like 'event:%' or eid like 'incoming:%'").get().n
 if(count!==setting('watermark')||setting('sequenceBase')!==0||!setting('lastClose'))throw Error('archive_gap')
 return true
}
export function attachArchive(root,snapshot){
 const item=snapshot.objects.foreground.uam
 if(item?.version!==1||!item.image)throw Error('archive_missing')
 const bytes=gunzipSync(Buffer.from(item.image,'base64'))
 if(item.sha256!==hash(bytes)||bytes.length!==item.bytes)throw Error('archive_checksum')
 const path=location(root)
 if(existsSync(path)){
  if(hash(readFileSync(path))!==item.sha256)throw Error('archive_existing')
  return
 }
 mkdirSync(join(root,'archive'),{recursive:true})
 const temp=path+'.verify'
 writeFileSync(temp,bytes,{flag:'wx',mode:0o600})
 const db=new DatabaseSync(temp,{readOnly:true})
 try{audit(db)}finally{db.close()}
 renameSync(temp,path)
}
export function forImport(snapshot,root){
 const f=snapshot.objects.foreground
 if(!f.uam||hash(readFileSync(location(root)))!==f.uam.sha256)throw Error('archive_mismatch')
 const {uam,...foreground}=f
 return {...snapshot,objects:{...snapshot.objects,foreground}}
}
if(!isMainThread&&workerData?.archive){
 const db=new DatabaseSync(workerData.archive)
 db.exec('pragma journal_mode=delete;pragma synchronous=FULL;pragma trusted_schema=off;pragma busy_timeout=5000;')
 audit(db)
 const m=new Biography(db),call=bindLiving(m)
 const execute=q=>{
  if(q.method==='portable'){
   audit(db)
   const image=db.serialize()
   return {version:1,bytes:image.length,sha256:hash(image),image:gzipSync(image,{level:3}).toString('base64')}
  }
  if(q.method==='shutdown'){db.close();return true}
  if(q.method==='probe'){
   const t=performance.now(),wake=m.get('lastClose')+1,note=m.get('pin')&&m.lookup(m.get('pin'))
   const r=call({method:'context',options:{iteration:1,note:note?.text,cues:{thought:note?.text},seed:Math.imul(wake,2654435761)+1},wake})
   const page=call({method:'action',wake,command:{action:'memory',op:'timeline',limit:1}})
   return {ok:audit(db),selected:!!r.selected,exact:!!note&&note.text===r.text,associations:r.cards.length,earliest:page.items?.[0]?.at,ms:Math.round(performance.now()-t),...call({method:'summary'}).archive}
  }
  return call(q)
 }
 parentPort.on('message',({id,q})=>{
  try{const value=execute(q);parentPort.postMessage({id,value})}
  catch{parentPort.postMessage({id,failed:true})}
 })
 parentPort.postMessage({id:0,value:true})
}
export async function openArchive(root,log=()=>{}){
 const path=location(root)
 if(!existsSync(path))throw Error('archive_required')
 const worker=new Worker(new URL(import.meta.url),{workerData:{archive:path},execArgv:[]})
 let serial=0,stopped=false
 const waiting=new Map()
 const fail=()=>{
  stopped=true
  for(const p of waiting.values())p.reject(Error('archive_unavailable'))
  waiting.clear()
 }
 worker.on('error',fail);worker.on('exit',fail)
 worker.on('message',({id,value,failed})=>{
  const p=waiting.get(id)
  waiting.delete(id)
  if(failed)p?.reject(Error('archive_operation'))
  else p?.resolve(value)
 })
 const wait=id=>new Promise((resolve,reject)=>waiting.set(id,{resolve,reject}))
 const send=q=>{
  if(stopped)throw Error('archive_unavailable')
  const id=++serial
  const p=wait(id)
  worker.postMessage({id,q})
  return p
 }
 await wait(0)
 return {
  send,
  async handler(req){
   let method
   try{
    const q=await req.json()
    method=q.method
    if(!['summary','guard','context','watermark','sync','draft','capture','close','meet','action','experience','sql','pagePermission'].includes(method))return new Response(null,{status:403})
    return Response.json(await send(q))
   }catch{log({archive:'unavailable',method});return new Response(null,{status:503})}
  },
  async close(){try{if(!stopped)await send({method:'shutdown'})}finally{await worker.terminate()}}
 }
}
