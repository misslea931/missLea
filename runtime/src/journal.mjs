const defaults={repo:"misslea931/misslea931.github.io",branch:"journal",file:"entries.json",home:"https://misslea931.github.io/"};
const encoder=new TextEncoder();
const prose=value=>typeof value==="string"&&value.trim().length>0&&value.isWellFormed();
const idOk=id=>prose(id)&&!/[\u0000-\u001f\u007f]/u.test(id);
function target(config){
 const {repo,branch,file,home}={...defaults,...config};
 if(![repo,branch,file,home].every(idOk)||repo.split("/").length!==2||
   [...repo.split("/"),...file.split("/")].some(part=>!part||part==="."||part===".."||part.includes("\\")))throw Error("journal_target");
 const base=new URL(home);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw Error("journal_target");
 const encode=x=>x.split("/").map(encodeURIComponent).join("/");
 const root="/repos/"+encode(repo);
 return {root,branch,path:root+"/contents/"+encode(file),home:base.href};
}
const fields={list:["before"],read:["id"],create:["id","title","text"],edit:["id","revision","title","text"],delete:["id","revision"]};

export function validJournalAction(d){
 if(!Object.hasOwn(fields,d.op)||Object.keys(d).some(k=>!["action","op","destination","fresh",...fields[d.op]].includes(k)))return false;
 if(d.op==="list")return !("before" in d)||idOk(d.before);
 if(!idOk(d.id))return false;
 if(d.op==="read")return true;
 if(d.op!=="create"&&(!Number.isSafeInteger(d.revision)||d.revision<1))return false;
 if(d.op==="delete")return true;
 if("title" in d&&!prose(d.title)||"text" in d&&!prose(d.text))return false;
 return d.op==="create"?("title" in d&&"text" in d):("title" in d||"text" in d);
}

function encoded(bytes){
 const chunks=[];
 for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
 return btoa(chunks.join(""));
}

function manifest(value){
 if(value?.version!==1||!Array.isArray(value.entries))throw Error("journal_format");
 const ids=new Set();
 for(const row of value.entries){
   if(!idOk(row?.id)||ids.has(row.id)||!prose(row.title)||!prose(row.text)||
      !Number.isSafeInteger(row.revision)||row.revision<1||
      !Number.isFinite(Date.parse(row.createdAt))||!Number.isFinite(Date.parse(row.updatedAt)))throw Error("journal_format");
   ids.add(row.id);
 }
 return value.entries;
}

export async function runJournal(call,d,now=Date.now()){
 if(!validJournalAction(d))return {error:"journal_action"};
 let address;
 try{address=target(d.destination);}catch{return {error:"journal_target"};}
 const {path,branch,home,root}=address;
 const get=await call({action:"github",api:true,method:"GET",path:path+"?ref="+encodeURIComponent(branch),
   accept:"application/vnd.github.object+json"});
 let source=get.value?.data;
 if(source?.encoding==="none"&&/^[a-f0-9]{40}$/.test(source.sha)){
   // Read the exact blob, never a second potentially newer branch tip.
   const blob=await call({action:"github",api:true,method:"GET",path:root+"/git/blobs/"+source.sha});
   if(blob.value?.status!==200||blob.value.data?.sha!==source.sha)return {error:"journal_read",status:blob.value?.status};
   source=blob.value.data;
 }
 if(get.value?.status!==200||!source||source.encoding!=="base64"||!/^[a-f0-9]{40}$/.test(source.sha))return {error:"journal_read",status:get.value?.status};
 let entries;
 try{
   const bytes=Uint8Array.from(atob(source.content.replace(/\s/g,"")),c=>c.charCodeAt(0));
   entries=manifest(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
 }catch{return {error:"journal_format"};}
 if(d.op==="list"){
   const previous=d.before?entries.findIndex(row=>row.id===d.before):-1;
   if(d.before&&previous<0)return {error:"journal_cursor"};
   const start=previous+1;
   const page=entries.slice(start,start+20).map(({text,...row})=>row);
   return {entries:page,before:entries.length>start+page.length?page.at(-1).id:null};
 }
 const index=entries.findIndex(row=>row.id===d.id),prior=entries[index],url=home+"#entry-"+encodeURIComponent(d.id);
 if(d.op==="read")return prior?{entry:prior,url}:{error:"journal_not_found"};
 if(d.op==="delete"&&!prior)return {id:d.id,deleted:true};
 if(d.op==="edit"&&!prior)return {error:"journal_not_found"};
 const identical=prior&&["title","text"].every(k=>!(k in d)||d[k]===prior[k]);
 if(d.op==="create"&&prior)return identical?{id:prior.id,revision:prior.revision,url}:{error:"journal_id_exists"};
 if(d.op==="edit"&&identical&&[d.revision,d.revision+1].includes(prior.revision))return {id:prior.id,revision:prior.revision,url};
 if(prior&&prior.revision!==d.revision)return {error:"journal_conflict",revision:prior.revision};
 const at=new Date(now).toISOString();
 let revision;
 if(d.op==="create"){
   revision=1;
   entries.unshift({id:d.id,title:d.title,text:d.text,revision,createdAt:at,updatedAt:at});
 }else if(d.op==="edit"){
   revision=prior.revision+1;
   if(!Number.isSafeInteger(revision))return {error:"journal_revision"};
   entries[index]={...prior,title:d.title??prior.title,text:d.text??prior.text,revision,updatedAt:at};
 }else entries.splice(index,1);
 const bytes=encoder.encode(JSON.stringify({version:1,entries},null,2)+"\n");
 const put=await call({action:"github",api:true,method:"PUT",path,select:["content","sha"],
   body:{message:"Journal · "+d.op+" "+d.id,branch,sha:source.sha,content:encoded(bytes)}});
 if([409,422].includes(put.value?.status))return {error:"journal_conflict",status:put.value.status};
 if(put.value?.status!==200||!/^[a-f0-9]{40}$/.test(put.value?.data))return {error:"journal_write_unconfirmed",status:put.value?.status};
 return d.op==="delete"?{id:d.id,deleted:true}:{id:d.id,revision,url};
}
