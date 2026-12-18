import assert from "node:assert/strict";
import test from "node:test";
import {readDecision} from "../src/decision-protocol.mjs";
import {toolContractInstruction} from "../src/tool-contract.mjs";
import {decode} from "../src/tool-catalog.mjs";

const drive={op:"api",service:"drive"};
const atom={...drive,path:"files?uploadType=multipart&fields=id",upload:true,
 body:{name:"draft.txt",mimeType:"text/plain"},text:"content",contentType:"text/plain"};

test("Drive accepts atomic multipart across Decision Protocol modes, with exact payload and no invented resource ID",()=>{
 const envelope={actions:[{tool:"storage",arguments:atom}],again:true};
 for(const route of ["cloudflare","gemini","groq"])for(const mode of ["native","structured","json"]){
   const response=mode!=="native"?{raw:JSON.stringify(envelope)}:route==="gemini"?
     {data:{candidates:[{content:{parts:[{functionCall:{name:"submit_decision",args:envelope}}]}}]}}:
     {data:{tool_calls:[{name:"submit_decision",arguments:JSON.stringify(envelope)}]}};
   const result=readDecision(mode,route,response);
   assert.deepEqual(result.plan?.actions,[{action:"storage",...atom}],`${route}/${mode}`);
   assert.equal(result.plan.again,true);
 }
 assert.match(toolContractInstruction(),/actual returned data\.id in a subsequent decision/);
 assert.match(toolContractInstruction(),/files\?uploadType=multipart/);
});

test("Drive historical method omission remains a valid complete media request; other adapters retain single-payload contract",()=>{
 const historical={action:"storage",...drive,path:"files/fixture-id?uploadType=media",upload:true,text:"content",contentType:"text/plain"};
 assert.deepEqual(decode(historical).plan?.actions,[historical]);
 const binary={...atom,base64:"Y29udGVudA=="};delete binary.text;
 assert.deepEqual(decode({action:"storage",...binary}).plan?.actions,[{action:"storage",...binary}]);
 for(const invalid of [{...atom,path:"files?uploadType=media"},{...atom,base64:"AA=="},{...atom,body:"metadata"},
   {...atom,service:"b2"},{...atom,upload:false},{...atom,data:{extra:"data"}}]){
   assert.equal(decode({action:"storage",...invalid}).reason,"invalid_action");
 }
});
