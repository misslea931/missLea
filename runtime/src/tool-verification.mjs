import {readDecision} from "./decision-protocol.mjs";

export const verificationPhases=["read","storage","mail","credentials","management","browser"];

// Every command passes the ordinary Decision Protocol before reaching the
// ordinary executor. Results are reduced to safe assertions before they
// leave the Agent. The caller cannot supply a command or a resource name.
export async function verifyTools(phase,execute){
 const checks={},id="verification-"+crypto.randomUUID(),marker="Miss Lea synthetic fixture";
 const value=r=>r?.value??r;
 const status=r=>value(r)?.status;
 const check=async(name,command,assertion)=>{
   let r;
   try{
     const {action,...args}=command;
     const decision=readDecision("json","cloudflare",{raw:JSON.stringify({actions:[{tool:action,arguments:args}]})});
     if(!decision.plan){checks[name]={ok:false,error:"decision_contract"};return null;}
     r=await execute(decision.plan.actions[0]);
     const error=r?.error??value(r)?.error;
     checks[name]={ok:assertion(r)===true,...(Number.isInteger(status(r))?{status:status(r)}:{}),
       ...(typeof error==="string"&&/^[a-z0-9_]{1,60}$/.test(error)?{error}:{})};
     return r;
   }catch{checks[name]={ok:false,error:"transport_or_assertion"};return r;}
 };
 const cmd=(action,op,extra={})=>({action,op,...extra});
 const get=(name,action,op,extra,assertion)=>check(name,cmd(action,op,extra),assertion);
 const ok=r=>!r?.error&&!value(r)?.error&&value(r)!=null;
 if(phase==="read"){
   const inventory=await check("inventory",{action:"inventory"},r=>ok(r)&&Array.isArray(value(r).storage));
   const contact=value(inventory)?.ownerContact;
   checks.ownerTelegram={ok:contact?.telegram?.verified===true};
   checks.ownerEmail={ok:contact?.email?.verified===true,status:contact?.email?.status??"unavailable"};
   await check("history",{action:"history",limit:1},Array.isArray);
   await check("observe",{action:"observe"},ok);
   await get("runtime.status","runtime","status",{},r=>Number.isSafeInteger(r?.fallbackMs));
   const journal=await get("journal.list","journal","list",{},r=>Array.isArray(r?.entries));
   if(typeof journal?.entries?.[0]?.id==="string")await get("journal.read","journal","read",{id:journal.entries[0].id},r=>r?.entry?.id===journal.entries[0].id);
   await get("config.list","config","list",{},r=>Array.isArray(value(r)));
   await get("secret.list","secret","list",{},r=>Array.isArray(value(r)));
   await get("infisical.list","infisical","list",{},r=>Array.isArray(value(r)));
   await check("github.read",{action:"github",path:"/branches/main"},r=>status(r)===200);
   await check("github.api",{action:"github",api:true,path:"/repos/misslea931/missLea"},r=>status(r)===200);
   await check("github.userGrant",{action:"github",api:true,asUser:true,path:"/user"},r=>status(r)===200);
   await get("worker.list","worker","list",{},r=>Array.isArray(value(r)));
   await get("worker.source","worker","source",{},r=>typeof value(r)==="string"&&value(r).length>0);
   await get("worker.active","worker","active",{},r=>Array.isArray(value(r))&&value(r).length>0);
   await get("worker.versions","worker","versions",{},r=>Array.isArray(value(r))&&value(r).length>0);
   const host=await get("worker.hostActive","worker","active",{name:"misslea-first-demo"},r=>Array.isArray(value(r))&&value(r).length===1);
   const hostVersion=value(host)?.[0]?.id;
   if(hostVersion)await get("worker.compatible","worker","compatible",{name:"misslea-first-demo",version:hostVersion},r=>value(r)?.compatible===true);
   await get("worker.api","worker","api",{path:"/settings"},r=>status(r)===200);
   await get("worker.account","worker","account",{path:"/queues"},r=>status(r)===200);
   await check("cloudflare.read",{action:"cloudflare",path:"/d1/database"},r=>status(r)===200);
   await check("fetch",{action:"fetch",url:"https://misslea931.github.io/missLea/"},r=>r?.status===200&&typeof r.text==="string");
   await check("api.read",{action:"api",origin:"https://misslea931.github.io",path:"/missLea/",format:"text"},r=>status(r)===200);
   await get("gmail.grant","gmail","grant",{},r=>value(r)?.owner===true);
   await get("gmail.changes","gmail","changes",{},r=>typeof value(r)?.cursor==="string"&&Array.isArray(value(r)?.items));
   const session=await get("session.verify","session","verify",{},r=>value(r)==="verified");
   if(session?.error==="missing"){
     try{
       await get("session.open","session","open",{},r=>value(r)==="stored");
       await get("session.openedVerify","session","verify",{},r=>value(r)==="verified");
       await get("session.rotate","session","rotate",{},r=>value(r)==="stored");
       await get("session.rotatedVerify","session","verify",{},r=>value(r)==="verified");
     }finally{
       await get("session.revoke","session","revoke",{},r=>value(r)==="closed");
       await get("session.absent","session","verify",{},r=>r?.error==="missing");
     }
   }
   const sent=await check("gmail.sentQuery",{action:"gmail",path:"messages?maxResults=10&q=in%3Asent%20to%3Aowner%40example.com"},r=>status(r)===200);
   checks.placeholderSent={ok:status(sent)===200,count:Array.isArray(value(sent)?.data?.messages)?value(sent).data.messages.length:0};
   const sentId=value(sent)?.data?.messages?.[0]?.id;
   if(typeof sentId==="string"&&/^[\w-]+$/.test(sentId)){
     const message=await check("gmail.sentMetadata",{action:"gmail",path:"messages/"+sentId},r=>status(r)===200);
     const data=value(message)?.data;
     checks.placeholderSent.recipientConfirmed=typeof data?.headers?.to==="string"&&/\bowner@example\.com\b/i.test(data.headers.to);
     checks.placeholderSent.sentLabel=Array.isArray(data?.labelIds)&&data.labelIds.includes("SENT");
   }
   for(const service of ["drive","b2"]){
     await get(service+".inspect","storage","inspect",{service},r=>value(r)==="available");
     const grant=await get(service+".grant","storage","grant",{service},ok);
     const bucket=value(grant)?.buckets?.[0]?.id;
     if(service==="b2"&&typeof bucket==="string")await get("b2.api","storage","api",{service,path:"b2_list_file_names",data:{bucketId:bucket,maxFileCount:1}},r=>status(r)===200&&Array.isArray(value(r)?.data?.files));
   }
 }else if(phase==="storage"){
   const drive=(name,args,assertion)=>get(name,"storage","api",{service:"drive",...args},assertion);
   let file;
   try{
     const made=await drive("drive.createMultipart",{path:"files?uploadType=multipart&fields=id",upload:true,
       body:{name:id+".txt",mimeType:"text/plain",appProperties:{missleaToolCheck:id}},text:marker,contentType:"text/plain"},r=>status(r)===200&&typeof value(r)?.data?.id==="string");
     file=value(made)?.data?.id;
     if(file){
       await drive("drive.readback",{path:"files/"+file+"?alt=media",format:"text"},r=>status(r)===200&&value(r).data===marker);
       await drive("drive.updateMedia",{path:"files/"+file+"?uploadType=media&fields=id",upload:true,text:marker+" revised",contentType:"text/plain"},r=>status(r)===200&&value(r)?.data?.id===file);
       await drive("drive.revisedReadback",{path:"files/"+file+"?alt=media",format:"text"},r=>status(r)===200&&value(r).data===marker+" revised");
     }
   }finally{
     // Discover a created file even if its response was lost. Restrict cleanup
     // to the unique app property, exact name and verified ownership.
     const found=await drive("drive.cleanupLookup",{path:"files?"+new URLSearchParams({q:"trashed = false and 'me' in owners and appProperties has { key='missleaToolCheck' and value='"+id+"' }",fields:"files(id,name,ownedByMe,appProperties)"})},r=>status(r)===200);
     const candidates=value(found)?.data?.files??[];
     const targets=new Set(candidates.filter(r=>r.name===id+".txt"&&r.ownedByMe===true&&r.appProperties?.missleaToolCheck===id).map(r=>r.id));
     if(file)targets.add(file);
     for(const target of targets){
       const meta=await drive("drive.cleanupIdentity",{path:"files/"+target+"?fields=id,name,ownedByMe,appProperties"},r=>status(r)===200&&value(r)?.data?.name===id+".txt"&&value(r)?.data?.ownedByMe===true&&value(r)?.data?.appProperties?.missleaToolCheck===id);
       if(checks["drive.cleanupIdentity"].ok){
         await drive("drive.delete",{path:"files/"+target,method:"DELETE",format:"status"},r=>status(r)===204);
         await drive("drive.absent",{path:"files/"+target+"?fields=id",format:"status"},r=>status(r)===404);
       }
     }
   }
   const name=id+".json";let saved;
   try{
     saved=await get("b2.save","storage","save",{service:"b2",name,data:{marker}},r=>typeof value(r)?.fileId==="string");
     if(value(saved)?.fileId){
       await get("b2.read","storage","read",{service:"b2",name},r=>value(r)?.marker===marker||value(r)?.data?.marker===marker);
       await get("b2.list","storage","list",{service:"b2",cursor:name},r=>Array.isArray(value(r)?.files)&&value(r).files.some(file=>file.name===name));
     }
   }finally{
     const listed=await get("b2.cleanupLookup","storage","list",{service:"b2",cursor:name},r=>Array.isArray(value(r)?.files));
     const targets=new Set((value(listed)?.files??[]).filter(file=>file.name===name).map(file=>file.id));
     if(value(saved)?.fileId)targets.add(value(saved).fileId);
     let index=0;
     for(const fileId of targets)await get("b2.delete."+(++index),"storage","delete",{service:"b2",name,fileId},r=>value(r)?.fileId===fileId);
     await get("b2.absent","storage","list",{service:"b2",cursor:name},r=>Array.isArray(value(r)?.files)&&!value(r).files.some(file=>file.name===name));
   }
 }else if(phase==="mail"){
   const mail=(name,op,args,assertion)=>get(name,"gmail",op,args,assertion);
   const files=new Set();let draft;
   const subject="trial"+crypto.randomUUID().replace(/[-0-9]/g,"x");
   try{
     const created=await mail("gmail.draft","draft",{to:"misslea931@gmail.com",subject,text:marker,files:[{name:"fixture.txt",type:"text/plain",base64:btoa(marker)}]},r=>status(r)===200&&typeof value(r)?.data?.id==="string");
     draft=value(created)?.data?.id;
     if(draft){
       const read=await check("gmail.draftRead",{action:"gmail",path:"drafts/"+draft},r=>status(r)===200&&typeof value(r)?.data?.message?.id==="string");
       const message=value(read)?.data?.message?.id;
       if(message){
         const parts=await mail("gmail.parts","parts",{message},r=>Array.isArray(value(r))&&value(r).length>=2);
         const attachment=value(parts)?.find(part=>part.attachment||part.mime==="text/plain"&&part.part==="1");
         if(attachment){
           const saved=await mail("gmail.attachment","attachment",{message,part:attachment.part},r=>typeof value(r)?.file==="string");
           const file=value(saved)?.file;
           if(file){files.add(file);await mail("gmail.fileRead","fileRead",{file,format:"text"},r=>value(r)?.text===marker);}
         }
         const mime=await mail("gmail.mime","mime",{message},r=>typeof value(r)?.file==="string");
         const file=value(mime)?.file;
         if(file){files.add(file);await mail("gmail.mimeRead","fileRead",{file},r=>value(r)?.type==="message/rfc822"&&typeof value(r)?.base64==="string");}
       }
     }
   }finally{
     let index=0;
     for(const file of files)await mail("gmail.fileDelete."+(++index),"fileDelete",{file},r=>value(r)?.removed===true);
     if(!draft){
       // A lost creation response can be reconciled via the unique subject.
       const matches=await check("gmail.cleanupLookup",{action:"gmail",path:"messages?"+new URLSearchParams({q:"in:drafts subject:"+subject,maxResults:"10"})},r=>status(r)===200);
       const messageIds=new Set((value(matches)?.data?.messages??[]).map(item=>item.id));
       if(messageIds.size===1){
         const list=await check("gmail.cleanupDrafts",{action:"gmail",path:"drafts?maxResults=100"},r=>status(r)===200);
         const found=value(list)?.data?.drafts?.find(item=>messageIds.has(item.message?.id));
         draft=found?.id;
       }
     }
     if(draft){
       await check("gmail.draftDelete",{action:"gmail",path:"drafts/"+draft,method:"DELETE"},r=>status(r)===204);
       await check("gmail.draftAbsent",{action:"gmail",path:"drafts/"+draft},r=>status(r)===404);
     }
   }
 }else if(phase==="credentials"){
   const secret=(name,op,args,assertion)=>get(name,"secret",op,{id,...args},assertion);
   try{
     await secret("secret.generate","generate",{origin:"https://misslea931.github.io"},r=>value(r)?.status==="stored");
     await secret("secret.describe","describe",{},r=>value(r)?.origin==="https://misslea931.github.io");
     await secret("secret.rotate","rotate",{},r=>value(r)?.status==="stored");
     await get("secret.candidate","secret","generate",{id:id+"-candidate",origin:"https://misslea931.github.io"},r=>value(r)?.status==="stored");
     await secret("secret.promote","promote",{candidate:id+"-candidate"},r=>value(r)?.swapped===true);
     await get("config.set","config","set",{id,value:{marker}},ok);
     await get("config.get","config","get",{id},r=>value(r)?.marker===marker);
   }finally{
     await get("config.delete","config","delete",{id},ok);
     await secret("secret.forget","forget",{},ok);
     await get("secret.candidateCleanup","secret","forget",{id:id+"-candidate"},ok);
     await check("credentials.cleanup",{action:"inventory"},r=>Array.isArray(value(r)?.handles)&&Array.isArray(value(r)?.config)&&!value(r).handles.includes(id)&&!value(r).handles.includes(id+"-candidate")&&!value(r).config.includes(id));
   }
 }else if(phase==="management"){
   const worker=(name,op,args,assertion)=>get(name,"worker",op,{name:id,...args},assertion);
   const secret=(name,op,args,assertion)=>get(name,"secret",op,{id,...args},assertion);
   const backup=(name,op,args,assertion)=>get(name,"backup",op,{id,...args},assertion);
   const source="export default {fetch(){return new Response('"+id+"')}}";
   let archive;
   try{
     await worker("worker.deploy","deploy",{source},r=>value(r)?.status==="published");
     await worker("worker.fixtureSource","source",{},r=>value(r)===source);
     const active=await worker("worker.fixtureActive","active",{},r=>Array.isArray(value(r))&&value(r).length===1);
     const original=value(active)?.[0]?.id;
     if(original){
       await worker("worker.update","deploy",{source:source.replace(id,id+"-2")},r=>value(r)?.status==="published");
       await worker("worker.fixtureVersions","versions",{},r=>Array.isArray(value(r))&&value(r).some(v=>v.id===original));
       await worker("worker.restore","restore",{version:original},ok);
       await worker("worker.restoredActive","active",{},r=>value(r)?.[0]?.id===original&&value(r)?.[0]?.percentage===100);
       await worker("worker.visibility","visibility",{public:false},r=>value(r)?.public===false);
     }
     await secret("backup.fixtureSecret","generate",{origin:"https://misslea931.github.io"},r=>value(r)?.status==="stored");
     await backup("backup.create","create",{keys:["key:"+id]},r=>value(r)?.saved===1);
     await backup("backup.list","list",{},r=>Array.isArray(value(r))&&value(r).includes(id));
     await backup("backup.inspect","inspect",{},r=>value(r)?.keys?.includes("key:"+id));
     const exported=await backup("backup.export","export",{},r=>typeof value(r)?.archive==="string"&&typeof value(r)?.fileId==="string");
     archive=value(exported);
     if(archive?.archive&&archive.fileId){
       await backup("backup.deleteStaged","delete",{},ok);
       await secret("backup.forgetFixture","forget",{},ok);
       await backup("backup.import","import",{archive:archive.archive,fileId:archive.fileId},r=>value(r)?.imported===1);
       await backup("backup.restore","restore",{keys:["key:"+id]},r=>value(r)?.keys?.includes("key:"+id));
       await secret("backup.restoredSecret","describe",{},r=>value(r)?.origin==="https://misslea931.github.io");
     }
   }finally{
     await worker("worker.remove","remove",{},r=>value(r)?.status==="removed");
     await get("worker.absent","worker","list",{},r=>Array.isArray(value(r))&&!value(r).includes(id));
     if(archive?.archive&&archive.fileId)await get("backup.remoteCleanup","storage","delete",{service:"b2",name:archive.archive,fileId:archive.fileId},r=>value(r)?.fileId===archive.fileId);
     await backup("backup.delete","delete",{},ok);
     await secret("backup.cleanupSecret","forget",{},ok);
     await backup("backup.absent","list",{},r=>Array.isArray(value(r))&&!value(r).includes(id));
   }
   // A temporary ref to an existing commit tests the repository grant without
   // adding a public commit or changing main.
   const repo="/repos/misslea931/missLea",ref="heads/codex/"+id;
   const github=(name,path,method,args,assertion)=>check(name,{action:"github",api:true,path:repo+path,method,...args},assertion);
   const main=await github("github.mainRef","/git/ref/heads/main","GET",{},r=>status(r)===200&&typeof value(r)?.data?.object?.sha==="string");
   const sha=value(main)?.data?.object?.sha;
   if(/^[a-f0-9]{40}$/.test(sha??"")){
     try{
       await github("github.createRef","/git/refs","POST",{body:{sha,ref:"refs/"+ref}},r=>status(r)===201);
       await github("github.readRef","/git/ref/"+ref,"GET",{},r=>status(r)===200&&value(r)?.data?.object?.sha===sha);
     }finally{
       await github("github.deleteRef","/git/refs/"+ref,"DELETE",{},r=>[204,404,422].includes(status(r)));
       await github("github.refAbsent","/git/ref/"+ref,"GET",{},r=>status(r)===404);
     }
   }
 }else if(phase==="browser"){
   const browser=(name,op,args,assertion)=>get(name,"browser",op,{id,...args},assertion);
   await get("browser.list","browser","list",{},ok);
   try{
     const opened=await browser("browser.open","open",{keepAlive:60000},r=>value(r)?.status==="open");
     if(value(opened)?.status==="open"){
       await browser("browser.go","go",{url:"https://misslea931.github.io/missLea/"},r=>!!value(r)?.view?.text);
       await browser("browser.read","read",{},ok);
       await browser("browser.tabs","tabs",{},r=>Array.isArray(value(r))&&value(r).length>=1);
       await browser("browser.newTab","newTab",{url:"https://misslea931.github.io/missLea/"},r=>!!value(r)?.view?.text);
       await browser("browser.twoTabs","tabs",{},r=>Array.isArray(value(r))&&value(r).length>=2);
       await browser("browser.click","click",{selector:"#search"},r=>value(r)?.clicked===true);
       await browser("browser.press","press",{key:"Escape"},r=>value(r)?.pressed===true);
       await browser("browser.fill","fill",{selector:"#search",text:"Cloudflare"},r=>value(r)?.filled===true);
       await browser("browser.status","status",{},ok);
       await browser("browser.save","save",{},ok);
       await browser("browser.restore","restore",{},ok);
     }
   }finally{
     await browser("browser.close","close",{},ok);
     await browser("browser.forgetProfile","forgetProfile",{},ok);
     await browser("browser.absent","status",{},r=>value(r)?.status==="missing");
   }
 }
 return checks;
}
