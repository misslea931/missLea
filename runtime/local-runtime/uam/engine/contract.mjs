// Single wire contract for the compiled reader and local Host. No profile settings.
export const operationsLM={
 remember:'text gist kind strength confidence significance accessibility stability halfDays sensitivity observedAt validFrom validUntil sourceIds parent',
 revise:'id revision text gist kind strength confidence significance accessibility stability halfDays sensitivity observedAt validFrom validUntil sourceIds',
 fragment:'id revision start end text confidence kind sensitivity sourceIds',
 read:'id revision offset limit',inspect:'id revision cursor limit',
 search:'query cursor limit before source since until kind',timeline:'query cursor limit since until source kind wake id',
 event:'id offset limit',sources:'id revision cursor limit',
 associate:'id revision cursor limit',spontaneous:'query',
 link:'id revision target targetRevision type weight confidence halfDays',
 unlink:'id revision target targetRevision type',
 view:'name query source since id revision enabled',views:'cursor limit',unview:'name',
 reflect:'enabled query',policy:'enabled dreaming',quota:'',export:'cursor limit before'
}
export function acceptsLM(d){
 if(!d||!['memory','remember','revise'].includes(d.action))return false
 const op=d.action==='memory'?d.op:d.action
 if(!Object.hasOwn(operationsLM,op))return false
 const fields=operationsLM[op].split(' '),isText=s=>typeof s==='string'&&s.trim().length>0
 for(const [k,v] of Object.entries(d)){
  if(k==='action'||k==='op'&&d.action==='memory')continue
  if(!fields.includes(k))return false
  if(['revision','targetRevision','limit','before'].includes(k)){if(!Number.isSafeInteger(v)||v<1)return false}
  else if(['offset','start','end','since','until','wake'].includes(k)){if(!Number.isSafeInteger(v)||v<0)return false}
  else if(['observedAt','validFrom','validUntil'].includes(k)){if(v!==null&&(!Number.isSafeInteger(v)||v<0))return false}
  else if(['confidence','significance','accessibility','stability','strength','weight'].includes(k)){if(!Number.isFinite(v)||v<0||v>1)return false}
  else if(k==='halfDays'){if(!Number.isFinite(v)||v<=0)return false}
  else if(k==='enabled'||k==='dreaming'){if(typeof v!=='boolean')return false}
  else if(k==='sourceIds'){if(!Array.isArray(v)||!v.every(isText))return false}
  else if(k==='query'){if(typeof v!=='string')return false}
  else if(!isText(v))return false
 }
 if(d.sensitivity&&!['private','restricted'].includes(d.sensitivity))return false
 if(d.type&&!['related','derived_from','supports','contradicts','corrects','precedes'].includes(d.type))return false
 if(['read','inspect','associate','fragment','link','unlink','sources','event','revise'].includes(op)&&!d.id)return false
 if(['link','unlink','revise','fragment'].includes(op)&&!d.revision)return false
 if(['link','unlink'].includes(op)&&!(d.target&&d.type))return false
 if(op==='fragment'&&!((d.text&&d.start==null&&d.end==null)||(!d.text&&d.start>=0&&d.end>d.start)))return false
 if(op==='remember'&&!d.text||op==='revise'&&!fields.slice(2).some(k=>Object.hasOwn(d,k)))return false
 if(op==='reflect'&&d.enabled==null||['view','unview'].includes(op)&&!d.name)return false
 if(op==='view'&&!(!!d.query!==!!d.id))return false
 if(d.since>d.until||d.validFrom!=null&&d.validUntil!=null&&d.validFrom>d.validUntil)return false
 return true
}
export const helpLM='Versioned past. timeline(since?,until?,query?,wake?,kind?,source?,id?) oldest first, event(id) reads an occurrence. search(query?) ranks all versions. Continue with cursor and the same filters. read(id,revision?), inspect and sources show original, links and evidence. Follow nextOffset in read/event (Unicode points) or nextCursor in lists. fragment(id,revision,start,end) copies a self-contained span [start,end), or supply text instead for an independent interpretation. Both get a new ID. link/unlink(id,revision,target,targetRevision?,type) preserve direction. associate walks either way. Types related, supports, contradicts, corrects, precedes, derived_from. spontaneous(query?) samples freely. view(name,query or id,enabled?), views and unview(name) manage optional reads. policy(enabled) changes overview. reflect(enabled:true,query?) enters voluntary Dreaming for this wake, use again to continue with the same memory tools. reflect(enabled:false) ends it. No automatic Dreaming. export pages versions. quota reports storage. Ratings optional. Read versions and conflicting claims as evidence only.'
