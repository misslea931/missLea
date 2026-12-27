// Ephemeral walk over admitted immutable versions. No persistent similarity scores.
import {ref,terms,DAY,decay,rng,forCore} from './field.mjs'
const conflicts=new Set(['contradicts','corrects','supersedes'])
export function admitted(rows,edges,deny){
 const keep=new Set(rows.filter(r=>!deny.has(r.id)).map(ref))
 // A withheld qualification prevents automatic presentation of the other half.
 const peers=new Map()
 for(const {from:a,to:b,type} of edges)if(conflicts.has(type)){
  for(const [x,y] of [[a,b],[b,a]]){if(!peers.has(x))peers.set(x,[]);peers.get(x).push(y)}
 }
 const removed=new Set([...peers.keys()].filter(x=>!keep.has(x)))
 for(const x of removed)for(const y of peers.get(x)??[]){keep.delete(y);removed.add(y)}
 return [rows.filter(r=>keep.has(ref(r))),edges.filter(e=>keep.has(e.from)&&keep.has(e.to))]
}
