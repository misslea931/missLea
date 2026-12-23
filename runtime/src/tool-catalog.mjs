import * as z from "zod/mini";
import {memoryFields,validMemoryAction} from "./living-memory.mjs";
import {validJournalAction} from "./journal.mjs";
import {validWorld} from "./world.mjs";
import {isContinuityRead,isObservation} from "./progress.mjs";

// Decision boundary. Validate the entire batch before performing any effects.
export const fields={
 world:"op view source id offset enabled common personal order",
 history:"before limit",observe:"fresh wake offset facet budget",inventory:"",event:"op id relatedIds afterMs offset before limit",work:"op id before offset",journal:"op id before title text revision fresh destination",
 reply:"text chat_id event_id preview",send:"text chat_id preview",...memoryFields,memory:memoryFields.memory+" fresh",sql:"sql args offset limit",experience:"id before limit wake kind material",
 telegram:"method body files",fetch:"url method body headers",patch:"find replacement",
 runtime:"op fallbackMs retryMs mailMs suspend",help:"op id text url session",
 github:"path api method body accept format select asUser renew upload contentType text base64 fresh",worker:"op name path method body format select text base64 source version public modules bindings flags date migrations query contentType upload",
 config:"op id value",session:"op",backup:"op id keys archive fileId",crypto:"op id text base64 body",
 browser:"op id tab url keepAlive selector text handle totp key",
 gmail:"op offset limit path method body to subject text threadId files mimeFile message attachment part file format origin kind index handle cursor since",
 storage:"op offset limit service path method name body data upload contentType bucket fileId cursor account format select etag text base64",
 secret:"op id origin path method body field candidate",infisical:"op id name environment folder replace",
 cloudflare:"path method body contentType upload query format select text base64",ackuna:"op",
 api:"origin path method headers body text base64 handle header prefix capture profile format select contentType fields form",
 model:"provider op model effort question parallel input profile system context origin path method headers handle header prefix format select contentType sourceIds offset",
 sleep:"minutes allowEarlyWake"
};
export const operations={
 world:"sources list read history follow unfollow set reset",
 event:"read resolve defer cancel resume list archive",work:"list read close note",journal:"list read create edit delete",
 memory:"search read inspect remember revise associate spontaneous link policy quota export",
 runtime:"status set",help:"request list status cancel",config:"list get set delete",session:"open verify rotate revoke",
 worker:"account list source active versions compatible deploy stage restore remove visibility api",
 browser:"list open go read tabs newTab closeTab back forward reload scroll focus hover select click fill press save restore handoff status close forgetProfile githubIdentity",
 gmail:"grant fileRead fileDelete proof parts attachment mime draft send changes insert import",
 storage:"inspect grant api save list read delete",backup:"create list inspect restore delete export import",
 crypto:"list create describe sign oafProfile oafMessage",
 secret:"list generate describe promote acquire rotate use revoke forget",infisical:"create update list describe restore delete",
 ackuna:"start verify use"
};
export const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export const text=x=>typeof x==="string"&&x.trim().length>0;
export const int=Number.isSafeInteger;
const delay=x=>int(x)&&x>=0&&Number.isFinite(new Date(Date.now()+x).getTime());
const githubPath=path=>text(path)&&path.startsWith("/")&&!/[\\#\r\n]/.test(path);
const httpsUrl=value=>text(value)&&URL.canParse(value)&&new URL(value).protocol==="https:"&&
  !new URL(value).username&&!new URL(value).password;
const readHasBody=(d,fields=["body","text","base64"])=>
  ["GET","HEAD"].includes((d.method??"GET").toUpperCase())&&fields.some(key=>key in d);

const str=z.string(),bool=z.boolean(),number=z.number(),integer=z.int(),json=z.unknown();
const strings=z.array(str),list=z.array(json),record=z.looseObject({});
const identifier=z.union([integer,str]);
const replyEventId=identifier.check(z.meta({description:"The inputId (telegram:123) or numeric id of a known Telegram input."}));
const optionalTime=z.nullable(integer);
const allowed=(...values)=>z.enum(values);
const sourceIdPattern=/^(telegram:[0-9]+|external:[^\s]{1,200})$/;
const workIdPattern=/^[0-9]+:[0-9]+:[0-9]+$/;
const globals=Object.fromEntries([
 [bool,"suspend preview allowEarlyWake api asUser renew replace form totp public upload fresh dreaming material"],
 [integer,"budget afterMs offset revision before limit wake keepAlive tab index since afterTombstone afterEventTombstone"],
 [number,"minutes strength confidence significance accessibility stability weight halfDays halfEvents"],
 [optionalTime,"fallbackMs retryMs mailMs observedAt validFrom validUntil"],
 [strings,"keys sourceIds relatedIds"],[list,"args files modules bindings flags parallel"],[record,"headers"]
].flatMap(([schema,names])=>names.split(" ").map(name=>[name,schema])));
const anyTypes=new Set("body data value input capture fields migrations select query message attachment part base64 cursor account".split(" "));
const types={
 world:{enabled:bool,common:integer,personal:integer},
 event:{id:z.string().check(z.regex(sourceIdPattern))},work:{id:z.string().check(z.regex(workIdPattern))},
 journal:{before:str,id:str,destination:z.strictObject({repo:str,file:str,branch:str,home:str})},
 reply:{chat_id:identifier,event_id:replyEventId},send:{chat_id:identifier},
 memory:{query:str,scope:allowed("minimal","ordinary","deep"),type:allowed("related","supports","contradicts","derived_from")},
 telegram:{body:record}, github:{path:z.string().check(z.regex(/^\/[^\\#\r\n]*$/))},
 gmail:{message:str},
 model:{provider:allowed("cloudflare","gemini","groq","subscription")},
 storage:{service:allowed("drive","b2")}
};
export const mandatory={
 world:"op",
 event:"op",work:"op",journal:"op",reply:"text",send:"text chat_id",remember:"text",revise:"id revision",memory:"op",
 sql:"sql",telegram:"method",fetch:"url",patch:"find replacement",runtime:"op",help:"op",github:"path",worker:"op",
 config:"op",session:"op",backup:"op",crypto:"op",browser:"op",storage:"op service",secret:"op",infisical:"op",cloudflare:"path",ackuna:"op"
};
function fieldType(tool,key){
 if(key==="op"&&operations[tool])return allowed(...operations[tool].split(" "));
 return types[tool]?.[key]??globals[key]??(anyTypes.has(key)?json:str);
}
export function argumentType(tool,key){
 const schema=fieldType(tool,key);
 return tool==="journal"&&key==="destination"?"o":schema===bool?"b":schema===integer?"i":schema===number?"n":schema===optionalTime?"i|null":
   schema===json?"j":schema===record?"o":schema===identifier||schema===replyEventId?"id":
   schema===strings?"s[]":schema===list?"j[]":"s";
}
const argumentFields=Object.fromEntries(Object.entries(fields).map(([tool,keys])=>[tool,
 Object.fromEntries(keys.split(" ").filter(Boolean).map(key=>{
   const type=fieldType(tool,key);
   return [key,mandatory[tool]?.split(" ").includes(key)?type:z.optional(type)];
 }))]));
export const argumentSchemas=Object.fromEntries(Object.entries(argumentFields).map(([tool,shape])=>[tool,z.strictObject(shape)]));
export const workingNoteSchema=z.string().check(z.refine(value=>value===""||text(value)));
const repairAliases=new Set("repo repository eventId chatId source_id".split(" "));
const knownArgumentNames=new Set(Object.values(fields).flatMap(keys=>keys.split(" ").filter(Boolean)));
const issue=(path,code)=>({path,code});
const at=(path,key)=>path?path+"."+key:key;
export function actionDiagnostic(entry){
 if(typeof entry?.action!=="string"||!Object.hasOwn(argumentSchemas,entry.action))return {};
 const argumentFields=Object.keys(entry).filter(key=>key!=="action"&&knownArgumentNames.has(key)).sort();
 const argumentTypes=Object.fromEntries(argumentFields.map(field=>{
   const value=entry[field];
   return [field,value===null?"null":Array.isArray(value)?"array":int(value)?"integer":typeof value];
 }));
 const diagnostic={argumentFields,argumentTypes,argumentCount:Object.keys(entry).length-1};
 return {tool:entry.action,...(Object.hasOwn(operations,entry.action)&&operations[entry.action].split(" ").includes(entry.op)?
   {operation:entry.op}:{}),...diagnostic,diagnostic};
}
function typeIssue(error,path,args){
 const problem=error.issues[0];
 if(problem.code==="unrecognized_keys"){
   const key=problem.keys.find(k=>repairAliases.has(k)||knownArgumentNames.has(k));
   return issue(key?at(path,key):path,"unknown_field");
 }
 const key=problem.path[0];
 return issue(key?at(path,key):path,key&&!Object.hasOwn(args,key)?"required":problem.code==="invalid_value"?"invalid_value":"invalid_type");
}

function driveMultipart(d){
 return d.action==="storage"&&d.service==="drive"&&d.op==="api"&&d.upload===true&&typeof d.path==="string"&&
   new URLSearchParams(d.path.split("?")[1]).get("uploadType")==="multipart"&&object(d.body)&&
   (typeof d.text==="string"&&!("base64" in d)||typeof d.base64==="string"&&!("text" in d))&&!("data" in d);
}

function validConsult(d){
 const {model,effort,question,system,context,sourceIds,path,offset}=d;
 if(!text(model)||model==="list"||!text(effort))return false;
 if(question!==undefined)return text(question)&&[system,context,sourceIds,path,offset].every(x=>x===undefined);
 if(system!==undefined||context!==undefined)return text(system)&&typeof context==="string"&&[sourceIds,path,offset].every(x=>x===undefined);
 return (sourceIds!==undefined||text(path))&&(path===undefined||text(path))&&
   (sourceIds===undefined||Array.isArray(sourceIds)&&sourceIds.length>0&&new Set(sourceIds).size===sourceIds.length&&
    sourceIds.every(id=>typeof id==="string"&&/^telegram:[0-9]+$/.test(id)))&&
   (offset===undefined||text(path)&&int(offset)&&offset>=0);
}
function subscriptionAction(d){
 const keys=Object.keys(d).filter(k=>!["action","provider"].includes(k));
 if(d.op==="select")return keys.every(k=>["op","model","effort"].includes(k))&&
   (d.model!==undefined||d.effort!==undefined)&&(d.effort===undefined||text(d.effort))&&
   (d.model===undefined||text(d.model)&&d.model!=="list");
 if(d.model==="list")return keys.every(k=>["model","offset"].includes(k))&&(d.offset===undefined||int(d.offset)&&d.offset>=0);
 const allowed=["model","effort","question","system","context","sourceIds","path","offset"];
 if(d.parallel!==undefined)return keys.length===1&&Array.isArray(d.parallel)&&d.parallel.length>0&&d.parallel.every(item=>
   object(item)&&Object.keys(item).every(k=>allowed.includes(k))&&validConsult(item));
 return keys.every(k=>allowed.includes(k))&&validConsult(d);
}
function valid(d){
 const a=d.action;
 if(Object.hasOwn(operations,a)&&!(a==="gmail"&&d.op===undefined&&text(d.path))&&
    !operations[a].split(" ").includes(d.op))return false;
 for(const k of ["method","path","id","name","url","handle","profile","origin"])if(k in d&&!text(d[k]))return false;
 if(["github","cloudflare","storage","worker","api"].includes(a)&&
    ["body","text","base64","data"].filter(k=>k in d).length>1&&!driveMultipart(d))return false;
 switch(a){
 case "world":return validWorld(d);
 case "journal":{const {fresh,...args}=d;return validJournalAction(args);}
 case "event":return (!("relatedIds" in d)||d.op==="cancel"&&Array.isArray(d.relatedIds)&&
   d.relatedIds.length>=1&&d.relatedIds.every(id=>sourceIdPattern.test(id)&&id!==d.id)&&
   new Set(d.relatedIds).size===d.relatedIds.length)&&(["list","archive"].includes(d.op)?!("id" in d)&&!("offset" in d)&&!("afterMs" in d)&&
   (!("before" in d)||int(d.before)&&d.before>0)&&(!("limit" in d)||int(d.limit)&&d.limit>=1):
   !("before" in d)&&!("limit" in d)&&text(d.id)&&sourceIdPattern.test(d.id)&&(
   d.op==="read"&&!("afterMs" in d)&&(!("offset" in d)||int(d.offset)&&d.offset>=0)||
   !("offset" in d)&&(["resolve","cancel","resume"].includes(d.op)&&!("afterMs" in d)||d.op==="defer"&&(!("afterMs" in d)||delay(d.afterMs)))));
 case "work":return d.op==="note"&&!("id" in d)&&!("before" in d)&&(!("offset" in d)||int(d.offset)&&d.offset>=0)||
   d.op==="list"&&!("id" in d)&&!("offset" in d)&&(!("before" in d)||int(d.before)&&d.before>0)||
   ["read","close"].includes(d.op)&&text(d.id)&&workIdPattern.test(d.id)&&!("before" in d)&&
   (!("offset" in d)||d.op==="read"&&int(d.offset)&&d.offset>=0);
 case "reply":case "send":return text(d.text)&&(!("chat_id" in d)||int(d.chat_id)&&d.chat_id!==0||text(d.chat_id))&&
   (!("event_id" in d)||int(d.event_id)||text(d.event_id));
 case "remember":case "revise":case "memory":{const {fresh,...args}=d;return validMemoryAction(args);}
 case "history":return ["limit","before"].every(k=>!(k in d)||int(d[k]));
 case "experience":return ["limit","before","wake"].every(k=>!(k in d)||int(d[k])&&d[k]>0)&&
   (!("kind" in d)||text(d.kind));
 case "observe":return !("wake" in d)?!("offset" in d)&&(!("budget" in d)||int(d.budget)&&d.budget>0)&&(!("facet" in d)||text(d.facet)):!("facet" in d)&&!("budget" in d)&&int(d.wake)&&d.wake>=1&&(!("offset" in d)||int(d.offset)&&d.offset>=0);
 case "sql":return (!("offset" in d)||int(d.offset)&&d.offset>=0)&&(!("limit" in d)||int(d.limit)&&d.limit>0)&&text(d.sql)&&(!("args" in d)||Array.isArray(d.args));
 case "sleep":return !("minutes" in d)||Number.isFinite(d.minutes)&&d.minutes>=0&&delay(Math.round(d.minutes*60000));
 case "telegram":return text(d.method)&&/^[a-z][a-z0-9]*$/i.test(d.method)&&(!("body" in d)||object(d.body));
 case "fetch":return httpsUrl(d.url)&&!readHasBody(d,["body"]);
 case "patch":return text(d.find)&&typeof d.replacement==="string";
 case "help":return d.op==="request"?text(d.text):d.op==="list"||text(d.id);
 case "runtime":{
   const keys=["fallbackMs","retryMs","mailMs"].filter(k=>k in d);
   return d.op==="status"?!keys.length&&!("suspend" in d):(keys.length>0||"suspend" in d)&&keys.every(k=>delay(d[k])||d[k]===null);
 }
 case "worker":return ["deploy","stage"].includes(d.op)?text(d.source)&&(d.op!=="stage"||text(d.name)):["restore","compatible"].includes(d.op)?text(d.version):
   d.op==="visibility"?"public" in d:["account","api"].includes(d.op)?text(d.path)&&!readHasBody(d):true;
 case "model":return d.provider==="subscription"?subscriptionAction(d):
   ["effort","sourceIds","offset","op","question","parallel"].every(key=>!(key in d))&&
   [!!(d.profile||d.origin||d.handle),["cloudflare","gemini","groq"].includes(d.provider)].filter(Boolean).length===1;
 case "config":return (d.op==="list"||text(d.id))&&("value" in d)===(d.op==="set");
 case "backup":return (d.op==="list"||text(d.id))&&(d.op!=="import"||text(d.archive))&&
   (!("keys" in d)||Array.isArray(d.keys)&&d.keys.every(text));
 case "crypto":{
   const data=["text","base64","body"].filter(k=>Object.hasOwn(d,k));
   const validId=typeof d.id==="string"&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(d.id);
   if(d.op==="list")return !("id" in d)&&data.length===0;
   if(!validId)return false;
   if(["create","describe"].includes(d.op))return data.length===0;
   if(d.op==="sign")return data.length===1&&(!("base64" in d)||typeof d.base64==="string");
   return data.length===1&&object(d.body);
 }
 case "secret":return (d.op==="list"||text(d.id))&&(d.op!=="generate"||text(d.origin))&&
   (d.op!=="promote"||text(d.candidate))&&(d.op!=="acquire"||text(d.field))&&
   (!["acquire","use","revoke"].includes(d.op)||text(d.path)&&!readHasBody(d,["body"]));
 case "infisical":return d.op==="list"||text(d.name)&&(!["create","update","restore"].includes(d.op)||text(d.id));
 case "browser":return (d.op==="list"||text(d.id))&&(!["go","newTab"].includes(d.op)||httpsUrl(d.url))&&
   (!("url" in d)||httpsUrl(d.url))&&
   (!["click","fill","hover","scroll","focus","select"].includes(d.op)||text(d.selector))&&(d.op!=="press"||text(d.key))&&
   (d.op!=="select"||typeof d.text==="string")&&(d.op!=="fill"||text(d.handle)!==(typeof d.text==="string"));
 case "storage":return (!("offset" in d||"limit" in d)||d.service==="drive"&&d.op==="api"&&int(d.offset??0)&&(d.offset??0)>=0&&int(d.limit??1)&&(d.limit??1)>0)&&["drive","b2"].includes(d.service)&&(d.op!=="save"||"data" in d)&&
   (d.op!=="api"||text(d.path))&&(d.op!=="delete"||text(d.fileId))&&
   (d.service==="b2"||!["read","delete","list"].includes(d.op));
 case "api":return !!(d.profile||d.origin||d.handle)&&["body","text","base64"].filter(k=>k in d).length<=1&&
   (d.profile&&!("method" in d)||!readHasBody(d));
 case "github":return githubPath(d.path)&&!readHasBody(d);
 case "cloudflare":return text(d.path)&&!readHasBody(d);
 case "gmail":
   if(("offset" in d||"limit" in d)&&(d.op!=="fileRead"||!int(d.offset??0)||(d.offset??0)<0||!int(d.limit??1)||(d.limit??1)<1))return false;
   if(!d.op)return !readHasBody(d,["body"]);
   if("path" in d||"method" in d||"body" in d)return false;
   if(["import","insert"].includes(d.op))return text(d.mimeFile);
   if(["send","draft"].includes(d.op))return text(d.mimeFile)?
     !["text","to","subject","files"].some(k=>k in d):text(d.to)&&(!("subject" in d)||typeof d.subject==="string")&&typeof d.text==="string";
   if(["parts","mime","attachment","proof"].includes(d.op))return text(d.message)&&/^[\w-]+$/.test(d.message)&&
     (d.op!=="attachment"||text(d.attachment)||typeof d.part==="string")&&
     (d.op!=="proof"||text(d.origin)&&["link","code"].includes(d.kind)&&(d.kind!=="code"||text(d.handle)));
   return !["fileRead","fileDelete"].includes(d.op)||text(d.file);
 default:return true;
 }
}
export const operationRequirements={
 world:{read:"id",history:"id",follow:"id",unfollow:"id"},
 event:{read:"id",resolve:"id",defer:"id",resume:"id",cancel:"id"},
 work:{read:"id",close:"id"},journal:{read:"id",create:"id title text",edit:"id revision",delete:"id revision"},
 memory:{read:"id",inspect:"id",remember:"text",revise:"id revision",associate:"id",link:"id revision target type"},
 worker:{stage:"name source",deploy:"source",restore:"version",compatible:"version",visibility:"public",account:"path",api:"path"},
 help:{request:"text",status:"id",cancel:"id"},config:{get:"id",set:"id value",delete:"id"},
 backup:{create:"id",inspect:"id",restore:"id",delete:"id",export:"id",import:"id archive"},
 crypto:{create:"id",describe:"id",sign:"id",oafProfile:"id body",oafMessage:"id body"},
 secret:{generate:"id origin",describe:"id",promote:"id candidate",acquire:"id path field",rotate:"id",use:"id path",revoke:"id path",forget:"id"},
 infisical:{create:"name id",update:"name id",describe:"name",restore:"name id",delete:"name"},
 browser:{closeTab:"id",reload:"id",back:"id",forward:"id",scroll:"id selector",focus:"id selector",hover:"id selector",select:"id selector text",tabs:"id",handoff:"id",forgetProfile:"id",githubIdentity:"id",open:"id",go:"id url",newTab:"id url",read:"id",click:"id selector",fill:"id selector",press:"id key",save:"id",restore:"id",close:"id",status:"id"},
 gmail:{parts:"message",mime:"message",attachment:"message",proof:"message origin kind",fileRead:"file",fileDelete:"file",insert:"mimeFile",import:"mimeFile"},
 storage:{save:"data",api:"path",delete:"fileId"}
};
function operationIssue(d,path){
 const want=operationRequirements[d.action]?.[d.op]?.split(" ")??[];
 const missing=want.find(k=>!Object.hasOwn(d,k));
 if(missing)return issue(at(path,missing),"required");
 if(d.action==="gmail"){
   if(["parts","mime","attachment","proof"].includes(d.op)&&(!text(d.message)||!/^[\w-]+$/.test(d.message)))
     return issue(at(path,"message"),"gmail_message_id");
   if(d.op==="attachment"&&!text(d.attachment)&&typeof d.part!=="string")return issue(at(path,"attachment"),"attachment_or_part");
   if(d.op==="proof"&&!["link","code"].includes(d.kind))return issue(at(path,"kind"),"invalid_value");
   if(d.op==="proof"&&d.kind==="code"&&!text(d.handle))return issue(at(path,"handle"),"required");
   if(["send","draft"].includes(d.op)){
     if(!text(d.mimeFile)&&!text(d.to))return issue(at(path,"to"),"required");
     if(!text(d.mimeFile)&&typeof d.text!=="string")return issue(at(path,"text"),"required");
   }
   return issue(path,"gmail_arguments");
 }
 if(d.action==="storage"&&d.service==="drive"&&["list","read","delete"].includes(d.op))
   return issue(at(path,"op"),"drive_api_operation");
 if(d.action==="storage"&&d.service==="drive"&&["body","text","base64","data"].filter(k=>k in d).length>1)
   return issue(at(path,"body"),"drive_multipart_arguments");
 if(d.action==="runtime"&&d.op==="set")return issue(path,"runtime_intervals");
 if(d.action==="model"&&d.provider==="subscription")return issue(path,"subscription_arguments");
 if(["api","github","cloudflare","secret","fetch"].includes(d.action)&&!d.profile&&readHasBody(d))
   return issue(at(path,"method"),"read_payload");
 if(d.action==="browser"&&d.op==="fill")return issue(at(path,"handle"),"handle_or_text");
 if(d.action==="api"&&!d.profile&&!d.origin&&!d.handle)return issue(at(path,"origin"),"profile_origin_or_handle");
 return null;
}
function actionIssue(d,path,toolPath,references){
 if(!object(d))return issue(path,"invalid_action_shape");
 const {action,...args}=d;
 if(typeof action!=="string"||!Object.hasOwn(argumentSchemas,action))return issue(toolPath,"unknown_tool");
 if(action==="github"&&!githubPath(args.path))return issue(at(path,"path"),"github_rest_path");
 if(action==="work"&&typeof args.id!=="undefined"&&!(typeof args.id==="string"&&workIdPattern.test(args.id)))
   return issue(at(path,"id"),"use_action_id");
 if(action==="event"&&typeof args.id!=="undefined"&&!(typeof args.id==="string"&&sourceIdPattern.test(args.id)))
   return issue(at(path,"id"),"use_input_id");
 if(["memory","revise"].includes(action)&&typeof args.id==="string"&&workIdPattern.test(args.id)&&
    (!references||references.work?.has(args.id)&&!references.memories?.has(args.id)))
   return issue(at(path,"id"),"use_memory_id");
 const checked=argumentSchemas[action].safeParse(args);
 if(!checked.success)return typeIssue(checked.error,path,args);
 if(Object.hasOwn(args,"fresh")&&!isContinuityRead(d)&&!(["journal","memory"].includes(action)&&isObservation(d)))return issue(at(path,"fresh"),"fresh_requires_read");
 if(valid(d))return null;
 const specific=operationIssue(d,path);
 if(specific)return specific;
 if(action==="event"){
   const key=["relatedIds","offset","afterMs","before","limit","id"].find(name=>Object.hasOwn(args,name))??"op";
   return issue(at(path,key),"event_arguments");
 }
 if(action==="work"){
   const key=Object.hasOwn(args,"offset")?"offset":Object.hasOwn(args,"before")?"before":"id";
   return issue(at(path,key),"work_arguments");
 }
 return issue(path,"tool_arguments");
}

// Gmail user-relative mail paths and source notifications use the same opaque
// message identifier. Strip only the two exact notification prefixes, while
// input-lifecycle commands still require the original inputId.
export function gmailMessageId(value){
 if(typeof value!=="string")return null;
 return value.match(/^(?:(?:external:)?mail:)?([\w-]+)$/)?.[1]??null;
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
export function decode(raw,{wire=false,eventReadIds,references}={}){
 const {parsed,reason}=readJson(raw);
 if(reason)return {reason};
 if(!object(parsed))return {reason:"shape"};
 const {again,workingNote,...command}=parsed;
 if("again" in parsed&&typeof again!=="boolean")return {reason:"control",issue:issue("again","invalid_type")};
 if("afterMs" in parsed)return {reason:"control",issue:issue("afterMs","clock_conflict")};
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
 let canonicalizedGmailMessages=0;
 actions=actions.map(entry=>{
   if(entry?.action!=="gmail"||!["parts","mime","attachment","proof"].includes(entry.op))return entry;
   const message=gmailMessageId(entry.message);
   if(message===null||message===entry.message)return entry;
   canonicalizedGmailMessages++;
   return {...entry,message};
 });
 for(const [index,entry] of actions.entries()){
   const entryPath=dispatch==="array"?`actions[${index}]`:"";
   const problem=actionIssue(entry,wire?at(entryPath,"arguments"):entryPath,at(entryPath,wire?"tool":"action"),references);
   if(problem)return {reason:problem.code==="github_rest_path"?"github_rest_path":"invalid_action",issue:problem,...actionDiagnostic(entry)};
 }
 const sleeps=actions.filter(d=>d.action==="sleep").length;
 if(sleeps>1||sleeps&&again)return {reason:"conflict",issue:issue("actions","clock_conflict")};
 return {parsed,dispatch,canonicalizedEventReads:canonicalizedEventReads||undefined,canonicalizedGmailMessages:canonicalizedGmailMessages||undefined,
   plan:{actions,again,...(workingNote===undefined?{}:{workingNote})}};
}
