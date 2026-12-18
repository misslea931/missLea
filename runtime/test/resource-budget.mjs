import {test} from "node:test";
import assert from "node:assert/strict";
import {accountCloudflareInference,gemmaNeurons,reserveCloudflareInference} from "../src/inference-budget.mjs";

test("the #91 legacy neuron total and transport-failure estimates do not exhaust the verified Free allowance",()=>{
 const now=Date.UTC(2026,11,18,1);
 const daily={foregroundNeurons:7792};
 for(let i=0;i<34;i++){
   const id="error"+i;
   assert.deepEqual(reserveCloudflareInference(daily,now+i,id,216),{id});
   assert.equal(accountCloudflareInference(daily,now+i,id,{status:503},true).accounting,"unconfirmed");
 }
 assert.equal(daily.foregroundNeuronsLegacy,7792);
 assert.equal(daily.foregroundNeurons,0);
 assert.equal(daily.foregroundNeuronsUnconfirmed,34*216);
 assert.equal(daily.foregroundUnconfirmedCalls,34);
 assert.equal(daily.foregroundNeuronsReserved,0);
 assert.deepEqual(reserveCloudflareInference(daily,now+35,"success",217),{id:"success"});
 assert.equal(accountCloudflareInference(daily,now+35,"success",{usageDetail:{neurons:60.5}},true).neurons,60.5);
 assert.equal(daily.foregroundNeurons,60.5);
 assert.deepEqual(reserveCloudflareInference(daily,now+36,"again",216),{id:"again"});
});

test("Cloudflare accounts fractional reported neurons, derives known-model costs, and respects a provider daily limit",()=>{
 const now=Date.UTC(2026,11,18,1);
 const daily={};
 reserveCloudflareInference(daily,now,"native",200);
 accountCloudflareInference(daily,now,"native",{data:{usage:{prompt_tokens:800,completion_tokens:220}}},true);
 assert.equal(daily.foregroundNeurons,gemmaNeurons(800,220));
 reserveCloudflareInference(daily,now,"other",0);
 accountCloudflareInference(daily,now,"other",{usageDetail:{neurons:12.125}},false);
 assert.equal(daily.foregroundNeurons,gemmaNeurons(800,220)+12.125);
 reserveCloudflareInference(daily,now,"denied",200);
 accountCloudflareInference(daily,now,"denied",{status:429,resource:"provider_daily_neurons"},true);
 assert.equal(daily.foregroundRejectedCalls,1);
 assert.equal(daily.foregroundNeuronsUnconfirmed,0);
 const blocked=reserveCloudflareInference(daily,now+1,"next",200);
 assert.equal(blocked.status,429);
 assert.equal(blocked.retryAt,Date.UTC(2026,11,19));
 assert.equal(blocked.resource,"provider_daily_neurons");
 assert.equal(blocked.budget.limit,10000);
});

test("only outstanding Cloudflare requests temporarily reserve the budget, with late receipts reconciled once",()=>{
 const daily={foregroundNeuronsAccounting:2,foregroundNeurons:9900};
 const now=Date.UTC(2026,11,18,1);
 assert.deepEqual(reserveCloudflareInference(daily,now,"one",200),{id:"one"});
 const blocked=reserveCloudflareInference(daily,now+1,"two",200);
 assert.equal(blocked.status,429);
 assert.equal(blocked.retryAt,now+120_000);
 assert.equal(blocked.resource,"inference_pending");
 assert.deepEqual(reserveCloudflareInference(daily,now+120_000,"two",200),{id:"two"});
 assert.equal(daily.foregroundNeuronsUnconfirmed,200);
 assert.equal(daily.foregroundNeuronsReserved,200);
 assert.equal(accountCloudflareInference(daily,now+120_001,"one",{usageDetail:{neurons:15}},true).neurons,15);
 assert.equal(daily.foregroundNeuronsUnconfirmed,0);
 accountCloudflareInference(daily,now+120_002,"two",{usageDetail:{neurons:85}},true);
 assert.equal(daily.foregroundNeurons,10000);
 assert.equal(accountCloudflareInference(daily,now+120_003,"two",{usageDetail:{neurons:85}},true),undefined);
 assert.equal(reserveCloudflareInference(daily,now+120_004,"three",1).resource,"daily_neurons");
});

test("Dreaming and foreground preserve separate receipts while sharing the verified Free neuron ceiling",()=>{
 const daily={foregroundNeuronsAccounting:2,foregroundNeurons:9950};
 const now=Date.UTC(2026,11,18,1);
 assert.deepEqual(reserveCloudflareInference(daily,now,"dream",60,"dream"),{id:"dream"});
 assert.equal(daily.dreamNeuronsReserved,60);
 assert.equal(daily.foregroundNeuronsReserved,0);
 assert.equal(reserveCloudflareInference(daily,now+1,"foreground",1).resource,"inference_pending");
 assert.equal(accountCloudflareInference(daily,now+2,"dream",{usageDetail:{neurons:50}},true),undefined);
 assert.equal(accountCloudflareInference(daily,now+2,"dream",{usageDetail:{neurons:50}},true,"dream").neurons,50);
 assert.equal(daily.foregroundNeurons,9950);
 assert.equal(daily.dreamNeurons,50);
 assert.equal(daily.dreamNeuronsReserved,0);
 assert.equal(reserveCloudflareInference(daily,now+3,"foreground",1).resource,"daily_neurons");
});

test("format probes contribute their confirmed spend to the same Free account ceiling",()=>{
 const daily={foregroundNeuronsAccounting:2,foregroundNeurons:9700,dreamNeurons:200};
 const now=Date.UTC(2026,11,18,1);
 assert.deepEqual(reserveCloudflareInference(daily,now,"probe",110,"probe"),{id:"probe"});
 assert.equal(daily.probeNeuronsReserved,110);
 assert.equal(accountCloudflareInference(daily,now+1,"probe",{usageDetail:{neurons:100}},true,"probe").neurons,100);
 assert.equal(daily.probeNeurons,100);
 assert.equal(daily.foregroundNeurons,9700);
 assert.equal(daily.dreamNeurons,200);
 assert.equal(reserveCloudflareInference(daily,now+2,"foreground",1).resource,"daily_neurons");
});
