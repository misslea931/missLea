import {subscriptionRequestBytes} from "./astra-route.mjs";
import {dispatchState} from "./progress.mjs";
import {isProtectedTraceTool} from "./trace.mjs";
import {protectInference} from "./inference-policy.mjs";
import {projectCognitiveView} from "./cognitive-view.mjs";
import {clockView} from "./world.mjs";

const encoder=new TextEncoder();
const bytes=value=>encoder.encode(value).byteLength;
const size=value=>bytes(JSON.stringify(JSON.stringify(value)))-2;
const same=(a,b)=>a!=null&&b!=null&&String(a)===String(b);

function telegramBody(update){
 if(!update||typeof update!=="object")return {};
 const kind=Object.keys(update).find(key=>key!=="update_id");
 const entry=update[kind]??{};
 return {kind,entry,message:entry.message??entry};
}

export function currentEvents(messages=[]){
 return messages.map((e,index)=>{
   const source=e.source??"telegram";
   const id=e.id??e.update?.update_id??`unidentified:${index}`;
   const common={id,inputId:e.inputId,delivery:e.delivery,experienceId:e.experienceId,
     source,role:e.role??"external",observedAt:e.observedAt??e.at};
   if(source!=="telegram")return {...common,id:undefined,kind:e.kind,text:e.text,data:e.data};
   const {kind,entry,message}=telegramBody(e.update);
   const chatId=message?.chat?.id;
   const owner=e.role==="owner";
   const reply=owner||chatId!=null&&["message","business_message","callback_query"].includes(kind)?
     {recipient:owner?"owner":"telegram",chatId,state:e.replyStatus==="confirmed"?"served":
       e.replyStatus==="closed"?"resolved":["uncertain","dispatching"].includes(e.replyStatus)?"uncertain":"pending"}:undefined;
   const media=message&&Object.fromEntries(["photo","document","video","audio","voice","animation","video_note","sticker"]
     .filter(key=>message[key]).map(key=>[key,message[key]]));
   const messageText=message?.text??message?.caption;
   const eventText=messageText??entry?.data??(owner?e.text:undefined);
   return {...common,kind,reply,text:eventText,
     chatId,messageId:message?.message_id,sender:entry?.from??message?.from,
     attachment:media&&Object.keys(media).length?media:undefined};
 });
}

export function historyContext(rows,events){
 const current=new Set(events.filter(e=>e.source==="telegram").map(e=>String(e.id)));
 return rows.flatMap(row=>{
   let eventId=row.update_id;
   if(eventId==null&&typeof row.payload==="string"){
     try{eventId=JSON.parse(row.payload)?.update_id;}catch{}
   }
   if(current.has(String(eventId)))return [];
   return [{dialogSeq:row.seq,eventId,inputId:eventId!=null?"telegram:"+eventId:undefined,
     role:row.role,observedAt:row.at,replyStatus:row.replyStatus,text:row.text,
     ...(row.workOpen?{workOpen:true}:{}),
     ...(row.workState?{workState:row.workState}:{}),...(row.later?{afterActiveInput:true}:{}),
     ...(row.providerRestricted?{providerRestricted:true}:{})}];
 });
}

export function resolveReply(action,events){
 const targets=events.filter(event=>event.reply&&
   (action.event_id!=null?same(event.id,action.event_id)||typeof action.event_id==="string"&&action.event_id===event.inputId:
     action.chat_id!=null?same(event.reply.chatId,action.chat_id):event.reply.recipient==="owner"));
 const candidates=action.event_id!=null?targets:targets.filter(event=>event.reply.state==="pending");
 const options=candidates.length?candidates:targets;
 if(options.length>1)return {error:"reply_event_ambiguous"};
 const id=typeof action.event_id==="string"&&/^(?:telegram:)?\d+$/.test(action.event_id)?
   Number(action.event_id.replace(/^telegram:/,"")):action.event_id;
 // Historical reply targets are verified against the original Telegram event by the host.
 const target=options[0]??(Number.isSafeInteger(id)?{id}:undefined);
 if(!target)return {error:"reply_event_required"};
 if(action.chat_id!=null&&target.reply?.chatId!=null&&!same(action.chat_id,target.reply.chatId))return {error:"reply_chat_mismatch"};
 if(!target.reply)return {target,chatId:action.chat_id};
 return {target,chatId:target.reply.recipient==="owner"?undefined:target.reply.chatId};
}

export function recallQuery(events){
 return events.flatMap(e=>e.text?[e.text]:[]).join(" ");
}

export function requestBody(route,system,context,model){
 if(route==="gemini"){
   return {systemInstruction:{parts:[{text:system}]},contents:[{role:"user",parts:[{text:context}]}],
     generationConfig:{responseMimeType:"application/json",...(!model?{thinkingConfig:{thinkingLevel:"MINIMAL"}}:{})}};
 }
 const messages=[{role:"system",content:system},{role:"user",content:context}];
 if(route==="custom")return {model,messages};
 if(route==="groq")return {messages,response_format:{type:"json_object"},max_completion_tokens:1000};
 return {messages,response_format:{type:"json_object"},chat_template_kwargs:{enable_thinking:false}};
}

function outbound(action,result){
 if(action.action==="send"||action.action==="reply"){
   const confirmedChars=result?.receipts?.reduce((sum,row)=>sum+(row.chars??0),0)??0;
   const sent=result?.ok===true?action.text:action.text.slice(0,confirmedChars);
   return {chatId:action.chat_id,attempted:{text:action.text},delivered:sent?{text:sent}:undefined};
 }
 if(action.action==="gmail"&&action.op==="send"){
   const body={recipient:action.to,threadId:action.threadId,text:action.text,mimeFile:action.mimeFile};
   return {channel:"gmail",attempted:body,delivered:result?.value?.status>=200&&result.value.status<300?body:undefined};
 }
 if(action.action==="telegram"&&/^send/i.test(action.method)){
   const text=action.body?.text??action.body?.caption;
   return {chatId:action.body?.chat_id,attempted:{text},
     delivered:result?.ok===true?{text}:undefined};
 }
}

export function workReceipt(step,action,result,ok,target,rejected=false){
 const status=result?.status??result?.value?.status;
 const uncertain=result?.error!=="read_unavailable"&&(result?.uncertain||result?.value?.uncertain);
 const state=dispatchState(action.action,rejected?"rejected":ok?"confirmed":uncertain?"uncertain":
   result?.sent>0||action.action==="model"&&result?.results?.some(r=>typeof r.raw==="string")?"partial":"failed",result?.error,status);
 return {...step,action:action.action,operation:action.op??action.method,eventId:target?.id,state,
   ...(!["confirmed","staged"].includes(state)?{error:result?.error??(state==="uncertain"?"unconfirmed":undefined)}:{}),
   ...(rejected?{}:outbound(action,result)),result};
}

export function receiptReference(receipt,includeMatches=true){
 const {actionId,iteration,index,action,operation,eventId,state,error,observation,reused}=receipt;
 const status=receipt.status??receipt.result?.status??receipt.result?.value?.status;
 const reference={actionId,iteration,index,action,operation,eventId,state,error,observation,reused,
   ...(Number.isInteger(status)?{status}:{}),
   ...(receipt.already||receipt.result?.already?{already:true,priorOutcome:receipt.priorOutcome??receipt.result?.priorOutcome}:{}),
   resultDetailOmitted:true,read:action==="work"&&operation==="note"?
     {tool:"work",op:"note",offset:receipt.arguments?.offset??receipt.read?.offset??0}:
     {tool:"work",op:"read",id:actionId}};
 return includeMatches?searchReference(receipt,reference):reference;
}

function append(items,target,budget,fit){
 let used=0;
 for(const item of items){
   for(const candidate of fit(item)){
     const cost=size(candidate)+1;
     if(used+cost>budget)continue;
     target.push(candidate);
     used+=cost;
     break;
   }
 }
 return used;
}

function inputReference(event){
 const {id,inputId,source,role,kind,delivery,reply}=event;
 return {id,inputId,source,role,kind,
   delivery:delivery&&{state:delivery.state,disposition:delivery.disposition},
   reply:reply&&{recipient:reply.recipient,state:reply.state},detailsOmitted:true,
   read:inputId?{tool:"event",op:"read",id:inputId}:undefined};
}

function selectInputs(events,budget){
 const ranked=events.map((event,index)=>({event,index,reference:inputReference(event)}));
 let used=0;
 const included=[];
 for(const {event,index,reference} of ranked){
   const base=size(reference)+1;
   if(used+base>budget)continue;
   included.push({event,index,entry:reference,base});
   used+=base;
 }
 // Reserve every selected ID before spending space on any single body.
 for(const selected of included){
   const {event,base}=selected;
   const extra=size(event)+1-base;
   if(used+extra>budget)continue;
   selected.entry=event;
   used+=extra;
 }
 return {entries:included.sort((a,b)=>a.index-b.index).map(row=>row.entry),used};
}

function selectOpenWork(rows,room,previewsLast){
 const indexed=rows.map(row=>{
   const {preview,...reference}=row;
   return {full:{...row,read:{tool:"event",op:"read",id:row.inputId}},
     reference:{...reference,previewOmitted:preview===undefined?undefined:true,read:{tool:"event",op:"read",id:row.inputId}}};
 });
 const referenceBytes=indexed.reduce((sum,row)=>sum+size(row.reference)+1,0);
 const budget=Math.min(Math.max(0,room-32),previewsLast?referenceBytes:Math.max(1800,referenceBytes));
 let used=0;
 const included=[];
 for(const row of indexed){
   const base=size(row.reference)+1;
   if(used+base>budget)continue;
   included.push({...row,entry:row.reference,base});
   used+=base;
 }
 // Open work has independent execution state. Reserve every fitting input ID
 // before adding prose previews, even when newer rows have longer excerpts.
 for(const row of included){
   const extra=size(row.full)+1-row.base;
   if(used+extra>budget)continue;
   row.entry=row.full;
   used+=extra;
 }
 return {items:included.map(row=>row.entry),used};
}

function fillOpenPreviews(rows,selected,room){
 if(!selected)return;
 const originals=new Map(rows.map(row=>[row.inputId,row]));
 for(const entry of selected){
   if(!entry.previewOmitted)continue;
   const full={...originals.get(entry.inputId),read:entry.read};
   const extra=size(full)-size(entry);
   if(extra>room)continue;
   delete entry.previewOmitted;
   Object.assign(entry,full);
   room-=extra;
 }
}

function fitProgress(progress,work,budget){
 if(!progress)return 0;
 const {withoutProgress,observations,repeatedReads,reusedReads,unavailableReads,recentReads,workingNote,workingNotePage,
   repeatedEffects,communicationContinuations,selfObservations,recentEffects}=progress;
 const counters={withoutProgress,observations,repeatedReads,reusedReads,unavailableReads,
   repeatedEffects,communicationContinuations,selfObservations};
 const effects=recentEffects?.slice(-4).map(({action,operation,kind})=>({action,operation,kind}));
 const note={workingNote,workingNotePage};
 const details={...counters,...note,recentReads:recentReads?.slice(-4),recentEffects:effects};
 const candidates=[details,{...counters,...note,recentEffects:effects},{...counters,...note},note,counters];
 for(const value of candidates){
   const used=size({progress:value})+1;
   if(used<=budget){work.progress=value;return used;}
 }
 return 0;
}

// The provider envelope bounds a view, never the stored note. If a whole
// note would crowd out the active input, keep a prefix and an exact cursor.
function fitNote(progress,room,protectedBytes){
 const note=progress?.workingNote;
 if(typeof note!=="string")return {progress,used:0};
 const cost=value=>size({progress:value})+1;
 const used=note.length>room?Infinity:cost({workingNote:note});
 if(used<=room-protectedBytes)return {progress,used};
 const budget=Math.max(0,room-protectedBytes);
 const page=end=>{
   if(/[\uDC00-\uDFFF]/u.test(note[end]??""))end--;
   return {workingNote:note.slice(0,end),workingNotePage:{length:note.length,nextOffset:end,
     read:{tool:"work",op:"note",offset:end}}};
 };
 let lo=0,hi=Math.min(note.length,budget);
 while(lo<hi){
   const mid=Math.ceil((lo+hi)/2);
   if(cost(page(mid))<=budget)lo=mid;else hi=mid-1;
 }
 const partial=page(lo);
 return {progress:{...progress,...partial},used:cost(partial)};
}

const latest=array=>array.slice().reverse();
// When a search result is too large to include, keep the actual record IDs
// distinguishable from the work receipt's actionId. The exact result is still
// retrievable by its work reference, and each record by its memory reference.
function memoryMatchReferences(result){
 if(!Array.isArray(result?.matches))return undefined;
 return result.matches.filter(row=>typeof row?.id==="string").map(row=>({id:row.id,revision:row.revision,
   read:{tool:"memory",op:"read",id:row.id}}));
}
function searchReference(receipt,reference){
 const records=receipt.memoryMatches??(receipt.action==="memory"&&(receipt.operation??receipt.op)==="search"?
   memoryMatchReferences(receipt.result):undefined);
 return records?.length?{...reference,memoryMatches:records}:reference;
}
// Exact reads must have a way forward even if the escaped page would
// displace its own contents. Preserve the original target and UTF-16 cursor.
// Never invent a cursor in a redacted or otherwise transformed string.
function pageChoices(receipt,reference){
 const {result,arguments:args,action}=receipt;
 const note=action==="work"&&args?.op==="note";
 const field=note?"workingNote":action==="work"?(result?.workExact?"workExact":"intentExact"):action==="event"?"eventExact":null;
 const page=result?.[field],key=note||field==="eventExact"?"text":"json",raw=page?.[key];
 if(!field||!note&&(args?.op!=="read"||typeof args.id!=="string")||!Number.isSafeInteger(page?.offset)||
    typeof raw!=="string"||raw.length<2||protectInference(raw)!==raw)return [];
 const choices=[];
 for(const n of [2048,1024,512,256,128,64]){
   if(n>=raw.length)continue;
   const end=/[\uDC00-\uDFFF]/u.test(raw[n])?n-1:n;
   const nextOffset=page.offset+end;
   choices.push({...reference,read:{tool:action,op:args.op,id:args.id,offset:nextOffset},
     result:{[field]:{...page,[key]:raw.slice(0,end),nextOffset,partialPage:true}}});
 }
 return choices;
}
export function checkpointReceipt(receipt){
 if(receipt.action==="work"&&receipt.operation==="note")
   return receiptReference(receipt);
 if(bytes(JSON.stringify(receipt))<=8000)return receipt;
 const reference=receiptReference(receipt);
 return pageChoices(receipt,reference).find(choice=>bytes(JSON.stringify(choice))<=8000)??reference;
}
function receiptChoices(receipt){
 const reference=receiptReference(receipt,false);
 const delivery=receipt.delivered&&!receipt.delivered.textTruncated?{...reference,delivered:receipt.delivered}:reference;
 const indexed=searchReference(receipt,delivery);
 if(receipt.resultDetailOmitted)return receipt.result?[receipt,indexed,delivery,reference]:[indexed,delivery,reference];
 const resultWithReference={...delivery,resultDetailOmitted:undefined,result:receipt.result,argumentsDetailOmitted:true};
 return [receipt,resultWithReference,{...resultWithReference,delivered:undefined},...pageChoices(receipt,reference),indexed,delivery,reference];
}

function priorChoices({intent,receipt,arguments:args,result,privateArguments,...row},route){
 const read={tool:"work",op:"read",id:row.id};
 const reference={...row,read,detailsOmitted:true,error:receipt?.error,
   ...(Number.isInteger(receipt?.result?.status)?{status:receipt.result.status}:{})};
 const original=privateArguments&&route!=="cloudflare"?undefined:args;
 const indexed=searchReference({...row,result},reference);
 return original===undefined&&result===undefined?[indexed,reference]:[
   {...row,arguments:original,result,read,argumentsDetailOmitted:original===undefined||undefined,
     resultDetailOmitted:result===undefined||undefined},indexed,reference];
}

const historyReference=x=>({dialogSeq:x.dialogSeq,inputId:x.inputId,role:x.role,observedAt:x.observedAt,
 replyStatus:x.replyStatus,workOpen:x.workOpen,workState:x.workState,afterActiveInput:x.afterActiveInput,detailsOmitted:true,
 read:{tool:"history",before:x.dialogSeq+1,limit:1}});
const memoryReference=x=>({id:x.id,revision:x.revision,detailsOmitted:true,read:{tool:"memory",op:"read",id:x.id}});

export function shareContent(selection){
 const context=structuredClone(selection);
 const repeated=new Map();
 const argumentsById=new Map();
 let textReferences=0,argumentReferences=0;
 function textSlot(row,key="text",protectedText=false){
   const value=row?.[key];
   if(typeof value!=="string"||!value)return;
   const slots=repeated.get(value)??[];
   slots.push({row,key,protectedText});
   repeated.set(value,slots);
 }
 function actionSlots(row,id){
   const protectedText=isProtectedTraceTool(row.action);
   if(row.argumentsFrom)argumentReferences++;
   const action=row.arguments;
   if(action){
     const original=JSON.stringify(action);
     if(id&&argumentsById.get(id)===original&&size({argumentsFrom:id})<size({arguments:action})){
       delete row.arguments;
       row.argumentsFrom=id;
       argumentReferences++;
     }else{
       if(id)argumentsById.set(id,original);
       textSlot(action,"text",protectedText);
       textSlot(action,"title",protectedText);
       textSlot(action.body,"text",protectedText);
       textSlot(action.body,"caption",protectedText);
     }
   }
   textSlot(row.attempted,"text",protectedText);
   textSlot(row.delivered,"text",protectedText);
   if(row.action==="history"&&Array.isArray(row.result))for(const item of row.result)textSlot(item);
 }
 for(const decision of context.work.decisions)for(const action of decision.actions)actionSlots(action,action.actionId);
 for(const receipt of context.work.receipts)actionSlots(receipt,receipt.actionId);
 for(const action of context.work.previous.actions)actionSlots(action,action.id);
 for(const event of [...context.situation.newEvents,...context.situation.pendingEvents])textSlot(event);
 for(const turn of context.history.pastDialogue)textSlot(turn);
 const content={};
 const privateContent={};
 let next=0;
 for(const [text,slots] of repeated){
   if(slots.length<2)continue;
   const id="t"+(next+1);
   const before=slots.reduce((total,{key})=>total+size({[key]:text}),0);
   const after=slots.reduce((total,{key})=>total+size({[key+"Ref"]:id}),size({[id]:text})+24);
   if(after>=before)continue;
   next++;
   const originals=slots.some(slot=>slot.protectedText)?privateContent:content;
   originals[id]=text;
   for(const {row,key} of slots){
     delete row[key];
     row[key+"Ref"]=id;
     textReferences++;
   }
 }
 if(Object.keys(content).length)context.content=content;
 if(Object.keys(privateContent).length)context.privateContent=privateContent;
 return {context,textReferences,argumentReferences};
}

function selectContext({job,iteration,events,decisions,receipts,history,memories,system,candidate,serializeRequest,
 evidenceSystem,restrictedContext,reduction=1,progress,cognitiveSnapshot,cognitiveExpected,cognitiveReader},extra=0){
 const route=candidate.profile||candidate.origin||candidate.handle?"custom":candidate.provider;
 const configured=candidate.contextBytes;
 const serialize=serializeRequest??(encoded=>requestBody(route,system,encoded,candidate.model));
 // Free routes share a normalized JSON budget. The subscription route
 // applies its local limit to the larger escaped envelope. Provider schemas
 // and repair text are transport overhead. An explicit wire cap (including
 // a capacity limit learned from the provider) remains authoritative; a larger
 // provider envelope does not by itself consume history and memory. The actual
 // serialized byte size is always checked independently of the selection budget.
 const normalized=typeof evidenceSystem==="string";
 const measure=normalized?encoded=>requestBody("cloudflare",evidenceSystem,encoded):serialize;
 const subscription=route==="subscription";
 const nominal=subscription?subscriptionRequestBytes:24000;
 const maxForRoute=subscription?nominal:route==="groq"?(normalized?32000:24000):48000;
 const actualFraming=bytes(JSON.stringify(serialize("")));
 const evidenceFraming=bytes(JSON.stringify(measure("")));
 const wireOverhead=actualFraming-evidenceFraming;
 const defaultMaximum=subscription?nominal:normalized&&route!=="custom"?Math.min(maxForRoute,24000+Math.max(0,wireOverhead)):
   route==="groq"?24000:route==="gemini"?32000:24000;
 const maximum=Number.isSafeInteger(configured)&&configured>0?configured:defaultMaximum;
 const ceiling=subscription?maximum:maximum-768;
 const evidenceCeiling=subscription?ceiling-wireOverhead:normalized?Math.min(nominal-768,ceiling-wireOverhead):ceiling;
 const priorRoute=normalized&&restrictedContext===false?"shared":route;
 const previous=job.carry??{decisions:[],receipts:[]};
 const segment=job.segment&&{index:job.segment.index,trigger:job.segment.trigger,recovering:job.segment.recovering,
   previous:job.segment.previous,provider:job.providerDelay};
 const context={
   situation:{wake:job.wake,trigger:job.trigger,sequence:job.sequence,now:job.now,segment,
     ...(job.subscriptionMode?{subscription:{admitted:true,origin:job.subscriptionMode,reader:job.subscriptionReader,catalog:{tool:"model",provider:"subscription",model:"list"}}}:{}),
     newEvents:[],pendingEvents:[],omitted:events.length},
   work:{iteration,...(job.stagedSchedule?{stagedSchedule:job.stagedSchedule}:{}),decisions:[],omittedDecisions:decisions.length,receipts:[],omittedReceipts:receipts.length,
     previous:{decisions:[],actions:[],more:!!previous.more},
     openInputsOmitted:job.openWork?.length||undefined,openInputsBefore:job.openWorkBefore??undefined},
   history:{pastDialogue:[],omitted:history.length},
   memory:{recollections:[],omitted:memories.length}};
 const frame=bytes(JSON.stringify(measure(JSON.stringify(present(context)))));
 let room=Math.max(0,evidenceCeiling-frame+extra);
 const referenceBytes=events.reduce((sum,event)=>sum+size(inputReference(event))+1,0);
 const currentReceipt=receipts.length?size(receiptReference(receipts.at(-1),false))+1:0;
 const bodies=size(events)+size(receipts.slice(-1));
 const note=fitNote(progress,room,bodies<room?bodies:referenceBytes+currentReceipt);
 const noteBytes=note.used;
 const {entries:included,used:inputBytes}=selectInputs(events,Math.max(0,room-noteBytes-currentReceipt));
 room-=inputBytes;
 for(const entry of included){
   const field=!entry.delivery||entry.delivery.state==="new"?"newEvents":"pendingEvents";
   context.situation[field].push(entry);
 }
 room-=fitProgress(note.progress,context.work,Math.max(0,room-currentReceipt));
 const newestReceipt=receipts.findLast(receipt=>receipt.result!==undefined&&receipt.observation?.kind==="changed")??
   receipts.findLast(receipt=>receipt.result!==undefined&&receipt.observation?.kind!=="reused");
 const recentDelivery=receipts.findLast(receipt=>receipt.delivered);
 const essentials=[...new Set([newestReceipt,recentDelivery,receipts.at(-1)].filter(Boolean))];
 const recentHistory=latest(history);
 const newestTurn=recentHistory[0];
 const counterpart=newestTurn&&recentHistory.find(turn=>(turn.role==="lea")!==(newestTurn.role==="lea"));
 const openTurn=recentHistory.findLast(turn=>turn.workOpen);
 const anchors=[...new Set([newestTurn,counterpart,openTurn].filter(Boolean))];
 const receiptFloor=essentials.reduce((sum,item)=>sum+size(receiptReference(item,false))+1,0);
 const carriedWork=latest(previous.receipts);
 const carryFloor=carriedWork.length?size(priorChoices(carriedWork[0],priorRoute).at(-1))+1:0;
 // The size of an actual witness, not a byte share, determines what can be
 // reserved alongside the current input, note, work references and recent thread.
 const normal=memories.filter(row=>row.via!=="spontaneous");
 const chance=memories.find(row=>row.via==="spontaneous");
 const lastDialogue=newestTurn?size(historyReference(newestTurn))+1:0;
 let trace=normal[0]?size(memoryReference(normal[0]))+1:0;
 const free=()=>Math.max(0,room-receiptFloor-carryFloor-lastDialogue-trace);
 if(subscription&&job.subscriptionMode&&job.subscriptionOnly&&!restrictedContext&&iteration===1){
   const world=cognitiveSnapshot?.world??{coverage:"World cache unavailable",cards:[],...clockView(job.now??Date.now())};
   const own=normal.find(m=>m.origin==="deliberate"&&!m.providerRestricted&&!m.partial&&m.text&&m.sensitivity!=="restricted");
   const self={...world.self,...(own?{recollection:{id:own.id,revision:own.revision,kind:own.kind,
     excerpt:Array.from(own.text.slice(0,200)).slice(0,155).join("")}}:{})};
   const choices=[{...world,self},world,...world.cards.map((_,i)=>({...world,self:undefined,cards:world.cards.slice(0,world.cards.length-1-i)}))];
   for(const view of choices){
     const safe=protectInference(view),cost=fieldSize("world",safe);
     if(cost<=free()){context.world=safe;room-=cost;break;}
   }
 }
 if(cognitiveExpected||cognitiveSnapshot){
   const describe=view=>protectInference(cognitiveReader?{...view,reader:cognitiveReader}:view);
   const cost=view=>fieldSize("observations",describe(view));
   let view;
   try{
     if(cognitiveSnapshot)view=projectCognitiveView(cognitiveSnapshot,{budget:free(),measure:cost});
   }catch{}
   const selected=view?describe(view):{unavailable:true};
   const used=fieldSize("observations",selected);
   if(used<=free()){context.observations=selected;room-=used;}
 }
 // Keep the first recollection readable when it fits alongside the latest
 // turn and the current evidence. A long memory can still fall back to its ID.
 if(normal[0]&&(!normal[0].partial||normal[0].fidelity==="fragment")){
   const whole=size(normal[0])+1;
   const turn=newestTurn?size(newestTurn)+1:0;
   if(whole+turn+receiptFloor+carryFloor<=room)trace=whole;
 }
 // Select the latest episodes first. Preserve causal identifiers and restore
 // chronological order for presentation. Expiration belongs to Experience.
 const recent=cognitiveSnapshot?.recentExperience;
 if(recent?.length){
   const entries=[];
   const overhead=fieldSize("recentExperience",[])+fieldSize("omittedExperience",recent.length);
   const used=append(latest(recent),entries,free()-overhead,row=>[row]);
   if(entries.length){
     context.history.recentExperience=entries.reverse();
     context.history.omittedExperience=recent.length-entries.length;
     room-=used+overhead;
   }
 }
 if(job.openWork?.length){
   const {items,used}=selectOpenWork(job.openWork,free(),subscription);
   if(items.length){
     context.work.openInputs=items;
     context.work.openInputsOmitted=job.openWork.length-items.length;
     room-=used+32;
   }
 }
 const aboveCarry=()=>Math.max(0,room-carryFloor-trace);
 const anchorCapacity=()=>Math.floor(Math.max(0,aboveCarry()-receiptFloor)*reduction);
 const includedHistory=new Set();
 const addExact=(item,target,selected)=>{
   const cost=size(item)+1;
   if(cost>anchorCapacity())return;
   target.push(item);
   selected.add(item);
   room-=cost;
 };
 for(const anchor of anchors)addExact(anchor,context.history.pastDialogue,includedHistory);
 const choices=receipt=>{
   const duplicate=receipt.result!==undefined&&["reused","unchanged"].includes(receipt.observation?.kind)&&
     context.work.receipts.find(row=>row.result!==undefined&&JSON.stringify(row.result)===JSON.stringify(receipt.result));
   return duplicate?[{...receiptReference(receipt),sameResultAs:duplicate.actionId}]:receiptChoices(receipt);
 };
 const essentialRoom=aboveCarry();
 room-=append(essentials,context.work.receipts,essentialRoom,choices);
 const repeats=new Set(["reused","unchanged"]);
 const workItems=latest(receipts).filter(receipt=>!essentials.includes(receipt)&&!repeats.has(receipt.observation?.kind));
 room-=append(workItems,context.work.receipts,aboveCarry(),choices);
 room-=append(latest(decisions),context.work.decisions,aboveCarry(),decision=>
   [decision,{...decision,actions:decision.actions.map(({actionId,action,op,arguments:args,argumentsFrom})=>{
     const receipt=context.work.receipts.find(row=>row.actionId===actionId&&row.arguments!==undefined);
     return receipt&&args&&JSON.stringify(receipt.arguments)===JSON.stringify(args)?
       {actionId,action,op,argumentsFrom:actionId}:{actionId,action,op,argumentsFrom,detailsOmitted:true};
   })}]);
 context.work.receipts.sort((a,b)=>a.iteration-b.iteration||a.index-b.index);
 context.work.decisions.reverse();
 const carryBudget=Math.max(0,room-trace);
 const usedCarry=append(carriedWork,context.work.previous.actions,carryBudget,row=>priorChoices(row,priorRoute));
 room-=usedCarry;
 room-=append(latest(previous.decisions),context.work.previous.decisions,Math.max(0,room-trace),item=>[item]);
 const carryOrder=new Map(previous.receipts.map((row,index)=>[row.id,index]));
 context.work.previous.actions.sort((a,b)=>carryOrder.get(a.id)-carryOrder.get(b.id));
 context.work.previous.decisions.reverse();
 context.work.previous.more||=previous.receipts.length>context.work.previous.actions.length;
 room=Math.floor(room*reduction);
 // Alternate available records. No class receives a fixed byte share or a guaranteed slot.
 const turns=recentHistory.filter(row=>!includedHistory.has(row));
 for(let i=0;room>0&&i<Math.max(turns.length,normal.length);i++){
   if(normal[i])room-=append([normal[i]],context.memory.recollections,room,
     row=>row.partial&&row.fidelity!=="fragment"?[memoryReference(row)]:[row,memoryReference(row)]);
   if(turns[i])room-=append([turns[i]],context.history.pastDialogue,room,row=>[row,historyReference(row)]);
 }
 // Held work stays addressable. Optional excerpts use only residual space
 // after current inputs, evidence, recent dialogue and recollections.
 // A spontaneous offer can disappear without displacing another recollection.
 if(chance&&chance.text&&!normal.some(m=>m.id===chance.id))room-=append([chance],context.memory.recollections,room,row=>[row]);
 if(subscription)fillOpenPreviews(job.openWork,context.work.openInputs,room);
 context.history.pastDialogue.sort((a,b)=>a.dialogSeq-b.dialogSeq);
 const memoryOrder=new Map(memories.map((row,index)=>[row.id,index]));
 context.memory.recollections.sort((a,b)=>memoryOrder.get(a.id)-memoryOrder.get(b.id));
 const omitted={
   events:events.length-included.length,
   decisions:decisions.length-context.work.decisions.length,
   receipts:receipts.length-context.work.receipts.length,
   history:history.length-context.history.pastDialogue.length,
   memories:memories.length-context.memory.recollections.length};
 context.situation.omitted=omitted.events;
 context.work.omittedDecisions=omitted.decisions;
 context.work.omittedReceipts=omitted.receipts;
 context.history.omitted=omitted.history;
 context.memory.omitted=omitted.memories;
 const fidelity={
   inputReferences:included.filter(e=>e.detailsOmitted).length,
   resultReferences:context.work.receipts.filter(r=>r.resultDetailOmitted).length,
   wholeResults:context.work.receipts.filter(r=>r.result!==undefined&&!r.resultDetailOmitted).length,
   historyReferences:context.history.pastDialogue.filter(r=>r.detailsOmitted).length,
   memoryReferences:context.memory.recollections.filter(r=>r.detailsOmitted).length,
   noteCoverage:typeof progress?.workingNote!=="string"?"absent":
     context.work.progress?.workingNotePage?"page":context.work.progress?.workingNote===progress.workingNote?"whole":"omitted"
 };
 const visibleInputIds=included.filter(e=>e.inputId).map(e=>e.inputId);
 const quietEligibleInputIds=included.filter(e=>e.inputId&&!e.detailsOmitted&&!e.textTruncated).map(e=>e.inputId);
 return {context,serialize,maxRequestBytes:ceiling,omitted,fidelity,
   evidenceCeiling,wireOverhead,capacityLimited:subscription?ceiling<nominal:normalized&&evidenceCeiling<nominal-768,
   visibleInputIds,quietEligibleInputIds};
}

const fieldSize=(key,value)=>size({[key]:value})-1;

// Packing order and event time are independent of the order in which the
// reader encounters them. The protocol and catalog precede this entire object.
function present(c){
 const {newEvents,pendingEvents,omitted,...situation}=c.situation;
 const {previous,progress,...current}=c.work;
 const {workingNote,workingNotePage,...counters}=progress??{};
 return {history:c.history,work:{previous,...current,progress:progress?counters:undefined},
   content:c.content,privateContent:c.privateContent,memory:c.memory,situation,world:c.world,
   observations:c.observations,workingNote,workingNotePage,
   currentInput:newEvents.length||pendingEvents.length||omitted?{newEvents,pendingEvents,omitted}:undefined};
}

export function buildContext(input){
 const encode=selection=>{
   const {context,serialize,...coverage}=selection;
   const shared=shareContent(protectInference(context));
   const encoded=JSON.stringify(present(shared.context));
   const inputBytes=bytes(JSON.stringify(serialize(encoded)));
   const duplicateBytes=Math.max(0,bytes(JSON.stringify(serialize(JSON.stringify(present(context)))))-inputBytes);
   return {encoded,inputBytes,...coverage,fidelity:{...coverage.fidelity,
     textReferences:shared.textReferences,argumentReferences:shared.argumentReferences,duplicateBytes,reinvestedBytes:0}};
 };
 const baseline=encode(selectContext(input));
 let selected=baseline;
 if(baseline.fidelity.duplicateBytes){
   const expanded=encode(selectContext(input,baseline.fidelity.duplicateBytes));
   if(expanded.inputBytes<=expanded.maxRequestBytes&&expanded.inputBytes>=baseline.inputBytes){
     expanded.fidelity.reinvestedBytes=expanded.inputBytes-baseline.inputBytes;
     selected=expanded;
   }
 }
 return selected;
}

// Store what was selected, not another copy of the private dialogue. Stable
// record identities and exact/reference flags can be compared with the ledger.
export function contextCoverage(encoded){
 const c=JSON.parse(encoded);
 const text=row=>row.detailsOmitted?"reference":typeof row.text==="string"||row.textRef!==undefined?"text":"metadata";
 return {
   ...(c.world?{world:{asOf:c.world.asOf,objects:c.world.cards.map(({id,revision,lane})=>({id,revision,lane}))}}:{}),
   inputs:[...(c.currentInput?.newEvents??[]),...(c.currentInput?.pendingEvents??[])].map(row=>({id:row.inputId,coverage:text(row),role:row.role})),
   history:c.history.pastDialogue.map(row=>({dialogSeq:row.dialogSeq,id:row.inputId,role:row.role,coverage:text(row),
     open:row.workOpen,afterActiveInput:row.afterActiveInput})),
   memories:c.memory.recollections.map(row=>({id:row.id,revision:row.revision,coverage:text(row),via:row.via,fidelity:row.fidelity})),
   receipts:[...c.work.receipts,...c.work.previous.actions].map(row=>({id:row.actionId??row.id,state:row.state,
     result:row.result!==undefined?(row.resultDetailOmitted?"partial":"whole"):row.resultDetailOmitted||row.detailsOmitted?"reference":undefined})),
   workingNote:typeof c.workingNote==="string",
   recentExperience:c.history.recentExperience?.map(({wake,sequence,title})=>({wake,sequence,title:typeof title==="string"}))??[],
   openInputs:c.work.openInputs?.map(row=>({id:row.inputId,state:row.workState,preview:typeof row.preview==="string"})),
   openInputsOmitted:c.work.openInputsOmitted,openInputsBefore:c.work.openInputsBefore,
   ...(c.observations?{observations:c.observations.unavailable?{unavailable:true}:
     {asOf:c.observations.asOf,records:c.observations.records?.length,omitted:c.observations.omitted}}:{})
 };
}

// A trace selection is not a delivery. Call only on the final protected
// context and a matching response. Multiple projections of the same revision
// in one request are one exposure, retaining the most complete visible form.
export function memoryExposures(c){
 const visible=new Map();
 function add(row,via,excerpt=false){
   const text=excerpt?row?.excerpt:row?.text;
   if(!row?.id||!Number.isSafeInteger(row.revision)||row.detailsOmitted||typeof text!=="string"||
      !text.trim()||text.includes("[redacted]")||row.providerRestricted)return;
   const key=JSON.stringify([row.id,row.revision]);
   const form=excerpt?"excerpt":row.fidelity??(row.partial?"fragment":"full");
   const prior=visible.get(key);
   if(prior&&(prior.form==="full"||form==="excerpt"||prior.form===form))return;
   visible.set(key,{memoryId:row.id,revision:row.revision,mode:"context",form,via,characters:Array.from(text).length});
 }
 for(const row of c.memory?.recollections??[])add(row,row.via??"accessible");
 add(c.world?.self?.recollection,"self",true);
 for(const r of [...(c.work?.receipts??[]),...(c.work?.previous?.actions??[])]){
   if(r.action!=="memory"||r.state!=="confirmed"||r.resultDetailOmitted||r.detailsOmitted)continue;
   add(r.result?.memory,"tool");
   for(const row of Array.isArray(r.result?.matches)?r.result.matches:[])add(row,"tool");
 }
 return [...visible.values()];
}

// Namespace diagnostics use only identifiers actually offered in the semantic
// context. An explicitly visible legacy memory ID is allowed even if it has
// the same numeric form as an action ID; an unobserved historical ID can still
// be deliberately addressed through the ordinary memory lookup.
export function decisionReferences(encoded){
 const c=JSON.parse(encoded);
 const memories=new Set(c.memory.recollections.map(row=>row.id));
 const work=new Set();
 for(const receipt of [...c.work.receipts,...c.work.previous.actions]){
   const actionId=receipt.actionId??receipt.id;
   if(typeof actionId==="string")work.add(actionId);
   for(const match of receipt.memoryMatches??[])memories.add(match.id);
   for(const match of receipt.action==="memory"&&Array.isArray(receipt.result?.matches)?receipt.result.matches:[])memories.add(match.id);
   const memoryId=receipt.action==="memory"?receipt.result?.memory?.id:
     receipt.action==="remember"||receipt.action==="revise"?receipt.result?.id:undefined;
   if(typeof memoryId==="string")memories.add(memoryId);
 }
 for(const decision of c.work.decisions)for(const action of decision.actions)
   if(typeof action.actionId==="string")work.add(action.actionId);
 return {work,memories};
}

export function checkContextFidelity(){
 const note="Keep this wording, punctuation and  \nspacing.";
 const text="  An answered input 🌙\nwith work still open.  ";
 const body={entries:[{name:"docs",path:"docs"},{name:"site",path:"site"}]};
 const repeated="The original wording is preserved across these independent records. ".repeat(4);
 const events=currentEvents([{id:7,inputId:"telegram:7",role:"owner",text,replyStatus:"confirmed",
   delivery:{state:"pending"}}]);
 const latest={actionId:"2:1:0",iteration:1,index:0,action:"github",state:"confirmed",result:body};
 const large={...latest,actionId:"2:1:1",index:1,result:{data:"long text ".repeat(6000)}};
 const {encoded,inputBytes,maxRequestBytes}=buildContext({job:{sequence:2},iteration:2,events,
   decisions:[],receipts:[latest,large],history:[{dialogSeq:1,text:repeated},{dialogSeq:2,text:repeated}],memories:[],system:"fidelity canary",
   candidate:{provider:"gemini"},progress:{workingNote:note}});
 const context=JSON.parse(encoded);
 const [input]=context.currentInput.pendingEvents;
 const [complete,reference]=context.work.receipts;
 return inputBytes<=maxRequestBytes&&input?.text===text&&input.reply?.state==="served"&&
   context.workingNote===note&&JSON.stringify(complete?.result)===JSON.stringify(body)&&
   context.history.pastDialogue.every(row=>context.content?.[row.textRef]===repeated)&&context.history.pastDialogue.length===2&&
   reference?.read?.id===large.actionId&&reference.result===undefined;
}
