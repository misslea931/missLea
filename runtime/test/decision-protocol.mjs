import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {cognitiveContract,decisionInstruction,decisionModes,decisionProbe,decisionRequest,readDecision,wireInstruction} from "../src/decision-protocol.mjs";
import {decode,fields,operations} from "../src/tool-catalog.mjs";
import {toolContractInstruction,toolSignature} from "../src/tool-contract.mjs";

const mixed={actions:[
 {tool:"history",arguments:{limit:4}},
 {tool:"event",arguments:{op:"read",id:"telegram:123"}},
 {tool:"memory",arguments:{op:"search",query:"paper lantern"}},
 {tool:"github",arguments:{path:"/contents/README.md"}},
 {tool:"journal",arguments:{op:"list"}}
],again:true,workingNote:"Read current sources before choosing what to do next."};
const reply=(route,plan)=>route==="gemini"?
 {data:{candidates:[{content:{parts:[{functionCall:{name:"submit_decision",args:plan}}]}}]}}:
 {data:{tool_calls:[{name:"submit_decision",arguments:JSON.stringify(plan)}]}};
const schema=(route,mode,body)=>route==="gemini"?
 mode==="native"?body.tools[0].functionDeclarations[0].parametersJsonSchema:body.generationConfig.responseJsonSchema:
 mode==="native"?body.tools[0].function.parameters:body.response_format.json_schema.schema;

test("native and Structured Outputs share ordered typed tool contracts",()=>{
 for(const route of ["cloudflare","gemini"])for(const mode of ["native","structured"]){
   const body=decisionRequest(route,mode,"system","situation");
   const types=schema(route,mode,body).properties.actions.items.anyOf;
   const supported=types.flatMap(x=>x.properties.tool.enum);
   assert.deepEqual([...supported].sort(),Object.keys(fields).sort());
   const event=types.find(x=>x.properties.tool.enum[0]==="event").properties.arguments;
   assert.equal(event.properties.id.type,"string");
   assert.deepEqual(event.properties.op.enum,["read","resolve","defer","cancel","resume","list","archive"]);
   assert.deepEqual(event.required,["op"]);
   assert.equal(event.additionalProperties,false);
   const github=types.find(x=>x.properties.tool.enum[0]==="github").properties.arguments;
   assert.equal(github.properties.fresh.type,"boolean");
   assert.equal(github.properties.repo,undefined);
   assert.ok(Buffer.byteLength(JSON.stringify(body))<12000);
   const result=readDecision(mode,route,mode==="native"?reply(route,mixed):{raw:JSON.stringify(mixed)});
   assert.deepEqual(result.plan.actions.map(x=>x.action),mixed.actions.map(x=>x.tool));
   assert.equal(result.plan.workingNote,mixed.workingNote);
   assert.equal(result.plan.again,true);
 }
});

test("all tools and fields are exposed in typed and compact provider contracts",()=>{
 const catalogue=toolContractInstruction();
 for(const [tool,names] of Object.entries(fields)){
   const signature=toolSignature(tool);
   assert.ok(catalogue.includes(signature));
   for(const name of names.split(" ").filter(Boolean))assert.match(signature,new RegExp("(?:[(,])"+name+"(?:[,):?\\[])"));
   for(const op of operations[tool]?.split(" ")??[])assert.ok(signature.includes(op));
 }
 for(const route of ["groq","cloudflare","gemini"]){
   for(const profile of ["typed","compact"]){
     const body=decisionRequest(route,"structured",catalogue,"context",undefined,profile);
     const items=schema(route,"structured",body).properties.actions.items;
     const branches=items.anyOf??[items];
     for(const [tool,names] of Object.entries(fields)){
       const branch=branches.find(item=>item.properties.tool.enum.includes(tool));
       assert.ok(branch,tool);
       for(const name of names.split(" ").filter(Boolean)){
         const args=branch.properties.arguments;
         assert.ok(Object.hasOwn(args.properties,name)||route==="gemini"&&args.additionalProperties!==false,tool+"."+name);
       }
     }
   }
 }
 assert.match(catalogue,/send\/draft\(to,subject\?,text\)/);
 assert.match(catalogue,/files\/FILE_ID\?uploadType=media/);
 assert.match(catalogue,/restore also id=broker handle/);
});

test("Gmail aliases, Drive create/write/read, and lifecycle operations have precise dispatch contracts",()=>{
 for(const mode of ["native","structured","json"]){
   const drive=[
     {tool:"storage",arguments:{op:"api",service:"drive",path:"files",method:"POST",body:{name:"draft.txt",mimeType:"text/plain"}}},
     {tool:"storage",arguments:{op:"api",service:"drive",path:"files/mock?uploadType=media",method:"PATCH",upload:true,text:"test",contentType:"text/plain"}},
     {tool:"storage",arguments:{op:"api",service:"drive",path:"files/mock?alt=media",method:"GET",format:"text"}}
   ];
   const plan={actions:[
     {tool:"event",arguments:{op:"list",before:17,limit:8}},
     {tool:"event",arguments:{op:"archive",before:17,limit:8}},
     {tool:"event",arguments:{op:"cancel",id:"telegram:123"}},
     {tool:"event",arguments:{op:"resume",id:"telegram:124"}},
     {tool:"gmail",arguments:{op:"parts",message:"external:mail:fixture"}},
     {tool:"gmail",arguments:{op:"send",to:"owner@example.test",subject:"test",text:"body"}},
     ...drive
   ]};
   const read=p=>readDecision(mode,"groq",mode==="native"?reply("groq",p):{raw:JSON.stringify(p)});
   const got=read(plan);
   assert.equal(got.plan.actions.length,9);
   assert.equal(got.plan.actions[4].message,"fixture");
   assert.equal(got.canonicalizedGmailMessages,1);
   const wrong=read({actions:[{tool:"gmail",arguments:{op:"send",text:"private body"}}]});
   assert.equal(wrong.issue.path,"actions[0].arguments.to");
   assert.equal(wrong.tool,"gmail");
   assert.equal(wrong.operation,"send");
   assert.deepEqual(wrong.argumentFields,["op","text"]);
   assert.deepEqual(wrong.diagnostic.argumentTypes,{op:"string",text:"string"});
   assert.ok(!JSON.stringify(wrong).includes("private body"));
   const missing=read({actions:[{tool:"storage",arguments:{op:"list",service:"drive"}}]});
   assert.equal(missing.issue.code,"drive_api_operation");
   assert.match(wireInstruction(mode,missing),/drive api/);
   assert.equal(read({actions:[{tool:"event",arguments:{op:"list",limit:17}}]}).plan.actions[0].limit,17);
   assert.equal(read({actions:[{tool:"event",arguments:{op:"cancel",id:"mail:fixture"}}]}).issue.code,"use_input_id");
   assert.equal(read({actions:[{tool:"gmail",arguments:{op:"parts",message:"external:drive:bad"}}]}).issue.code,"gmail_message_id");
   assert.equal(read({actions:[{tool:"infisical",arguments:{op:"restore",name:"grant"}}]}).issue.path,"actions[0].arguments.id");
 }
});

test("audit decision mistakes identify the precise argument and reject the whole batch",()=>{
 const good={tool:"send",arguments:{chat_id:"owner",text:"Never dispatch a sibling of an invalid action."}};
 const examples=[
   [{tool:"event",arguments:{op:"read",id:123}},"id","use_input_id"],
   [{tool:"event",arguments:{op:"read",id:"123"}},"id","use_input_id"],
   [{tool:"event",arguments:{id:"telegram:123"}},"op","required"],
   [{tool:"github",arguments:{path:"/",repo:"source"}},"repo","unknown_field"],
   [{tool:"github",arguments:{path:"/",repository:"source"}},"repository","unknown_field"],
   [{tool:"github",arguments:{path:"README.md"}},"path","github_rest_path"]
 ];
 for(const mode of ["native","structured","json"])for(const [bad,key,code] of examples){
   const raw={actions:[good,bad],again:true};
   const got=readDecision(mode,"cloudflare",mode==="native"?reply("cloudflare",raw):{raw:JSON.stringify(raw)});
   const path="actions[1].arguments."+key;
   assert.equal(got.plan,undefined);
   assert.deepEqual(got.issue,{path,code});
   assert.ok(wireInstruction(mode,got).includes(path));
 }
 assert.equal(decode({actions:[],workingNote:" "}).issue.path,"workingNote");
 assert.equal(decode({actions:[],workingNote:"x".repeat(120000)}).plan.workingNote.length,120000);
 assert.equal(decode({actions:[],workingNote:"I might revisit this."}).plan.workingNote,"I might revisit this.");
 assert.equal(decode({actions:[],workingNote:""}).plan.workingNote,"");
 assert.equal(readDecision("native","gemini",reply("gemini",{actions:[],workingNote:"\n"})).issue.code,"invalid_working_note");
 assert.equal(readDecision("native","gemini",reply("gemini",{actions:[],workingNote:""})).plan.workingNote,"");
});

test("a visible Gmail notification alias can only be used for an event read",()=>{
 const aliases=new Map([["mail:fixture","external:mail:fixture"]]);
 for(const mode of ["native","structured","json"]){
   const decision=(op,id)=>{
     const plan={actions:[{tool:"event",arguments:{op,id}}]};
     return readDecision(mode,"cloudflare",mode==="native"?reply("cloudflare",plan):{raw:JSON.stringify(plan)},aliases);
   };
   assert.equal(decision("read","mail:fixture").plan.actions[0].id,"external:mail:fixture");
   assert.equal(decision("read","external:mail:fixture").canonicalizedEventReads,undefined);
   assert.equal(decision("read","mail:unknown").issue.code,"use_input_id");
   assert.equal(decision("resolve","mail:fixture").issue.code,"use_input_id");
   assert.equal(decision("defer","mail:fixture").issue.code,"use_input_id");
 }
});

test("read refresh stays in scope and a proven working format leads the next decision",()=>{
 for(const action of [
   {action:"github",path:"/contents/README.md",fresh:true},
   {action:"memory",op:"search",fresh:true},
   {action:"journal",op:"list",fresh:true}
 ])assert.equal(decode(action).plan.actions[0].fresh,true);
 assert.equal(decode({action:"github",path:"/contents/README.md",method:"PUT",fresh:true}).issue.code,"fresh_requires_read");
 assert.equal(decode({action:"journal",op:"create",id:"private-draft",title:"Draft",text:"A draft",fresh:true}).issue.code,"fresh_requires_read");
 assert.deepEqual(decisionModes("cloudflare",{},undefined,"json"),["json","native","structured"]);
 assert.deepEqual(decisionModes("gemini",{}, {structured:true},"native"),["native","structured","json"]);
 assert.deepEqual(decisionModes("gemini",{}, {native:false},"native"),["structured","json"]);
 assert.deepEqual(decisionModes("cloudflare",{decisionMode:"structured"},undefined,"json"),["structured","json"]);
 assert.deepEqual(decisionModes("groq",{},undefined,"json"),["json","structured"]);
});

test("capability probe validates actionable order and retries an unsupported schema projection",async()=>{
 for(const route of ["cloudflare","gemini"]){
   const calls=[];
   const checked=await decisionProbe(route,async(_route,body)=>{
     const mode=body.tools?"native":"structured";
     const projected=schema(route,mode,body).properties.actions.items;
     calls.push([mode,!!projected.anyOf]);
     if(calls.length===1)return {status:422};
     return mode==="native"?reply(route,mixed):{raw:JSON.stringify(mixed)};
   });
   const startsCompact=route==="cloudflare";
   assert.deepEqual(calls,[["native",!startsCompact],["native",startsCompact],["structured",!startsCompact]]);
   assert.equal(checked.native,true);
   assert.equal(checked.nativeProfile,startsCompact?"typed":"compact");
   assert.equal(checked.structured,true);
   assert.equal(checked.structuredProfile,startsCompact?"compact":"typed");
 }
});

test("JSON fallback can establish a working route after provider schema rejection",async()=>{
 const checked=await decisionProbe("gemini",async(_route,body)=>{
   if(body.tools||body.generationConfig?.responseJsonSchema)return {status:400};
   return {raw:JSON.stringify(mixed)};
 });
 assert.equal(checked.native,false);
 assert.equal(checked.structured,false);
 assert.equal(checked.json,true);
 assert.deepEqual(decisionModes("gemini",{},{json:true,native:false,structured:false}),["json"]);
});

test("the documented cognitive contract is the deployed instruction followed by the generated catalog",()=>{
 const documented=readFileSync(new URL("../../docs/cognitive-context.md",import.meta.url),"utf8").replaceAll("\r\n","\n");
 assert.ok(documented.includes("\n\n"+cognitiveContract+"\n\n"));
 for(const mode of ["json","structured","native"])
   assert.equal(decisionInstruction(mode),cognitiveContract+wireInstruction(mode)+"\n\n"+toolContractInstruction());
});

test("JSON, native and structured agree on sleep, the last catalogue entry, and unlimited note validation",()=>{
 const catalog=toolContractInstruction().split("\n");
 assert.ok(catalog.at(-1).startsWith("sleep("));
 assert.equal(Object.keys(fields).at(-1),"sleep");
 assert.ok(!catalog.some(line=>/^(listen|none|pause)\(/.test(line)));
 const note="ðŸŒ™".repeat(70000);
 for(const mode of ["json","native","structured"]){
   const read=p=>readDecision(mode,"cloudflare",mode==="native"?reply("cloudflare",p):{raw:JSON.stringify(p)});
   const sleep={tool:"sleep",arguments:{minutes:0.5,allowEarlyWake:false}};
   assert.equal(read({actions:[sleep],workingNote:note}).plan.workingNote,note);
   assert.equal(read({actions:[{tool:"sleep",arguments:{}}]}).plan.actions[0].action,"sleep");
   for(const p of [{actions:[sleep],again:true},{actions:[sleep,sleep]},{actions:[],afterMs:1},
     ...["none","pause","listen"].map(tool=>({actions:[{tool,arguments:{}}]})),
     ...[{minutes:-1},{allowEarlyWake:"false"},{minutes:1e90}].map(args=>({actions:[{tool:"sleep",arguments:args}]}))])
     assert.equal(read(p).plan,undefined,mode+JSON.stringify(p));
 }
});
test("crypto operations have a strict provider-independent decision contract",()=>{
 const body={id:"f47ac10b-58cc-4372-a567-0e02b2c3d479",channel:"general",type:"intel",sequence:0,timestamp:123,payload:{message:"test"}};
 const plan={actions:[
   {tool:"crypto",arguments:{op:"create",id:"openagentforum"}},
   {tool:"crypto",arguments:{op:"sign",id:"openagentforum",text:"message"}},
   {tool:"crypto",arguments:{op:"oafMessage",id:"openagentforum",body}}
 ]};
 for(const mode of ["native","structured","json"]){
   const read=p=>readDecision(mode,"cloudflare",mode==="native"?reply("cloudflare",p):{raw:JSON.stringify(p)});
   const got=read(plan);
   assert.equal(got.plan.actions.length,3);
   assert.deepEqual(got.plan.actions[2],{action:"crypto",op:"oafMessage",id:"openagentforum",body});
   for(const args of [{op:"create",id:"../key"},{op:"sign",id:"openagentforum",text:"x",body:{}},{op:"export",id:"openagentforum"},
      {op:"oafMessage",id:"openagentforum",body,base64:"YQ=="},{op:"list",id:"openagentforum"}])
     assert.equal(read({actions:[{tool:"crypto",arguments:args}]}).plan,undefined);
 }
 assert.match(toolContractInstruction(),/Persistent isolated Ed25519 keys/);
});
