import {argumentType,fields,mandatory,operations} from "./tool-catalog.mjs";

// Keep field names and operation values in the provider prompt generated from
// the same catalogue used for dispatch validation. Descriptions cover the
// cross-field and service-specific conditions not expressed by a shared schema.
const semantics={
 none:"No operation.",
 pause:"Stop scheduled wakes.",
 listen:"Wait for eligible events.",
 sleep:"Schedule after minutes.",
 history:"Dialogue, before=sequence cursor.",
 observe:"Life Observatory metrics with their observation time; fresh:true refreshes metrics. The separate current cognitiveView, when available, contains local scoped observations. Remote service data requires its own tool read.",
 inventory:"Discover registered adapters, config IDs and opaque handles. A registered adapter does not establish a current grant or service health.",
 event:"list(beforeOrdinal?,limit<=16?) open work with previews; use full inputId (telegram:123 or external:mail:abc). resolve/cancel close explicitly; cancel relatedIds (<=15 other explicitly chosen inputs) atomically; resume schedules held work; defer(afterMs?); read(offset?) can inspect related past Telegram inputs.",
 work:"list(before?); read/close(id=actionId, read offset?). nextOffset pages details.",
 journal:"list(beforeSlug?), read(id), create(id,title,text), edit(id,revision,title/text), delete(id,revision). Public lower-case slug writing.",
 reply:"event_id=known Telegram inputId/update ID, chat_id must match.",
 send:"Defaults to owner.",
 remember:"Store text. kind=experience,fact,skill,belief,goal,value,interpretation; sensitivity private/restricted; dimensions 0..1; sourceIds=Experience IDs, times epoch ms.",
 revise:"Change at least one memory field.",
 memory:"read/inspect require id; remember text; revisions/redact/pin/unpin/link/unlink require id+revision; redact text; link/unlink target+type (related/supports/contradicts/derived_from). scope minimal/ordinary/deep.",
 sql:"Read-only own DB, positional args.",
 experience:"Recent structured experience; filter by id/wake/kind or material:true for recorded material events; before cursor. Unfiltered reads include execution telemetry.",
 telegram:"Bot API; files:[{field,type,name,base64}], download body.file_path.",
 fetch:"HTTPS; no credentials.",
 patch:"Replace a unique match in own Agent source and publish. In owner-local placement activation occurs at a safe idle boundary.",
 runtime:"set provided ms or null defaults; mailMs=null disables polling.",
 help:"request(text,url?,session?); status/cancel(id). Async human help.",
 github:"REST relative /path or api:true full path, own repo by default; asUser/renew for user grant.",
 worker:"Own Agent by default. deploy(source), compatible/restore(version), visibility(public), api/account(path). Owner-local Agent deploy accepts a bundled module and activates at safe idle; active distinguishes selected and loaded revisions. Named remote resources use their own grants. Host changes use owner recovery.",
 config:"list; get/delete(id); set(id,value). Non-secret models route order and wake rules.",
 session:"GitHub session.",
 backup:"Except list requires id; import(archive,fileId?). keys limit restore, encrypted B2 archives.",
 browser:"Except list needs id; go/newTab(url), click(selector), fill(selector,text OR handle,totp?), press(key). Handoff needs present human.",
 gmail:"Dedicated Gmail OAuth inside broker. send/draft(to,subject?,text) OR mimeFile; REST path relative to users/me (messages?maxResults=5 etc). parts/mime(message), attachment(message,attachment OR part), proof(message,origin,kind:link/code,handle for code), fileRead/fileDelete(file), insert/import(mimeFile). message=notification data.id or mail:/external:mail: ID. Parts gives metadata, attachment/mime opaque file. files:[{name,file}] or [{name,type,base64}] only when allowed.",
 storage:"drive or b2. drive api(path relative to v3): atomic create with content via POST files?uploadType=multipart,upload:true,body:{name,mimeType:'text/plain'},text OR base64,contentType:text/plain. Metadata only: POST files,body:{name,mimeType}. To update existing content use PATCH files/FILE_ID?uploadType=media,upload:true,text OR base64; use the actual returned data.id in a subsequent decision. Read GET files/FILE_ID?alt=media,format:text. save(data) managed JSON. b2 api(path:b2_*,data?), save(data,name?), read(name), delete(name,fileId).",
 secret:"Except list needs id; generate(origin), promote(candidate), acquire(path,field), use/revoke(path). Origin-bound handles; no raw value.",
 infisical:"Encrypted records; except list requires name; create/update/restore also id=broker handle. restore replace only same origin.",
 cloudflare:"Delegated account REST path.",
 ackuna:"Signup adapter start, verify, use.",
 api:"Requires origin OR profile OR handle; HTTPS, body/text/base64 alternatives. capture:{id,field:[keys]} or array stores credential; fields:{name:{handle,totp?}}; form:true. format status/text/base64/JSON; select path.",
 model:"provider cloudflare/gemini/groq OR profile/origin/handle; host admission applies. Optional local provider=subscription: model=list discovers model/effort choices and admitted sources. model + effort + sourceIds (verified direct owner Telegram IDs from the catalog or retained history) and/or path (pinned public architecture source, offset for pages) requests analysis of exact eligible material. system + context is accepted only with verified clean context. Consultations can be combined in your decisions."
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
 return "Named tool arguments. ? optional subject to operation; omit unused. Type default string, i integer, n number, b or [b] boolean, j JSON value, o object, id string/integer, [] array. fresh:true refreshes supported reads.\n"+
   Object.keys(fields).map(tool=>toolContractLine(tool)).join("\n");
}
