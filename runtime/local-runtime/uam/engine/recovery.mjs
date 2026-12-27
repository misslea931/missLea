// Trusted, ordered operations only. Store these envelopes outside the target failure domain.
import {hash} from './bio.mjs'
import {bindLiving} from './port.mjs'
import assert from 'node:assert/strict'
const json=JSON.stringify
export function apply(m,entry){
 const {seq,previous,at,q}=entry
 assert(Number.isSafeInteger(seq)&&seq>0&&Number.isSafeInteger(at))
 assert(['sync','close','meet','capture','action','draft','observation'].includes(q.method)&&!q.meta)
 if(q.method==='action')assert(q.actionId&&['remember','fragment','view','unview','link','unlink','policy','reflect','revise'].includes(q.command.op))
 const fp=hash(json(entry))
 return m.atomic(()=>{
  const prior=m.get('replay:'+seq)
  if(prior){assert.equal(prior,fp,'journal collision');return fp}
  const head=m.get('head')??{seq:0,digest:null}
  assert.equal(head.seq+1,seq,'journal gap')
  assert.equal(head.digest,previous,'journal fork')
  const ids=[m.uid,m.receiptId]
  let i=0
  m.uid=m.receiptId=()=>hash(json([fp,i++]))
  try{
   const r=bindLiving(m,{clock:()=>at})(q)
   if(r?.error)throw Error(r.error)
   m.put('replay:'+seq,fp);m.put('head',{seq,digest:fp})
   return fp
  }finally{[m.uid,m.receiptId]=ids}
 })
}
export function batch(m,entries){
 return m.atomic(()=>entries.map(e=>apply(m,e)))
}
