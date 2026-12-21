import {argumentType,fields,mandatory,operations,operationRequirements} from "./tool-catalog.mjs";

// Keep field names and operation values in the provider prompt generated from
// the same catalogue used for dispatch validation. Descriptions cover the
// cross-field and service-specific conditions not expressed by a shared schema.
const requiredOps=tool=>Object.entries(operationRequirements[tool]).map(([op,keys])=>
 op+"("+keys.split(" ").join(",")+")").join(" ");
const semantics={
 none:"No operation.",
 pause:"Suppress reactive wakes until the next autonomous wake (optional minutes, default fallbackMs).",
 listen:"Wait for an eligible event or the next autonomous wake (optional minutes, default fallbackMs), whichever comes first.",
 sleep:"Schedule after minutes.",
 history:"Dialogue before sequence, up to 100. Earlier pages use smallest seq.",
 observe:"Timestamped metrics and current scoped cognitiveView if available. Remote data needs a separate read.",
 inventory:"Registered adapters, config IDs and opaque handles.",
 event:"list(before?,limit 1..16) open inputs. Other operations need full id (telegram:123 or external:mail:abc). read(offset?) includes related past Telegram inputs. resolve/cancel close work. cancel may include relatedIds (1..15). resume reactivates held work. defer(afterMs?) sets eligibility only.",
 work:"list(before?) receipts. read(id=actionId,offset?) pages original arguments/results. close(id) retires details.",
 journal:"Public. list(before=slug), read(id), create(id,title,text), edit(id,revision,title/text), delete(id,revision). Lower-case slugs.",
 reply:"event_id is Telegram inputId or update ID. Defaults to a unique pending owner input. chat_id must match.",
 send:"Defaults to owner.",
 remember:"Store text. kind=experience,fact,skill,belief,goal,value,interpretation; sensitivity private/restricted; dimensions 0..1; sourceIds=Experience IDs, times epoch ms.",
 revise:"Change at least one memory field.",
 memory:"search(query?,scope?,limit?), read/inspect(id), remember(text), revise/redact/pin/unpin/link/unlink(id,revision). redact needs text, link/unlink target and type (related/supports/contradicts/derived_from). policy scope minimal/ordinary/deep, dreaming boolean.",
 sql:"Read-only own DB, positional args.",
 experience:"Structured experience. material:true filters out telemetry. before pages by sequence.",
 telegram:"Bot API; files:[{field,type,name,base64}], download body.file_path.",
 fetch:"HTTPS; no credentials.",
 patch:"Replace a unique match in own Agent source and publish. In owner-local placement activation occurs at a safe idle boundary.",
 runtime:"set provided ms or null defaults; mailMs=null disables polling.",
 help:"request(text,url?,session?); status/cancel(id). Async human help.",
 github:"REST relative /path or api:true full path, own repo by default; asUser/renew for user grant.",
 worker:"Agent default. deploy(source), compatible/restore(version), visibility(public), api/account(path). Local Agent takes a bundled module at next idle. active shows selected id and loaded revision. Named remote resources need their own grants. Host changes use owner recovery.",
 config:"list; get/delete(id); set(id,value). Non-secret models route order and wake rules.",
 session:"GitHub session.",
 backup:"Except list requires id; import(archive,fileId?). keys limit restore, encrypted B2 archives.",
 browser:"Except list needs id; go/newTab(url), click(selector), fill(selector,text OR handle,totp?), press(key). Handoff needs present human.",
 gmail:"Dedicated Gmail OAuth inside broker. send/draft(to,subject?,text) OR mimeFile; REST path relative to users/me (messages?maxResults=5 etc). parts/mime(message), attachment(message,attachment OR part), proof(message,origin,kind:link/code,handle for code), fileRead/fileDelete(file), insert/import(mimeFile). message=notification data.id or mail:/external:mail: ID. Parts gives metadata, attachment/mime opaque file. files:[{name,file}] or [{name,type,base64}] only when allowed.",
 storage:"drive or b2. drive api(path relative to v3): atomic create with content via POST files?uploadType=multipart,upload:true,body:{name,mimeType:'text/plain'},text OR base64,contentType:text/plain. Metadata only: POST files,body:{name,mimeType}. To update existing content use PATCH files/FILE_ID?uploadType=media,upload:true,text OR base64; use the actual returned data.id in a subsequent decision. Read GET files/FILE_ID?alt=media,format:text. save(data) managed JSON. b2 api(path:b2_*,data?), save(data,name?), read(name), delete(name,fileId).",
 secret:requiredOps("secret")+". New acquisition needs origin. use returns status only. api with handle reads data. No raw credentials.",
 infisical:"Encrypted records; except list requires name; create/update/restore also id=broker handle. restore replace only same origin.",
 cloudflare:"Delegated account REST path.",
 ackuna:"Signup adapter start, verify, use.",
 api:"HTTPS via origin, profile or handle (default scheme Bearer). body/text/base64 alternatives. capture:{id,field:[keys]} or array stores credential. fields:{name:{handle,totp?}}, form:true. format status/text/base64/JSON, select path.",
 model:"Host admission applies. cloudflare/gemini/groq or profile/origin/handle. Optional provider=subscription: model=list returns models, efforts and eligible sources. Consultation takes model, effort and 1..4 verified direct owner Telegram sourceIds and/or pinned architecture path (offset for pages). Alternatively system + context only with verified clean context."
};

export function toolSignature(tool){
 if(!Object.hasOwn(fields,tool))return "";
 const names=fields[tool];
 const required=new Set(mandatory[tool]?.split(" ")??[]);
 const args=names.split(" ").filter(Boolean).map(name=>{
   const optional=required.has(name)?"":"?";
   if(name==="op"&&operations[tool])return "op"+optional+":"+operations[tool].split(" ").join("|");
   const type=argumentType(tool,name);
   const typeSuffix=type==="s"?"":name==="totp"?"[b]":":"+type;
   return name+typeSuffix+optional;
 });
 return tool+"("+args.join(",")+")";
}

export function toolContractLine(tool){
 const signature=toolSignature(tool);
 return signature?signature+": "+semantics[tool]:"";
}

export function toolContractInstruction(){
 return "Named tool arguments. ? optional subject to operation; omit unused. Type default string, i integer, n number, b or [b] boolean, j JSON value, o object, id string/integer, [] array. fresh:true bypasses reuse for observe, memory search, journal list and supported repository GETs. Other memory and journal reads are live.\n"+
   Object.keys(fields).map(tool=>toolContractLine(tool)).join("\n");
}
