import {memoryFields,validMemoryAction} from "./living-memory.mjs";
import {validJournalAction} from "./journal.mjs";

// Decision boundary. Validate the entire batch before performing any effects.
export const fields={
 none:"",pause:"",listen:"",sleep:"minutes",history:"before limit",observe:"",inventory:"",event:"op id afterMs offset",work:"op id before offset",journal:"op id before title text revision",
 reply:"text chat_id event_id",send:"text chat_id",...memoryFields,sql:"sql args",experience:"id before limit wake kind",
 telegram:"method body files",fetch:"url method body headers",patch:"find replacement",
 runtime:"op fallbackMs retryMs mailMs",help:"op id text url session",
 github:"path api method body accept format select asUser renew upload contentType text base64",worker:"op name path method body format select text base64 source version public modules bindings flags date migrations query contentType upload",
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
const only=(x,keys)=>Object.keys(x).every(k=>keys.includes(k));
const githubPath=path=>text(path)&&path.startsWith("/")&&!/[\\#\r\n]/.test(path);
function valid(d){
 if(!object(d)||!text(d.action)||!Object.hasOwn(fields,d.action))return false;
 const a=d.action;
 if(!only(d,["action",...fields[a].split(" ").filter(Boolean)]))return false;
 if(Object.hasOwn(operations,a)&&!(a==="gmail"&&d.op===undefined&&text(d.path))&&
    !operations[a].split(" ").includes(d.op))return false;
 for(const k of ["api","asUser","renew","replace","form","totp","public","upload"])if(k in d&&typeof d[k]!=="boolean")return false;
 for(const k of ["method","path","id","name","url","handle","profile","origin"])if(k in d&&!text(d[k]))return false;
 if("headers" in d&&!object(d.headers)||"files" in d&&!Array.isArray(d.files))return false;
 if(["github","cloudflare","storage","worker","api"].includes(a)&&
    ["body","text","base64","data"].filter(k=>k in d).length>1)return false;
 switch(a){
 case "journal":return validJournalAction(d);
 case "event":return text(d.id)&&/^(telegram:[0-9]+|external:[^\s]{1,200})$/.test(d.id)&&(
   d.op==="read"&&!("afterMs" in d)&&(!("offset" in d)||int(d.offset)&&d.offset>=0)||
   !("offset" in d)&&(d.op==="resolve"&&!("afterMs" in d)||d.op==="defer"&&(!("afterMs" in d)||delay(d.afterMs))));
 case "work":return d.op==="list"&&!("id" in d)&&!("offset" in d)&&(!("before" in d)||int(d.before)&&d.before>0)||
   ["read","close"].includes(d.op)&&text(d.id)&&/^[0-9]+:[0-9]+:[0-9]+$/.test(d.id)&&!("before" in d)&&
   (!("offset" in d)||d.op==="read"&&int(d.offset)&&d.offset>=0);
 case "reply":case "send":return text(d.text)&&(!("chat_id" in d)||int(d.chat_id)&&d.chat_id!==0||text(d.chat_id))&&
   (!("event_id" in d)||int(d.event_id)||text(d.event_id));
 case "remember":case "revise":case "memory":return validMemoryAction(d);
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
export function decode(raw){
 const {parsed,reason}=readJson(raw);
 if(reason)return {reason};
 if(!object(parsed))return {reason:"shape"};
 const {again,afterMs:requestedDelay,...command}=parsed;
 const afterMs=requestedDelay??undefined;
 if("again" in parsed&&typeof again!=="boolean"||afterMs!==undefined&&!delay(afterMs))return {reason:"control"};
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
 if(!actions.every(valid))return {reason:actions.some(d=>d?.action==="github"&&!githubPath(d.path))?"github_rest_path":"invalid_action"};
 const control=actions.filter(d=>["pause","listen","sleep"].includes(d.action));
 if(control.length+(afterMs!==undefined?1:0)>1||actions.length>1&&actions.some(d=>d.action==="none"))return {reason:"conflict"};
 return {parsed,dispatch,plan:{actions,afterMs,again}};
}
