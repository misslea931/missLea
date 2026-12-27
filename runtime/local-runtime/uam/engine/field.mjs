// Pure, disposable projection. The report imports this exact module inline.
export const DAY=86400000
export const ref=m=>JSON.stringify([m.id,m.revision])
export function rng(seed){
 let x=seed>>>0
 return ()=>{x=(x+0x6D2B79F5)|0;let a=Math.imul(x^x>>>15,1|x)
  a^=a+Math.imul(a^a>>>7,61|a);return ((a^a>>>14)>>>0)/4294967296}
}
export const terms=t=>String(t??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]
export function decay(days,half=30,law='power'){
 const age=Math.max(0,days)/half
 return law==='none'?1:law==='exp'?2**(-age):1/(1+age)
}
function bag(words){
 const tf=new Map()
 for(const w of words)tf.set(w,(tf.get(w)??0)+1)
 return {tf,n:words.length}
}
// A document is one authored version. Parts are optional literal passages.
// Document frequency and wake tickets never count the number of passages.
export class Lexicon {
 constructor(docs){
  this.post=new Map();this.docs=[];let total=0,local=0,count=0
  for(const [words,parts=[]] of docs){
   const b=bag(words),index=this.docs.length
   total+=b.n
   b.parts=parts.map(p=>{local+=p.length;count++;return bag(p)})
   for(const w of b.tf.keys()){
    if(!this.post.has(w))this.post.set(w,[])
    this.post.get(w).push(index)
   }
   this.docs.push(b)
  }
  this.mean=total/docs.length||1;this.partMean=local/count||1
 }
 rank(query,mode='whole'){
  const hits=new Map(),N=this.docs.length
  for(const w of new Set(query)){
   const list=this.post.get(w)
   if(!list)continue
   const idf=Math.log((N+1)/(list.length+0.5))
   for(const i of list){
    if(!hits.has(i))hits.set(i,[])
    hits.get(i).push([w,idf])
   }
  }
  const score=(b,ws,avg)=>ws.reduce((s,[w,idf])=>{
   const f=b.tf.get(w)??0
   return s+idf*2.2*f/(f+1.2*(.25+.75*b.n/avg))
  },0)
  return [...hits].map(([i,ws])=>{
   const b=this.docs[i],whole=score(b,ws,this.mean)
   let best=0,part=null
   for(const [j,p] of b.parts.entries()){
    const s=score(p,ws,this.partMean)
    if(s>best){best=s;part=j}
   }
   return {i,part,score:mode==='local'?best:mode==='blend'?(best+whole)/2:whole}
  }).sort((a,b)=>b.score-a.score||b.i-a.i)
 }
}
export class Field {
 constructor(rows,edges=[],now=Date.now(),options={}){
  this.now=now;this.options=options
  this.rows=rows.filter(m=>m.at<=now).sort((a,b)=>a.at-b.at)
  this.byKey=new Map();this.head=new Map();this.adj=new Map()
  this.rows.forEach((m,i)=>{
   this.byKey.set(ref(m),i)
   const prev=this.head.get(m.id)
   if(prev===undefined||this.rows[prev].revision<m.revision)this.head.set(m.id,i)
  })
  this.lex=null
  for(const e of edges){
   if(e.at>now||e.until!=null&&now>=e.until)continue
   const a=this.byKey.get(e.from),b=this.byKey.get(e.to)
   if(a===undefined||b===undefined)continue
   const w=(e.weight??1)*decay((now-(e.anchor??e.at))/DAY,e.halfDays??30,options.law)
   for(const [i,j,part] of [[a,b,e.toPart],[b,a,e.fromPart]]){
    if(!this.adj.has(i))this.adj.set(i,[])
    this.adj.get(i).push({i:j,w,e,part})
   }
  }
  // Historical metadata for the SQL compatibility view only.
  this.rest=Float64Array.from(this.rows,m=>m.strength??1)
 }
 search(query,mode='whole'){
  this.lex??=new Lexicon(this.rows.map(m=>[terms(m.text),(m.parts??[]).map(terms)]))
  return this.lex.rank(terms(query),mode).map(x=>({...x,m:this.rows[x.i]}))
 }
 links(i){
  return (this.adj.get(i)??[]).map(({i:j,w,e,part})=>({i:j,part,w,relation:e.type,from:e.from,to:e.to,
   fromPart:e.fromPart,toPart:e.toPart,at:e.at,recordedSince:e.legacy?.born_at,author:e.author,confidence:e.confidence}))
 }
 // Close explicit disagreement and revision components before packing.
 component(i){
  const found=new Set([i])
  for(const n of found)for(const x of this.adj.get(n)??[])
   if(['contradicts','corrects','supersedes'].includes(x.e.type))found.add(x.i)
  return found
 }
 present(i,part,via){
  const members=this.component(i),m=this.rows[i]
  const full=members.size>1||part==null||!m.parts?.[part]
  const render=(r,text)=>({id:r.id,revision:r.revision,at:r.at,author:r.author,kind:r.kind,origin:r.origin,fragment:r.fragment?true:undefined,
   source:r.source,coverage:r.coverage,validFrom:r.validFrom,validUntil:r.validUntil,confidence:r.confidence,text})
  const card={...render(m,full?m.text:m.parts[part]),via,fidelity:full?'full':'fragment'}
  if(!full)card.part=part
  if(members.size>1){
   card.together=[...members].filter(j=>j!==i).map(j=>render(this.rows[j],this.rows[j].text))
   card.relations=[...members].flatMap(j=>this.links(j).filter(x=>members.has(x.i)&&x.from===ref(this.rows[j]))
     .map(({i,part,w,...relation})=>relation))
  }
  return card
 }
}
export function forCore(cards){
 // Keep the true origin but disable the independent 155-character self excerpt.
 return cards.map(({origin,...card})=>({...card,authoredVia:origin}))
}

