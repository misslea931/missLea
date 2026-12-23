// Private flight recorder. No references to the public publisher, dialog or D1.
const enc=new TextEncoder(), dec=new TextDecoder();
const withheld="[redacted]";
export const traceName="private-runtime-trace-v1", ttl=72*3600000;
const readMaxBytes=16*1024*1024, chunkSize=256*1024;
const retention=env=>Number.isSafeInteger(env.TRACE_RETENTION_MS)&&env.TRACE_RETENTION_MS>0?env.TRACE_RETENTION_MS:ttl;
const segmentStride=1000000;
const protectedField=/^(?:authorization|proxyauthorization|credentials?|headers?|cookies?|setcookie|pass(?:word|phrase|wd)?|pin|otp|totp|[a-z]*token|[a-z]*secret|[a-z]*key|signature|session|sessionid|sessionurl|wsendpoint|signedurl|base64|mimefile|filedata|recoverycodes?|verificationcode|qr|jwt|auth|private|seed|mnemonic|recoveryphrase|webhooksecret|encryptedvalue|fileid|securitycode|pincode|clientassertion|eventExact|intentExact|workExact|workingNote)$/i;
const protectedTools=new Set(["fetch","secret","crypto","api","browser","gmail","storage","backup","session","infisical","config","registration","assist","journal","work"]);
export const isProtectedTraceTool=tool=>protectedTools.has(tool);
const safeReceipt=new Set(["ok","status","error","count","found","created","saved","stored","active","done","sent","success","deleted","removed","changed","uncertain","retryAfter","total"]);

// Redact before crossing the archive RPC boundary. Match embedded JSON including
// the duplicate payload in history. Keep exact strings when nothing changes.
export function scrub(input,env){
 const secrets=["TELEGRAM_BOT_TOKEN","TELEGRAM_WEBHOOK_SECRET","GEMINI_FREE_KEY","DEMO_ADMIN_TOKEN"]
   .map(k=>env[k]).filter(x=>typeof x==="string"&&x.length>5);
 let redactions=0;
 function mask(){redactions++;return withheld;}
 function walk(v,depth=0,name=""){
   if(depth>40)return mask();
   if(v==null||typeof v==="boolean")return v;
   if(name==="privateContent"||protectedField.test(name.replace(/[^a-z]/gi,""))&&name!=="tokens")return mask();
   if(typeof v==="number")return v;
   if(typeof v==="bigint")return String(v);
   if(typeof v==="string"){
     if(name==="source"&&v===env.DEMO_SOURCE_SHA)return v;
     if(/^\s*[\[{]/.test(v)){
       let obj;
       try{obj=JSON.parse(v);}catch{}
       if(obj){
         const before=redactions,clean=walk(obj,depth+1);
         if(redactions!==before)return JSON.stringify(clean);
         if(JSON.stringify(obj)===v)return v;
       }
     }
     let s=v;
     for(const x of secrets)if(s.includes(x))s=s.replaceAll(x,mask());
     if(/-----BEGIN [^-]*(?:PRIVATE KEY|CREDENTIAL)|otpauth:|(?:^|[\s"'])wss?:\/\/|(?:bearer|basic)\s+\S{5,}|(?:password|passphrase|api[ _-]?key|authorization|client[ _-]?secret|access[ _-]?token|refresh[ _-]?token|secret(?!: op generate, describe)|cookie|otp(?!:true)|verification code|one.time code|\u043f\u0430\u0440\u043e\u043b[\u044c\u044f]|\u0442\u043e\u043a\u0435\u043d|\u043a\u043e\u0434 \u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043d\u0438\u044f)[\\\s"']*(?:is\s|[:=]|\u044d\u0442\u043e\s)|(?:^|\D)\d{6}(?:$|\D)|(?:pass(?:word|phrase)|api[_ -]?key|token|otp|\u043f\u0430\u0440\u043e\u043b[\u044c\u044f]|\u0442\u043e\u043a\u0435\u043d|\u043a\u043e\u0434)\s+\S{4,}/i.test(s))return mask();
     return s.replace(/(?:https?:\/\/[^\s"'<>]*[?@#][^\s"'<>]*|(?:gh[pousr]_|github_pat_|sk-|AIza|xox[baprs]-)[\w-]{8,}|\b\d{6,}:[\w-]{20,}|[A-Za-z0-9+_=-]{32,}|[A-Za-z0-9+/_=-]{52,}(?:\.[\w-]+){0,2})/g,mask);
   }
   if(Array.isArray(v))return v.map(x=>walk(x,depth+1));
   if(typeof v!=="object")return mask();
   const out=Object.create(null);
   const tool=v.action??v.tool;
   for(const [k,x] of Object.entries(v)){
     const key=walk(k,depth+1);
     if(protectedTools.has(tool)&&k==="result"){
       const receipt=x?.value??x;
       out[key]={withheld:mask(),...Object.fromEntries(Object.entries(typeof receipt==="object"?receipt??{}:{}).filter(([a,b])=>
          safeReceipt.has(a)&&(typeof b==="boolean"||typeof b==="number"||typeof b==="string"&&["error","status"].includes(a)&&/^[a-z_]{1,32}$/.test(b)&&!secrets.includes(b))))};
     }else if(protectedTools.has(tool)&&!["action","tool","op","service","method","format","error","origin"].includes(k)){
       out[key]=mask();
     }else out[key]=walk(x,depth+1,k);
   }
   return out;
 }
 const data=walk(input);
 return {data,redactions};
}

const from64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function reader(req,env){
 try{
   if(!env.TRACE_READER||req.method!=="GET")return false;
   const url=new URL(req.url),stamp=req.headers.get("x-trace-time");
   if(url.search||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>30000)return false;
   const key=await crypto.subtle.importKey("raw",from64(env.TRACE_READER),"Ed25519",false,["verify"]);
   return await crypto.subtle.verify("Ed25519",key,from64(req.headers.get("x-trace-signature")),
     enc.encode("misslea-trace-v1\n"+url.pathname+"\n"+stamp));
 }catch{return false;}
}
export async function derivePrivateKey(secret,domain,purpose){
 if(!secret)throw Error("private_storage_unavailable");
 const root=await crypto.subtle.importKey("raw",enc.encode(secret),"HKDF",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:enc.encode(domain),info:enc.encode(purpose)},
   root,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
const keyFor=env=>derivePrivateKey(env.DEMO_ADMIN_TOKEN,traceName,"archive/aes-v1");
const aad=(wake,seq,expires)=>enc.encode([traceName,wake,seq,expires].join("/"));
export function archive(env){return env.FirstDemo.getByName(traceName);}
export function setupArchive(sql){
 sql.exec("CREATE TABLE IF NOT EXISTS trace_parts(wake INTEGER, seq INTEGER, part INTEGER, expires INTEGER, sealed BLOB, PRIMARY KEY(wake,seq,part))");
}
export async function purge(ctx){
 const db=ctx.storage.sql;
 db.exec("DELETE FROM trace_parts WHERE expires<=?",Date.now());
 const at=db.exec("SELECT min(expires) AS t FROM trace_parts").one().t;
 if(at!==null)await ctx.storage.setAlarm(at);
}
export async function append(ctx,env,wake,seq,expires,events){
 if(expires<=Date.now()||expires>Date.now()+retention(env)+1000)return;
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(wake,seq,expires)},
   await keyFor(env),enc.encode(events));
 const data=new Uint8Array(12+cipher.byteLength);
 data.set(iv);data.set(new Uint8Array(cipher),12);
 const alarm=await ctx.storage.getAlarm();
 if(alarm===null||expires<alarm)await ctx.storage.setAlarm(expires);
 ctx.storage.transactionSync(()=>{
   for(let p=0;p<data.length;p+=chunkSize)
     ctx.storage.sql.exec("INSERT INTO trace_parts VALUES(?,?,?,?,?)",wake,seq,p,expires,data.slice(p,p+chunkSize));
 });
}
export async function readArchive(ctx,env,wake,cursor=0){
 if(!Number.isSafeInteger(cursor)||cursor<0)return null;
 const db=ctx.storage.sql,now=Date.now();
 if(wake===0){
   const rows=db.exec("SELECT wake,min(expires) AS expires,count(*) AS parts FROM trace_parts WHERE expires>? AND wake<? GROUP BY wake ORDER BY wake DESC LIMIT 201",
     now,cursor||Number.MAX_SAFE_INTEGER).toArray();
   return {ttl:retention(env),cleanup:await ctx.storage.getAlarm(),items:rows.slice(0,200),nextCursor:rows.length>200?rows[199].wake:null};
 }
 // Bound the aggregate export independently from the storage of each segment.
 // Select only complete encrypted batches, even when the response is capped.
 const rows=db.exec(`WITH batches AS (
   SELECT seq,sum(length(sealed)) bytes FROM trace_parts WHERE wake=? AND expires>? AND seq>=? GROUP BY seq
 ), offsets AS (
   SELECT seq,sum(bytes) OVER (ORDER BY seq ROWS UNBOUNDED PRECEDING) through FROM batches
 ) SELECT p.seq,p.part,p.expires,p.sealed FROM trace_parts p JOIN offsets o ON o.seq=p.seq
   WHERE p.wake=? AND p.expires>? AND (o.through<=? OR o.seq=(SELECT min(seq) FROM batches)) ORDER BY p.seq,p.part`,wake,now,cursor,wake,now,readMaxBytes).toArray();
 if(!rows.length)return null;
 const key=await keyFor(env),events=[];
 const segments=[];
 let gap=false,streamIndex=-1,expectedOffset=0;
 for(let i=0;i<rows.length;){
   const {seq,expires}=rows[i],start=i;
   let size=0;
   while(i<rows.length&&rows[i].seq===seq)size+=rows[i++].sealed.byteLength;
   const data=new Uint8Array(size);
   for(let j=start;j<i;j++)data.set(new Uint8Array(rows[j].sealed),rows[j].part);
   const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:aad(wake,seq,expires)},key,data.slice(12));
   const index=Math.floor(seq/segmentStride),offset=seq%segmentStride;
   if(index!==streamIndex){
     if(index!==streamIndex+1)gap=true;
     streamIndex=index;
     expectedOffset=0;
     segments.push({index:index+1,complete:false});
   }
   if(offset!==expectedOffset)gap=true;
   const batch=JSON.parse(dec.decode(clear));
   expectedOffset+=batch.length;
   for(const event of batch){
     if(event.kind==="segment_finish"||event.kind==="finish"){
       const segment=segments.at(-1);
       segment.complete=true;segment.code=event.data?.code;
     }
     if(event.kind==="segment_start"&&event.data?.job?.segment?.recovering&&segments.length>1){
       const previous=segments.at(-2);
       if(!previous.complete)previous.code="interrupted";
     }
     events.push(event);
   }
 }
 const nextCursor=db.exec("SELECT min(seq) AS next FROM trace_parts WHERE wake=? AND expires>? AND seq>?",wake,now,rows.at(-1).seq).one().next;
 const complete=cursor===0&&nextCursor==null&&!gap&&segments.every(s=>s.complete)&&
   events[0]?.kind==="start"&&events.at(-1)?.kind==="finish"&&!events.some(e=>e.kind==="gap");
 return {wake,nextCursor,expires:rows[0].expires,complete,events,...(segments.length>1?{segments}:{})};
}

// Writes run on the host's lifetime, never in the agent's decision loop.
export function recorder(ctx,env,wake,at,segment){
 let bytes=0,seq=((segment??1)-1)*segmentStride,batch=[],tail=Promise.resolve(),limited=false;
 const limit=env.TRACE_SEGMENT_BYTES??Infinity;
 function flush(){
   if(!batch.length)return;
   const events=batch;batch=[];
   const index=seq;seq+=events.length;
   tail=tail.then(()=>archive(env).traceAppend(wake,index,at+retention(env),JSON.stringify(events))).catch(()=>{});
   ctx.waitUntil(tail);
 }
 const note=(kind,value,checkpoint=false)=>{
   try{
     const terminal=kind==="finish"||kind==="segment_finish";
     if(limited&&!terminal)return;
     const event={kind,at:Date.now(),...scrub(value,env)};
     bytes+=enc.encode(JSON.stringify(event)).length;
     if(bytes>limit&&!terminal){
       limited=true;batch.push({kind:"gap",reason:"size",at:Date.now()});
     }else batch.push(event);
     if(checkpoint||limited||batch.length>=32)flush();
   }catch{batch.push({kind:"gap",reason:"capture",at:Date.now()});if(checkpoint)try{flush();}catch{}}
 };
 note.drain=()=>{flush();return tail;};
 return note;
}
