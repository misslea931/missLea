import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {selectPage} from "../src/read-interface.mjs";
import {runJournal,validJournalAction} from "../src/journal.mjs";
import {collectEvidence,proposalPrompt,parseSelection} from "../src/dream-policy.mjs";
import {readDecision} from "../src/decision-protocol.mjs";
import {workReceipt,buildContext} from "../src/context-builder.mjs";
import {fields} from "../src/tool-catalog.mjs";
import {metrics} from "../src/observatory.mjs";
import {protectedReceipt,workspaceTool} from "../src/inference-policy.mjs";
import {subscriptionEvidence} from "../src/astra-route.mjs";

test("SQL pages expose exact continuation and preserve unproven provenance",async t=>{
 const db=new DatabaseSync(":memory:");t.after(()=>db.close());
 db.exec("CREATE TABLE inventory(n INTEGER);WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<103) INSERT INTO inventory SELECT n FROM seq;");
 const adapter={prepare:q=>({bind:(...args)=>({all:async()=>({results:db.prepare(q).all(...args)})})})};
 const statement="SELECT n FROM inventory WHERE n>? ORDER BY n"+" ".repeat(6000);
 const seen=[];
 let offset=0;
 do{
   const page=await selectPage(adapter,statement,[0],offset);
   assert.equal(page.privateContext,true);
   seen.push(...page.rows.map(r=>r.n));
   offset=page.nextOffset;
 }while(offset!==null);
 assert.deepEqual(seen,Array.from({length:103},(_,i)=>i+1));
 assert.equal((await selectPage(adapter,"SELECT 1 + ? AS n",[2])).privateContext,false);
 assert.equal((await selectPage(adapter,"SELECT 1; DELETE FROM inventory")).error,"read_only_select");
 assert.equal((await selectPage(adapter,"DELETE FROM inventory")).error,"read_only_select");
});

test("Journal IDs and bodies are reversible, with exact blob and revision checks",async()=>{
 const id="\u041b\u0435\u044f / #?% \u{1f319}".repeat(12),text="x".repeat(510000);
 const destination={repo:"fixture/test",branch:"my/entries",file:"data/feed.json",home:"https://example.org/"};
 const command={action:"journal",op:"create",destination,id,title:"T".repeat(205),text};
 let manifest={version:1,entries:[]},puts=0;
 const call=async ({method,path,body})=>{
   const sha="a".repeat(40);
   if(method==="PUT"){
     assert.equal(body.sha,sha);assert.equal(body.branch,destination.branch);
     manifest=JSON.parse(Buffer.from(body.content,"base64").toString("utf8"));
     puts++;return {value:{status:200,data:"b".repeat(40)}};
   }
   if(path==="/repos/fixture/test/git/blobs/"+sha)
     return {value:{status:200,data:{sha,encoding:"base64",content:Buffer.from(JSON.stringify(manifest)).toString("base64")}}};
   assert.equal(path,"/repos/fixture/test/contents/data/feed.json?ref=my%2Fentries");
   return {value:{status:200,data:{sha,encoding:"none"}}};
 };
 const created=await runJournal(call,command);
 assert.equal(decodeURIComponent(created.url.split("#entry-")[1]),id);
 assert.equal((await runJournal(call,{action:"journal",op:"read",id,destination})).entry.text,text);
 assert.equal((await runJournal(call,{...command,op:"edit",revision:2,text:"wrong version"})).error,"journal_conflict");
 assert.equal(puts,1);
 assert.equal(validJournalAction({...command,id:"bad\nid"}),false);
});

test("Dreaming can retain short, long, own and operational evidence without prescribing value",()=>{
 const at=Date.now();
 const items=[
   {kind:"input_accepted",origin:"owner",source_ref:"a"},
   {kind:"input_accepted",origin:"owner",source_ref:"b"},
   {kind:"telegram_delivery",source_ref:"c",detail:JSON.stringify({mode:"reply",status:"confirmed",messageId:10})},
   {kind:"action_result",origin:"agent_action",compact:JSON.stringify({action:"fetch",status:"confirmed"})}
 ].map((item,i)=>({...item,id:"s"+i,sequence:i+1,at}));
 const {rows}=collectEvidence(items,{a:{role:"owner",text:"OK"},b:{role:"owner",text:"/".repeat(8000)},c:{role:"lea",text:"My own words"}});
 assert.equal(rows.length,4);
 assert.ok(proposalPrompt(rows).context.includes("My own words"));
 assert.deepEqual(parseSelection(JSON.stringify({keep:rows.map(r=>r.id)}),rows),rows.map(r=>r.id));
 assert.equal(parseSelection('{"keep":["forged"]}',rows),null);
});

test("Subscription accepts only the current envelope and explicit send recipients",()=>{
 const read=p=>readDecision("json","subscription",{raw:JSON.stringify(p)});
 assert.equal(read({send:"hello"}).reason,"decision_schema");
 assert.equal(read({actions:[{tool:"send",arguments:{text:"test"}}]}).issue.path,"actions[0].arguments.chat_id");
 const action={tool:"send",arguments:{text:"hello",chat_id:"owner",preview:true}};
 assert.equal(read({actions:[action]}).plan.actions[0].preview,true);
 assert.equal(read({actions:[{tool:"runtime",arguments:{op:"set",suspend:true}}]}).plan.actions[0].suspend,true);
 for(const key of Object.keys(fields))assert.equal(metrics({[key]:1})[key],1);
});

test("Mail receipts are separable from protected content and label their recipient",()=>{
 const action={action:"gmail",op:"send",text:"hello",to:"self@example.test"};
 const result={value:{status:200,data:{id:"msg"}}};
 assert.equal(workspaceTool(action,[],result),false);
 assert.equal(workspaceTool(action,[],{value:{status:200,data:{text:"incoming"}}}),true);
 const receipt=protectedReceipt({value:{status:201,data:{text:"private"}}},false,true);
 assert.deepEqual(receipt,{value:{status:201},retained:true,contentWithheld:true});
 assert.equal(workReceipt({},action,receipt,true).delivered.recipient,action.to);
 assert.equal(workReceipt({},action,protectedReceipt({value:{status:502}},false,false),false).state,"uncertain");
 assert.equal(workReceipt({},action,result,true).delivered.recipient,action.to);
 assert.equal(workReceipt({},action,{value:{status:503}},false).delivered,undefined);
});

test("A pinned public resource can be read beyond the first megabyte",async()=>{
 const path="docs/new reference.md",sha="a".repeat(40),value="a".repeat(1050000)+"\u{1f319}";
 const page=await subscriptionEvidence({path,offset:1050000},[],1,sha,async url=>{
   assert.ok(url.endsWith(sha+"/docs/new%20reference.md"));
   return new Response(value);
 });
 assert.equal(JSON.parse(page.context).architecture.text,"\u{1f319}");
 assert.equal(page.sourceReceipt.architecture.nextOffset,null);
});

test("Packing respects both smaller and larger advertised capacities",()=>{
 const input={job:{sequence:2},iteration:1,events:[],decisions:[],receipts:[],history:[],memories:[],system:"test"};
 for(const contextBytes of [6000,98000]){
   const result=buildContext({...input,candidate:{provider:"subscription",contextBytes}});
   assert.equal(result.maxRequestBytes,contextBytes);
   assert.ok(result.inputBytes<=contextBytes);
 }
});
