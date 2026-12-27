import {DatabaseSync,constants as S} from 'node:sqlite'
import {ref} from './field.mjs'
// A statement runs on an expendable projection with no connection to the private store.
export function sqlView(field,events,{statement,args=[],offset=0,limit=50}){
 if(typeof statement!=='string'||!/^\s*select\b/i.test(statement)||statement.includes(';')||
  !Array.isArray(args)||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1)return {error:'read_only_select'}
 const db=new DatabaseSync(':memory:',{enableDoubleQuotedStringLiterals:false})
 try{
  db.exec('PRAGMA temp_store=MEMORY;CREATE TABLE living_memory(seq,id,revision,kind,content,strength,confidence,significance,accessibility,stability,derived_from,created_at,updated_at,origin,sensitivity,observed_at,valid_from,valid_until,fidelity);CREATE TABLE versions AS SELECT * FROM living_memory;CREATE TABLE living_memory_edges(source,target,type,weight,confidence,sourceRevision,targetRevision);CREATE TABLE experience_stream(sequence,id,kind,wake,iteration,causal_id,origin,at,detail,compact,eligible,material,detail_until,expires_at);BEGIN')
  const insert=(name,n)=>db.prepare('INSERT INTO '+name+' VALUES('+Array(n).fill('?').join(',')+')')
  const v=insert('versions',19),m=insert('living_memory',19),e=insert('living_memory_edges',7),x=insert('experience_stream',14)
  for(const [i,r] of field.rows.entries()){
   const row=[r.seq??i+1,r.id,r.revision,r.kind,r.text,field.rest[i],r.confidence,r.significance,r.accessibility,r.stability,
    null,new Date(r.createdAt??r.at).toISOString(),new Date(r.at).toISOString(),r.origin,r.scope,r.observedAt,r.validFrom,r.validUntil,'full'].map(a=>a??null)
   v.run(...row)
   if(field.head.get(r.id)===i)m.run(...row)
   for(const a of field.links(i))if(a.from===ref(r)){
    const b=field.rows[a.i];e.run(r.id,b.id,a.relation,a.w,a.confidence??null,r.revision,b.revision)
   }
  }
  for(const r of events)if(r.coverage!=='withheld')x.run(...[r.sequence,r.id,r.kind,r.wake,r.iteration,r.causalId,r.origin,r.at,JSON.stringify(r.detail),
   JSON.stringify(r.compact),r.eligible,r.material,r.detailUntil,r.expiresAt].map(a=>a??null))
  db.exec('COMMIT;PRAGMA query_only=ON')
  const names=new Set(['living_memory','versions','living_memory_edges','experience_stream'])
  db.setAuthorizer((code,a,b)=>code===S.SQLITE_SELECT||code===S.SQLITE_READ&&names.has(a)||
   code===S.SQLITE_FUNCTION&&!['load_extension','writefile','readfile'].includes(b)?S.SQLITE_OK:S.SQLITE_DENY)
  const rows=db.prepare('SELECT * FROM (\n'+statement+'\n) LIMIT ? OFFSET ?').all(...args,limit+1,offset)
  return {rows:rows.slice(0,limit),offset,nextOffset:rows.length>limit?offset+limit:null,privateContext:!/^\s*select\s+count\s*\(\s*\*\s*\)(?:\s+as\s+[a-z_]\w*)?\s+from\s+(?:living_memory|experience_stream|living_memory_edges|versions)\s*$/i.test(statement)}
 }catch{return {error:'sql_failed'}}
 finally{db.close()}
}
