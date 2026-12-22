// Provider admission is about data provenance. A trace-redaction category is
// not a restriction on sharing the actual, credential-free provider context.
export const workspaceEvent=event=>event?.kind==="gmail"||event?.kind==="drive";

function messageOf(event){
 const update=event.update;
 return update?.message??update?.business_message??update?.edited_message??update?.edited_business_message;
}

export function inferenceScopes(events){
 const parents=new Map(events.map(event=>[event.inputId,event.inputId]));
 const root=id=>{
   while(parents.get(id)!==id)id=parents.get(id);
   return id;
 };
 const merge=(a,b)=>{
   const first=root(a),second=root(b);
   if(first!==second)parents.set(first,second);
 };
 const threads=new Map(),messages=new Map();
 for(const event of events){
   if(workspaceEvent(event)&&typeof event.data?.thread==="string"&&event.data.thread){
     const thread=event.kind+":"+event.data.thread;
     if(threads.has(thread))merge(event.inputId,threads.get(thread));
     else threads.set(thread,event.inputId);
   }
   const message=messageOf(event);
   if(message?.chat?.id!=null&&message.message_id!=null)messages.set(message.chat.id+":"+message.message_id,event.inputId);
 }
 for(const event of events){
   const message=messageOf(event);
   const thread=message?.reply_to_message?.message_id;
   const parent=thread!=null&&messages.get(message.chat?.id+":"+thread);
   if(parent)merge(event.inputId,parent);
 }
 const scopes=new Map();
 for(const event of events){
   const id=root(event.inputId);
   const scope=scopes.get(id)??{id,messages:[]};
   scope.messages.push(event);
   scopes.set(id,scope);
 }
 return [...scopes.values()];
}

export function workspaceTool(action,events,result){
 if(action.action==="gmail"||action.service==="drive"){
   const value=result?.value;
   // An account capability, HTTP failure or delivery receipt is not a document.
   if(action.op==="grant"&&value&&Object.keys(value).every(k=>["scope","owner","settings","scopes","quota"].includes(k)))return false;
   if(value&&Number.isInteger(value.status)&&Object.keys(value).length===1)return false;
   if(action.action==="gmail"&&action.op==="send"&&value?.status>=200&&value.status<300&&
      Object.keys(value).every(k=>["status","data"].includes(k))&&value.data&&
      Object.keys(value.data).every(k=>["id","threadId","labelIds","headers","text"].includes(k))&&
      !value.data.text&&!Object.keys(value.data.headers??{}).length)return false;
   return true;
 }
 if(action.action==="event"&&action.op==="read")return workspaceEvent(events.find(event=>event.inputId===action.id));
 const targets=[action.origin,action.url,result?.url,result?.value?.url,result?.value?.data?.url];
 return targets.some(target=>{
   if(typeof target!=="string")return false;
   try{
     const {hostname,pathname}=new URL(target);
     return /^(?:gmail|mail|drive|docs|sheets|slides|calendar)\.google(?:apis)?\.com$/.test(hostname)||
       hostname==="www.googleapis.com"&&/^\/(?:gmail|drive|docs|sheets|slides|calendar)\//.test(pathname);
   }catch{return false;}
 });
}

// Preserve the outcome of an effect without forwarding provider data.
export function protectedReceipt(result,read,confirmed){
 const status=result?.status??result?.value?.status;
 const code=Number.isInteger(status)&&status>=100&&status<=599?status:undefined;
 if(!read&&confirmed)return {value:{status:code},retained:true,contentWithheld:true};
 return {error:"source_policy",retained:true,status:code,
   ...(!read&&(!code||code>=500||result?.uncertain||result?.value?.uncertain)?{uncertain:true}:{})};
}

export function allowedInference(route,personal,restricted,personalRoutes){
 if(restricted)return route==="cloudflare";
 return !personal||personalRoutes.has(route);
}

export const inferenceSecrets=env=>[env.TELEGRAM_BOT_TOKEN,env.TELEGRAM_WEBHOOK_SECRET,
 env.GEMINI_FREE_KEY,env.DEMO_ADMIN_TOKEN].filter(secret=>typeof secret==="string"&&secret.length>5);

export function protectRequest(body,env){
 const known=inferenceSecrets(env);
 const message=entry=>({...entry,content:protectInference(entry.content,known)});
 if(Array.isArray(body?.messages))return {...body,messages:body.messages.map(message)};
 const parts=entry=>({...entry,parts:entry.parts?.map(part=>typeof part.text==="string"?
   {...part,text:protectInference(part.text,known)}:protectInference(part,known))});
 if(Array.isArray(body?.contents))return {...body,contents:body.contents.map(parts),
   ...(body.systemInstruction?{systemInstruction:parts(body.systemInstruction)}:{})};
 return protectInference(body,known);
}

const secretField=/^(?:authorization|proxyauthorization|cookie|setcookie|password|passphrase|otp|totp|pincode|verificationcode|recoverycodes?|[a-z]*(?:password|apikey|privatekey|access[_ -]?token|refreshtoken|clientsecret|webhooksecret)|credential|credentials|secret|mnemonic|seedphrase|sessionid|signedurl|wsendpoint)$/i;
const secretForm=/(?:-----BEGIN [^-]*(?:PRIVATE KEY|CREDENTIAL)-----[\s\S]*?-----END [^-]+-----|\b(?:gsk_|gh[pousr]_|github_pat_|sk-|AIza|xox[baprs]-)[\w-]{8,}|\b\d{6,}:[\w-]{20,}|\b(?:bearer|basic)\s+[A-Za-z0-9._+/=-]{5,}|otpauth:\/\/[^\s"']+|\b(?:verification[ -]code|one.time[ -]code|otp|password|passphrase|api[ _-]?key|access[ _-]?token|client[ _-]?secret|пароль|код подтверждения|код підтвердження)(?:\s*[:=]\s*|\s+(?:is|это|це)\s+|\s+(?=[0-9]{4,8}\b))[^\s"',;]+|https?:\/\/[^\s"'<>]*[?&](?:token|code|sig|signature|key|x-amz-signature)=[^\s"'<>]*)/giu;

export function protectInference(value,known=[],field=""){
 if(value==null)return value;
 if(secretField.test(field.replace(/[^\p{L}]/gu,"")))return "[redacted]";
 if(typeof value==="string"){
   if(/^\s*[\[{]/.test(value)){
     try{
       const parsed=JSON.parse(value),safe=protectInference(parsed,known);
       if(JSON.stringify(parsed)!==JSON.stringify(safe))return JSON.stringify(safe);
     }catch{}
   }
   let safe=value.replace(secretForm,"[redacted]");
   for(const secret of known)if(typeof secret==="string"&&secret.length>5)safe=safe.replaceAll(secret,"[redacted]");
   return safe;
 }
 if(Array.isArray(value))return value.map(item=>protectInference(item,known));
 if(typeof value!=="object")return value;
 return Object.fromEntries(Object.entries(value).map(([name,item])=>[name,protectInference(item,known,name)]));
}
