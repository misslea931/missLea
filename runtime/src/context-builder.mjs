const encoder=new TextEncoder();
const bytes=value=>encoder.encode(value).byteLength;
const size=value=>bytes(JSON.stringify(JSON.stringify(value)))-2;
const short=(text,limit)=>typeof text==="string"&&text.length>limit?
  {text:text.slice(0,limit).replace(/[\uD800-\uDBFF]$/u,""),textTruncated:true}:{text};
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
   if(source!=="telegram")return {...common,kind:e.kind,...short(e.text,2400),data:e.data};
   const {kind,entry,message}=telegramBody(e.update);
   const chatId=message?.chat?.id;
   const owner=e.role==="owner";
   const reply=owner||chatId!=null&&["message","business_message","callback_query"].includes(kind)?
     {recipient:owner?"owner":"telegram",chatId,state:"pending"}:undefined;
   const media=message&&Object.fromEntries(["photo","document","video","audio","voice","animation","video_note","sticker"]
     .filter(key=>message[key]).map(key=>[key,message[key]]));
   const messageText=message?.text??message?.caption;
   const eventText=owner&&messageText!=null?e.text??messageText:messageText??entry?.data??(!message?e.text:undefined);
   return {...common,kind,reply,...short(eventText,2400),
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
   return [{dialogSeq:row.seq,eventId,role:row.role,observedAt:row.at,replyStatus:row.replyStatus,...short(row.text,650)}];
 });
}

export function resolveReply(action,events){
 const targets=events.filter(event=>event.reply&&
   (action.event_id!=null?same(event.id,action.event_id)||typeof action.event_id==="string"&&action.event_id===event.inputId:
     action.chat_id!=null?same(event.reply.chatId,action.chat_id):event.reply.recipient==="owner"));
 const pending=targets.filter(event=>event.reply.state==="pending");
 if(pending.length>1)return {error:"reply_event_ambiguous"};
 const target=pending[0];
 if(!target)return {error:targets.length?"reply_already_handled":"reply_event_required"};
 if(action.chat_id!=null&&!same(action.chat_id,target.reply.chatId))return {error:"reply_chat_mismatch"};
 return {target,chatId:target.reply.recipient==="owner"?undefined:target.reply.chatId};
}

export function recallQuery(events){
 return events.flatMap(e=>e.text?[e.text]:[]).join(" ").slice(0,800);
}

export function requestBody(route,system,context,model){
 if(route==="gemini"){
   return {systemInstruction:{parts:[{text:system}]},contents:[{role:"user",parts:[{text:context}]}],
     generationConfig:{responseMimeType:"application/json",...(!model?{thinkingConfig:{thinkingLevel:"MINIMAL"}}:{})}};
 }
 const messages=[{role:"system",content:system},{role:"user",content:context}];
 if(route==="custom")return {model,messages};
 return {messages,response_format:{type:"json_object"},chat_template_kwargs:{enable_thinking:false}};
}

function outbound(action,result){
 if(action.action==="send"||action.action==="reply"){
   const confirmedChars=result?.receipts?.reduce((sum,row)=>sum+(row.chars??0),0)??0;
   const sent=result?.ok===true?action.text:action.text.slice(0,confirmedChars);
   return {chatId:action.chat_id,attempted:short(action.text,2500),delivered:sent?short(sent,2500):undefined};
 }
 if(action.action==="telegram"&&/^send/i.test(action.method)){
   const text=action.body?.text??action.body?.caption;
   return {chatId:action.body?.chat_id,attempted:short(text,2500),
     delivered:result?.ok===true?short(text,2500):undefined};
 }
}

function resultPreview(value){
 let remaining=2800,omitted=false;
 function accept(item,depth){
   if(remaining<=0||depth>8){omitted=true;return undefined;}
   if(typeof item==="string"){
     const excerpt=short(item,remaining);
     omitted||=!!excerpt.textTruncated;
     remaining-=excerpt.text.length+4;
     return excerpt.text;
   }
   if(typeof item==="bigint"){remaining-=24;return String(item);}
   if(item==null||typeof item!=="object"){remaining-=12;return item;}
   const projected=Array.isArray(item)?[]:Object.create(null);
   for(const key in item){
     if(!Object.hasOwn(item,key))continue;
     remaining-=key.length+4;
     if(remaining<=0){omitted=true;break;}
     projected[key]=accept(item[key],depth+1);
   }
   return projected;
 }
 return {result:accept(value,0),resultDetailOmitted:omitted||undefined};
}

export function workReceipt(step,action,result,ok,target,rejected=false){
 const state=rejected?"rejected":ok?"confirmed":result?.uncertain?"uncertain":result?.sent>0?"partial":"failed";
 return {...step,action:action.action,operation:action.op??action.method,eventId:target?.id,state,
   ...(state!=="confirmed"?{error:result?.error??(state==="uncertain"?"unconfirmed":undefined)}:{}),
   ...(rejected?{}:outbound(action,result)),...resultPreview(result)};
}

function compactReceipt(receipt){
 const {result,attempted,delivered,...ref}=receipt;
 const ids=result?.receipts?.slice(0,4).map(({messageId,dialogSeq,status})=>({messageId,dialogSeq,status}));
 const messageId=result?.result?.message_id;
 const summary=result&&{status:result.status??result?.value?.status,sent:result.sent,id:result.id,revision:result.revision,
   messageId,receipts:ids};
 return {...ref,attempted:attempted&&!delivered?short(attempted.text,280):undefined,
   delivered:delivered?short(delivered.text,500):undefined,result:summary,resultDetailOmitted:true};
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

function eventHeader({data,attachment,sender,text,...reference}){
 return {...reference,detailsOmitted:true};
}

function inputReference(event){
 const {id,inputId,source,role,kind,delivery,reply}=event;
 return {id,inputId,source,role,kind,
   delivery:delivery&&{state:delivery.state,disposition:delivery.disposition},
   reply:reply&&{recipient:reply.recipient,state:reply.state},detailsOmitted:true};
}

function selectInputs(events,segment,budget){
 const triggers=new Set((segment?.triggerEventIds??[]).map(String));
 const ranked=events.map((event,index)=>{
   const priority=triggers.has(String(event.inputId))||triggers.has(String(event.id))?3:
     event.delivery?.state==="new"?2:event.role==="owner"?1:0;
   return {event,index,priority,reference:inputReference(event)};
 }).sort((a,b)=>b.priority-a.priority||(a.priority>=2?b.index-a.index:a.index-b.index));
 let used=0;
 const included=[];
 for(const {event,index,reference} of ranked){
   const base=size(reference)+1;
   if(used+base>budget)continue;
   included.push({event,index,entry:reference,base});
   used+=base;
 }
 // Reserve every selected ID before spending space on any single body.
 // Spend the remaining space in priority order, beginning with the trigger.
 for(const selected of included){
   const {event,base}=selected;
   const clipped={...eventHeader(event),...short(event.text,700)};
   for(const candidate of maxItem(event,clipped,4200)){
     const extra=size(candidate)+1-base;
     if(used+extra>budget)continue;
     selected.entry=candidate;
     used+=extra;
     break;
   }
 }
 return {entries:included.sort((a,b)=>a.index-b.index).map(row=>row.entry),used};
}

function receiptReference(receipt){
 const {actionId,iteration,index,action,operation,eventId,state,error}=receipt;
 return {actionId,iteration,index,action,operation,eventId,state,error,resultDetailOmitted:true};
}

function fitProgress(progress,work,budget){
 if(!progress)return 0;
 const {withoutProgress,observations,repeatedReads,reusedReads,unavailableReads,recentReads,workingNote}=progress;
 const counters={withoutProgress,observations,repeatedReads,reusedReads,unavailableReads};
 const note=short(workingNote,720).text;
 const details={...counters,workingNote:note,recentReads:recentReads?.slice(-4)};
 const candidates=[details,{...counters,workingNote:note},
   {...counters,workingNote:short(note,280).text},
   {withoutProgress,workingNote:short(note,160).text},counters];
 for(const value of candidates){
   const used=size({progress:value})+1;
   if(used<=budget){work.progress=value;return used;}
 }
 return 0;
}

const latest=(array,limit=24)=>array.slice(-limit).reverse();
const maxItem=(candidate,fallback,limit)=>size(candidate)<=limit?[candidate,fallback]:[fallback];

export function buildContext({job,iteration,events,decisions,receipts,history,memories,system,candidate,serializeRequest,reduction=1,progress}){
 const route=candidate.profile||candidate.origin||candidate.handle?"custom":candidate.provider;
 // Input caps reserve completion space even for an unfamiliar custom model.
 // Measure the actual JSON body in UTF-8 bytes, including escaped context,
 // fixed instruction and provider framing. Also leave room for provider tokens.
 const configured=candidate.contextBytes;
 const maximum=Number.isSafeInteger(configured)?Math.max(8000,Math.min(48000,configured)):
   route==="gemini"?24000:18000;
 const ceiling=maximum-768;
 const serialize=serializeRequest??(encoded=>requestBody(route,system,encoded,candidate.model));
 const previous=job.carry??{decisions:[],receipts:[]};
 const segment=job.segment&&{index:job.segment.index,trigger:job.segment.trigger,recovering:job.segment.recovering};
 const context={
   situation:{wake:job.wake,trigger:job.trigger,sequence:job.sequence,now:job.now,segment,newEvents:[],pendingEvents:[],omitted:events.length},
   work:{iteration,decisions:[],omittedDecisions:decisions.length,receipts:[],omittedReceipts:receipts.length,
     previous:{decisions:[],actions:[],more:!!previous.more}},
   history:{pastDialogue:[],omitted:history.length},
   memory:{recollections:[],omitted:memories.length}};
 const frame=bytes(JSON.stringify(serialize(JSON.stringify(context))));
 let room=Math.max(0,ceiling-frame);
 const referenceBytes=events.reduce((sum,event)=>sum+size(inputReference(event))+1,0);
 const normalSituation=Math.floor(room*(events.length?(receipts.length?0.62:0.78):0));
 const situationBudget=Math.max(normalSituation,Math.min(referenceBytes,Math.max(0,room-384)));
 const {entries:included,used:inputBytes}=selectInputs(events,job.segment,situationBudget);
 room-=inputBytes;
 for(const entry of included){
   const field=!entry.delivery||entry.delivery.state==="new"?"newEvents":"pendingEvents";
   context.situation[field].push(entry);
 }
 const newestReceipt=receipts.at(-1);
 const recentDelivery=receipts.findLast(receipt=>receipt.delivered);
 const essentials=[...new Set([recentDelivery,newestReceipt].filter(Boolean))];
 room-=append(essentials,context.work.receipts,Math.floor(room*0.54),receipt=>
   [...maxItem(receipt,compactReceipt(receipt),4600),receiptReference(receipt)]);
 room-=fitProgress(progress,context.work,Math.min(1900,Math.floor(room*0.68)));
 const repeats=new Set(["reused","unchanged"]);
 const workItems=latest(receipts).filter(receipt=>!essentials.includes(receipt)&&!repeats.has(receipt.observation?.kind));
 room-=append(workItems,context.work.receipts,workItems.length?Math.floor(room*0.65):0,receipt=>
   [...maxItem(receipt,compactReceipt(receipt),4600),receiptReference(receipt)]);
 room-=append(latest(decisions,8),context.work.decisions,Math.min(room,1800),decision=>
   [decision,{...decision,actions:[],omittedActions:decision.actions.length+decision.omittedActions}]);
 context.work.receipts.sort((a,b)=>a.iteration-b.iteration||a.index-b.index);
 context.work.decisions.reverse();
 const carryBudget=Math.min(2600,Math.floor(room*0.5));
 const usedCarry=append(latest(previous.receipts,12),context.work.previous.actions,carryBudget,item=>
   [item,{...item,intent:undefined,receipt:undefined}]);
 room-=usedCarry;
 room-=append(latest(previous.decisions,4),context.work.previous.decisions,Math.min(room,500),item=>[item]);
 context.work.previous.actions.reverse();
 context.work.previous.decisions.reverse();
 context.work.previous.more||=previous.receipts.length>context.work.previous.actions.length;
 room=Math.floor(room*reduction);
 room-=append(latest(history),context.history.pastDialogue,Math.floor(room*(memories.length?0.45:0.85)),x=>[x]);
 append(memories,context.memory.recollections,room,x=>[x]);
 context.history.pastDialogue.reverse();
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
 const encoded=JSON.stringify(context);
 const visibleInputIds=included.filter(e=>e.inputId).map(e=>e.inputId);
 const quietEligibleInputIds=included.filter(e=>e.inputId&&!e.detailsOmitted&&!e.textTruncated).map(e=>e.inputId);
 return {encoded,inputBytes:bytes(JSON.stringify(serialize(encoded))),maxRequestBytes:ceiling,omitted,
   visibleInputIds,quietEligibleInputIds};
}
