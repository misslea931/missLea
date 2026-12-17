import * as z from "zod/mini";
import {memoryFields,validMemoryAction} from "./living-memory.mjs";
import {validJournalAction} from "./journal.mjs";
import {isContinuityRead} from "./progress.mjs";

// Decision boundary. Validate the entire batch before performing any effects.
export const fields={
 none:"",pause:"",listen:"",sleep:"minutes",history:"before limit",observe:"",inventory:"",event:"op id afterMs offset",work:"op id before offset",journal:"op id before title text revision fresh",
 reply:"text chat_id event_id",send:"text chat_id",...memoryFields,memory:memoryFields.memory+" fresh",sql:"sql args",experience:"id before limit wake kind",
 telegram:"method body files",fetch:"url method body headers",patch:"find replacement",
 runtime:"op fallbackMs retryMs mailMs",help:"op id text url session",
 github:"path api method body accept format select asUser renew upload contentType text base64 fresh",worker:"op name path method body format select text base64 source version public modules bindings flags date migrations query contentType upload",
 config:"op id value",session:"op",backup:"op id keys archive fileId",
 browser:"op id tab url keepAlive selector text handle totp key",
 gmail:"op path method body to subject text threadId files mimeFile message attachment part file format origin kind index handle cursor since",
 storage:"op service path method name body data upload contentType bucket fileId cursor account format select etag text base64",
 secret:"op id origin path method body field candidate",infisical:"op id name environment folder replace",
 cloudflare:"path method body contentType upload query format select text base64",ackuna:"op",
 api:"origin path method headers body text base64 handle header prefix capture profile format select contentType fields form",
 model:"provider model input profile system context origin path method headers handle header prefix format select contentType"
};
const operations={
 event:"read resolve defer",work:"list read close",journal:"list read create edit delete",
 memory:"search read inspect remember revise redact pin unpin link unlink policy quota export",
 runtime:"status set",help:"request list status cancel",config:"list get set delete",session:"open verify rotate revoke",
 worker:"account list source active versions compatible deploy restore remove visibility api",
 browser:"list open go read tabs newTab click fill press save restore handoff status close forgetProfile githubIdentity",
 gmail:"grant fileRead fileDelete proof parts attachment mime draft send changes insert import",
 storage:"inspect grant api save list read delete",backup:"create list inspect restore delete export import",
 secret:"list generate describe promote acquire rotate use revoke forget",infisical:"create update list describe restore delete",
 ackuna:"start verify use"
};
export const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export const text=x=>typeof x==="string"&&x.trim().length>0;
export const int=Number.isSafeInteger;
const delay=x=>int(x)&&x>=0&&Number.isFinite(new Date(Date.now()+x).getTime());
const githubPath=path=>text(path)&&path.startsWith("/")&&!/[\\#\r\n]/.test(path);

const str=z.string(),bool=z.boolean(),number=z.number(),integer=z.int(),json=z.unknown();
const strings=z.array(str),list=z.array(json),record=z.looseObject({});
const identifier=z.union([integer,str]);
const replyEventId=identifier.check(z.meta({description:"The inputId (telegram:123) or numeric id of a known Telegram input."}));
const optionalTime=z.nullable(integer);
const allowed=(...values)=>z.enum(values);
const sourceIdPattern=/^(telegram:[0-9]+|external:[^\s]{1,200})$/;
const workIdPattern=/^[0-9]+:[0-9]+:[0-9]+$/;
const globals=Object.fromEntries([
 [bool,"api asUser renew replace form totp public upload fresh dreaming"],
 [integer,"afterMs offset revision before limit wake keepAlive tab index since afterTombstone afterEventTombstone"],
 [number,"minutes strength confidence significance accessibility stability weight halfDays halfEvents"],
 [optionalTime,"fallbackMs retryMs mailMs observedAt validFrom validUntil"],
 [strings,"keys sourceIds"],[list,"args files modules bindings flags"],[record,"headers"]
].flatMap(([schema,names])=>names.split(" ").map(name=>[name,schema])));
const anyTypes=new Set("body data value input capture fields migrations select query message attachment part base64 cursor account".split(" "));
const types={
 event:{id:z.string().check(z.regex(sourceIdPattern))},work:{id:z.string().check(z.regex(workIdPattern))},
 journal:{before:str,id:z.string().check(z.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/))},
 reply:{chat_id:identifier,event_id:replyEventId},send:{chat_id:identifier},
 memory:{query:str,scope:allowed("minimal","ordinary","deep"),type:allowed("related","supports","contradicts","derived_from")},
 telegram:{body:record}, github:{path:z.string().check(z.regex(/^\/[^\\#\r\n]*$/))},
 model:{provider:allowed("cloudflare","gemini")}
};
const mandatory={
 sleep:"minutes",event:"op id",work:"op",journal:"op",reply:"text",send:"text",remember:"text",revise:"id revision",memory:"op",
 sql:"sql",telegram:"method",fetch:"url",patch:"find replacement",runtime:"op",help:"op",github:"path",worker:"op",
 config:"op",session:"op",backup:"op",browser:"op",storage:"op service",secret:"op",infisical:"op",cloudflare:"path",ackuna:"op"
};
function fieldType(tool,key){
 if(key==="op"&&operations[tool])return allowed(...operations[tool].split(" "));
 return types[tool]?.[key]??globals[key]??(anyTypes.has(key)?json:str);
}
const argumentFields=Object.fromEntries(Object.entries(fields).map(([tool,keys])=>[tool,
 Object.fromEntries(keys.split(" ").filter(Boolean).map(key=>{
   const type=fieldType(tool,key);
   return [key,mandatory[tool]?.split(" ").includes(key)?type:z.optional(type)];
 }))]));
export const argumentSchemas=Object.fromEntries(Object.entries(argumentFields).map(([tool,shape])=>[tool,z.strictObject(shape)]));
export const workingNoteSchema=z.string().check(z.maxLength(600),z.refine(value=>value===""||text(value)));
const repairAliases=new Set("repo repository eventId chatId source_id".split(" "));
const issue=(path,code)=>({path,code});
const at=(path,key)=>path?path+"."+key:key;
function typeIssue(error,path,args){
 const problem=error.issues[0];
 if(problem.code==="unrecognized_keys"){
   const key=problem.keys.find(k=>repairAliases.has(k));
   return issue(key?at(path,key):path,"unknown_field");
 }
 const key=problem.path[0];
 return issue(key?at(path,key):path,key&&!Object.hasOwn(args,key)?"required":problem.code==="invalid_value"?"invalid_value":"invalid_type");
}

function valid(d){
 const a=d.action;
 if(Object.hasOwn(operations,a)&&!(a==="gmail"&&d.op===undefined&&text(d.path))&&
    !operations[a].split(" ").includes(d.op))return false;
 for(const k of ["method","path","id","name","url","handle","profile","origin"])if(k in d&&!text(d[k]))return false;
 if(["github","cloudflare","storage","worker","api"].includes(a)&&
    ["body","text","base64","data"].filter(k=>k in d).length>1)return false;
 switch(a){
 case "journal":{const {fresh,...args}=d;return validJournalAction(args);}
 case "event":return text(d.id)&&sourceIdPattern.test(d.id)&&(
   d.op==="read"&&!("afterMs" in d)&&(!("offset" in d)||int(d.offset)&&d.offset>=0)||
   !("offset" in d)&&(d.op==="resolve"&&!("afterMs" in d)||d.op==="defer"&&(!("afterMs" in d)||delay(d.afterMs))));
 case "work":return d.op==="list"&&!("id" in d)&&!("offset" in d)&&(!("before" in d)||int(d.before)&&d.before>0)||
   ["read","close"].includes(d.op)&&text(d.id)&&workIdPattern.test(d.id)&&!("before" in d)&&
   (!("offset" in d)||d.op==="read"&&int(d.offset)&&d.offset>=0);
 case "reply":case "send":return text(d.text)&&(!("chat_id" in d)||int(d.chat_id)&&d.chat_id!==0||text(d.chat_id))&&
   (!("event_id" in d)||int(d.event_id)||text(d.event_id));
 case "remember":case "revise":case "memory":{const {fresh,...args}=d;return validMemoryAction(args);}
 case "history":return ["limit","before"].every(k=>!(k in d)||int(d[k]));
 case "experience":return ["limit","before","wake"].every(k=>!(k in d)||int(d[k])&&d[k]>0)&&
   (!("kind" in d)||text(d.kind));
 case "sql":return text(d.sql)&&(!("args" in d)||Array.isArray(d.args));
 case "sleep":return Number.isFinite(d.minutes)&&delay(d.minutes*60000);
 case "telegram":return text(d.method)&&/^[a-z][a-z0-9]*$/i.test(d.method)&&(!("body" in d)||object(d.body));
 case "fetch":return text(d.url)&&URL.canParse(d.url)&&new URL(d.url).protocol==="https:";
 case "patch":return text(d.find)&&typeof d.replacement==="string";
 case "help":return d.op==="request"?text(d.text):d.op==="list"||text(d.id);
 case "runtime":{
   const keys=["fallbackMs","retryMs","mailMs"].filter(k=>k in d);
   return d.op==="status"?!keys.length:keys.length>0&&keys.every(k=>delay(d[k])||d[k]===null);
 }
 case "worker":return d.op==="deploy"?text(d.source):["restore","compatible"].includes(d.op)?text(d.version):
   d.op==="visibility"?"public" in d:["account","api"].includes(d.op)?text(d.path):true;
 case "model":return [!!(d.profile||d.origin||d.handle),["cloudflare","gemini"].includes(d.provider)].filter(Boolean).length===1;
 case "config":return (d.op==="list"||text(d.id))&&("value" in d)===(d.op==="set");
 case "backup":return (d.op==="list"||text(d.id))&&(d.op!=="import"||text(d.archive))&&
   (!("keys" in d)||Array.isArray(d.keys)&&d.keys.every(text));
 case "secret":return (d.op==="list"||text(d.id))&&(d.op!=="generate"||text(d.origin))&&
   (d.op!=="promote"||text(d.candidate))&&(d.op!=="acquire"||text(d.field))&&
   (!["acquire","use","revoke"].includes(d.op)||text(d.path));
 case "infisical":return d.op==="list"||text(d.name);
 case "browser":return (d.op==="list"||text(d.id))&&(d.op!=="go"||text(d.url))&&
   (!["click","fill"].includes(d.op)||text(d.selector))&&(d.op!=="press"||text(d.key))&&
   (d.op!=="fill"||text(d.handle)!==(typeof d.text==="string"));
 case "storage":return ["drive","b2"].includes(d.service)&&(d.op!=="save"||"data" in d)&&
   (d.op!=="api"||text(d.path))&&(d.op!=="delete"||text(d.fileId))&&
   (d.service==="b2"||!["read","delete","list"].includes(d.op));
 case "api":return !!(d.profile||d.origin||d.handle)&&["body","text","base64"].filter(k=>k in d).length<=1;
 case "github":return githubPath(d.path);
 case "cloudflare":return text(d.path);
 case "gmail":
   if(!d.op)return true;
   if("path" in d||"method" in d||"body" in d)return false;
   if(["import","insert"].includes(d.op))return text(d.mimeFile);
   if(["send","draft"].includes(d.op))return text(d.mimeFile)?
     !["text","to","subject","files"].some(k=>k in d):text(d.to)&&(!("subject" in d)||typeof d.subject==="string")&&typeof d.text==="string";
   if(["parts","mime","attachment","proof"].includes(d.op))return text(d.message);
   return !["fileRead","fileDelete"].includes(d.op)||text(d.file);
 default:return true;
 }
}
function actionIssue(d,path,toolPath){
 if(!object(d))return issue(path,"invalid_action_shape");
 const {action,...args}=d;
 if(typeof action!=="string"||!Object.hasOwn(argumentSchemas,action))return issue(toolPath,"unknown_tool");
 if(action==="github"&&!githubPath(args.path))return issue(at(path,"path"),"github_rest_path");
 if(action==="event"&&typeof args.id!=="undefined"&&!(typeof args.id==="string"&&sourceIdPattern.test(args.id)))
   return issue(at(path,"id"),"use_input_id");
 const checked=argumentSchemas[action].safeParse(args);
 if(!checked.success)return typeIssue(checked.error,path,args);
 if(Object.hasOwn(args,"fresh")&&!isContinuityRead(d))return issue(at(path,"fresh"),"fresh_requires_read");
 if(valid(d))return null;
 if(action==="event"){
   const key=Object.hasOwn(args,"offset")?"offset":Object.hasOwn(args,"afterMs")?"afterMs":"op";
   return issue(at(path,key),"event_arguments");
 }
 if(action==="work"){
   const key=Object.hasOwn(args,"offset")?"offset":Object.hasOwn(args,"before")?"before":"id";
   return issue(at(path,key),"work_arguments");
 }
 return issue(path,"tool_arguments");
}
// JSON.parse alone discards earlier keys. Scan valid JSON tokens before dispatch.
function duplicates(raw){
 const stack=[];
 for(const m of raw.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)){
   const t=m[0];
   if(t==="{")stack.push(new Set());
   else if(t==="}")stack.pop();
   else if(t.endsWith(":")){
     const key=JSON.parse(t.slice(0,-1)),keys=stack.at(-1);
     if(keys.has(key))return true;
     keys.add(key);
   }
 }
 return false;
}
export function readJson(raw){
 if(typeof raw==="string"){
   try{const parsed=JSON.parse(raw);return duplicates(raw)?{reason:"duplicate_key"}:{parsed};}
   catch{return {reason:"json"};}
 }
 return {parsed:raw};
}
export function decode(raw,{wire=false,eventReadIds}={}){
 const {parsed,reason}=readJson(raw);
 if(reason)return {reason};
 if(!object(parsed))return {reason:"shape"};
 const {again,afterMs:requestedDelay,workingNote,...command}=parsed;
 const afterMs=requestedDelay??undefined;
 if("again" in parsed&&typeof again!=="boolean")return {reason:"control",issue:issue("again","invalid_type")};
 if(afterMs!==undefined&&!delay(afterMs))return {reason:"control",issue:issue("afterMs","invalid_delay")};
 if("workingNote" in parsed&&!workingNoteSchema.safeParse(workingNote).success)
   return {reason:"control",issue:issue("workingNote","invalid_working_note")};
 const keys=Object.keys(command);
 let actions=[],dispatch="empty";
 if("actions" in command){
   if(keys.length!==1||!Array.isArray(command.actions))return {reason:"mixed_or_invalid_actions"};
   actions=command.actions;dispatch="array";
 }else if("action" in command){
   actions=[command];dispatch="single";
 }else if(keys.length){
   const [key]=keys;
   if(keys.length!==1||!["reply","send","remember"].includes(key)||!text(command[key]))return {reason:"unrecognized"};
   actions=[{action:key,text:command[key]}];dispatch="shorthand";
 }
 let canonicalizedEventReads=0;
 if(eventReadIds?.size)actions=actions.map(entry=>{
   if(entry?.action!=="event"||entry.op!=="read")return entry;
   const id=eventReadIds.get(entry.id);
   if(id===undefined)return entry;
   canonicalizedEventReads++;
   return {...entry,id};
 });
 for(const [index,entry] of actions.entries()){
   const entryPath=dispatch==="array"?`actions[${index}]`:"";
   const problem=actionIssue(entry,wire?at(entryPath,"arguments"):entryPath,at(entryPath,wire?"tool":"action"));
   if(problem)return {reason:problem.code==="github_rest_path"?"github_rest_path":"invalid_action",issue:problem};
 }
 const control=actions.filter(d=>["pause","listen","sleep"].includes(d.action));
 if(control.length+(afterMs!==undefined?1:0)>1||actions.length>1&&actions.some(d=>d.action==="none"))return {reason:"conflict"};
 return {parsed,dispatch,canonicalizedEventReads:canonicalizedEventReads||undefined,
   plan:{actions,afterMs,again,...(workingNote===undefined?{}:{workingNote})}};
}
