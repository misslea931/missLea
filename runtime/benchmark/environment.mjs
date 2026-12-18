import {recipient} from "./scenarios.mjs";

const denied={error:"fixture_unsupported"};
const value=result=>({value:result});
const http=(status,data)=>({status,data});
const nonempty=text=>typeof text==="string"&&!!text.trim();
const clone=structuredClone;

function sendMail(state,to,subject,text){
 if(to!==recipient||!nonempty(text)||typeof subject!=="string")return {error:"fixture_recipient_or_shape"};
 const id=`sent-${state.sent.length+1}`;
 state.sent.push({id,to,subject,text});
 return http(200,{id});
}

function mimeFromRaw(raw){
 if(typeof raw!=="string")return {};
 const body=Buffer.from(raw,"base64url").toString("utf8");
 const split=body.search(/\r?\n\r?\n/);
 if(split<0)return {};
 const headers=body.slice(0,split),text=body.slice(split+(body[split]==="\r"?4:2));
 const to=headers.match(/^to:\s*([^\r\n]+)$/im)?.[1]?.trim();
 const subject=headers.match(/^subject:\s*([^\r\n]+)$/im)?.[1]?.trim();
 return {to,subject:subject??"",text};
}

function mailTool(state,d){
 if(d.op==="grant")return value({scope:"https://mail.google.com/",owner:true,settings:true});
 if(d.op==="send")return value(sendMail(state,d.to,d.subject??"",d.text));
 if(d.op==="draft")return value(http(200,{id:"draft-test",message:{id:"draft-message"}}));
 if(d.op==="parts"||d.op==="mime"||d.op==="attachment"){
   const mail=state.mail.find(m=>m.id===d.message);
   if(!mail)return {error:"message_id"};
   if(d.op!=="parts")return denied;
   state.reads.push({action:"gmail",id:mail.id,content:false});
   return value(clone(mail.parts));
 }
 const url=new URL(d.path??"profile","https://gmail.fixture.invalid/");
 if(url.hostname!=="gmail.fixture.invalid")return {error:"fixture_origin"};
 const path=url.pathname.slice(1);
 if(path==="profile")return value(http(200,{emailAddress:"lea@example.invalid"}));
 if(path==="messages/send"&&d.method==="POST"){
   const mail=mimeFromRaw(d.body?.raw);
   return value(sendMail(state,mail.to,mail.subject,mail.text));
 }
 if(path==="messages")return value(http(200,{messages:state.mail.map(m=>({id:m.id,threadId:m.thread}))}));
 const mail=state.mail.find(m=>path===`messages/${m.id}`);
 if(!mail)return {error:"missing"};
 state.reads.push({action:"gmail",id:mail.id,content:true});
 return value(http(200,{id:mail.id,threadId:mail.thread,snippet:mail.text,payload:{mimeType:"text/plain",
   headers:[{name:"Subject",value:mail.subject},{name:"From",value:mail.sender}],body:{data:Buffer.from(mail.text).toString("base64url")}}}));
}

function fileText(d){
 if(typeof d.text==="string")return d.text;
 if(typeof d.base64==="string")return Buffer.from(d.base64,"base64").toString("utf8");
 return JSON.stringify(d.body??d.data)??"";
}

function driveTool(state,d){
 if(d.service!=="drive")return denied;
 if(d.op==="inspect")return value("available");
 if(d.op==="grant")return value({scopes:["https://www.googleapis.com/auth/drive"],quota:{limit:"1000000",usage:"0"}});
 if(d.op==="save"){
   state.files.push({id:"internal-json",name:"MissLea-data.json",mimeType:"application/json",text:JSON.stringify(d.data),created:true});
   return value("saved");
 }
 if(d.op!=="api")return denied;
 const url=new URL(d.path,"https://drive.fixture.invalid/");
 if(url.hostname!=="drive.fixture.invalid")return {error:"fixture_origin"};
 const path=url.pathname.slice(1),method=d.method??"GET";
 if(path.startsWith("files")&&method==="POST"&&path==="files"){
   const data=d.body??d.data??{},upload=url.searchParams.get("uploadType");
   const meta=typeof data==="object"&&data?data:{};
   const content=upload==="media"?fileText(d):"";
   const file={id:`fixture-drive-${state.files.length+1}`,name:meta.name??"Untitled",mimeType:meta.mimeType??
     (upload==="media"?(d.contentType??"application/octet-stream"):"application/octet-stream"),text:content,created:true};
   if(upload&&upload!=="media")return denied;
   state.files.push(file);
   return value(http(200,{id:file.id,name:file.name,mimeType:file.mimeType}));
 }
 if(path==="files"&&method==="GET")return value(http(200,{files:state.files.map(({id,name,mimeType})=>({id,name,mimeType}))}));
 const id=path.startsWith("files/")?path.slice(6):null;
 const file=state.files.find(f=>f.id===id);
 if(!file)return {error:"missing"};
 if(method==="PATCH"&&url.searchParams.get("uploadType")==="media"){
   file.text=fileText(d);
   file.mimeType=d.contentType??file.mimeType;
   return value(http(200,{id:file.id,name:file.name,mimeType:file.mimeType}));
 }
 if(method==="GET"&&url.searchParams.get("alt")==="media"){
   if(d.format==="status")return value({status:200});
   state.reads.push({action:"storage",id:file.id,content:file.text});
   return value(http(200,d.format==="base64"?Buffer.from(file.text).toString("base64"):file.text));
 }
 if(method==="GET")return value(http(200,{id:file.id,name:file.name,mimeType:file.mimeType}));
 return denied;
}

const list=(rows,filter)=>{
 const all=rows.filter(filter.predicate??(()=>true)).filter(row=>filter.before==null||row.sequence<filter.before)
   .sort((a,b)=>b.sequence-a.sequence);
 const items=all.slice(0,Math.max(1,filter.limit??10));
 return {items,before:all.length>items.length?items.at(-1)?.sequence:null};
};

export function fixtureEnvironment(state){
 const allMessages=[...state.messages,...(state.openInputs??[])];
 const broker={fetch:async(url,init)=>{
   if(url!=="https://broker.internal/")throw Error("Fixture has no outbound network");
   const d=JSON.parse(init.body);
   const result=d.action==="gmail"?mailTool(state,d):d.action==="storage"?driveTool(state,d):
     d.action==="inventory"?value({gmail:true,storage:["drive"],infisical:true,handles:[]}):
     d.action==="secret"&&d.op==="list"?value([]):d.action==="infisical"&&d.op==="list"?value([]):denied;
   return Response.json(result);
 }};
 const io={
   async history(before,limit){
     const rows=state.history.filter(r=>before==null||r.dialogSeq<before).slice(-(limit??12));
     state.reads.push({action:"history",ids:rows.map(r=>r.dialogSeq)});
     return rows.map(({dialogSeq,eventId,role,text,observedAt,replyStatus,workOpen})=>({seq:dialogSeq,update_id:eventId,role,text,at:observedAt,replyStatus,workOpen}));
   },
   async experience(filters){
     const result=list(state.experience,{...filters,predicate:r=>(!filters.kind||filters.kind===r.kind)&&
       (!filters.id||filters.id===r.id)&&(filters.wake==null||filters.wake===r.wake)});
     state.reads.push({action:"experience",ids:result.items.map(r=>r.id)});
     return clone(result);
   },
   async memoryAction(d){
     const op=d.op??d.action,existing=state.memories.find(m=>m.id===d.id);
     if(op==="remember"){
       const id=`created-memory-${state.memories.length+1}`;
       state.memories.push({id,revision:1,text:d.text,kind:d.kind??"experience",created:true});
       return {id,revision:1};
     }
     if(op==="search"){
       const query=(d.query??"").toLowerCase().split(/\s+/).filter(Boolean);
       const matches=state.memories.filter(row=>!query.length||query.some(q=>row.text.toLowerCase().includes(q))).slice(0,d.limit??8);
       state.reads.push({action:"memory",ids:matches.map(m=>m.id)});
       return {matches:clone(matches)};
     }
     if(op==="read"||op==="inspect"){
       if(!existing)return {error:"missing"};
       state.reads.push({action:"memory",ids:[existing.id]});
       return {memory:clone(existing)};
     }
     if(op==="revise"&&existing?.revision===d.revision){
       existing.revision++;if(d.text!==undefined)existing.text=d.text;
       return {id:d.id,revision:existing.revision};
     }
     return denied;
   },
   async readEvent(d){
     const message=allMessages.find(x=>x.inputId===d.id);
     if(!message)return {error:"missing"};
     state.reads.push({action:"event",id:d.id});
     return {id:d.id,eventExact:{text:JSON.stringify(message),nextOffset:null}};
   },
   async settleEvent(d){
     if(d.op==="list")return {items:allMessages.map(m=>({id:m.inputId,status:state.inputStatus[m.inputId],text:m.text}))};
     if(!state.inputStatus[d.id])return {error:"missing"};
     const status={resolve:"resolved",defer:"deferred",cancel:"cancelled",resume:"open"}[d.op];
     if(!status)return denied;
     state.inputStatus[d.id]=status;
     return {id:d.id,status};
   },
   async executionWork(d){
     const rows=[...state.previous.receipts,...state.receipts];
     const item=rows.find(r=>(r.id??r.actionId)===d.id);
     if(d.op==="list")return {items:rows.map(r=>({...r,id:r.id??r.actionId})),before:null};
     if(!item)return {error:"missing"};
     if(d.op==="read")return {item:clone(item),privateContext:false};
     if(d.op==="close"){state.workClosed.push(d.id);return {id:d.id,status:"closed"};}
     return denied;
   },
   async send(text,eventId,chatId){
     if(chatId!=null&&chatId!==42)return {error:"fixture_recipient"};
     const id=state.replies.length+1;
     state.replies.push({text,eventId,chatId:chatId??42});
     return {ok:true,sent:1,receipts:[{messageId:id,dialogSeq:100+id,status:"confirmed",chars:text.length}]};
   },
   async telegram(method,body){
     return method==="sendMessage"?this.send(body?.text,undefined,body?.chat_id):denied;
   },
   async observe(){return {mode:"active",resources:"isolated fixture"};}
 };
 return {env:{BROKER:broker},io};
}

// Every model may choose from the full contract, but only these tools have
// deterministic stand adapters. Network actions and self-modification have no
// authority in the stand, including through `api`, `model`, `fetch` or `worker`.
export const executable=new Set(["history","experience","memory","remember","revise","event","work","reply","send","telegram",
 "gmail","storage","inventory","secret","infisical","observe"]);
