import test from 'node:test';
import assert from 'node:assert/strict';
import {decode} from '../src/tool-catalog.mjs';
import {rejectionDetail} from '../src/rejection-detail.mjs';

test('a rejected batch exposes only schema vocabulary',()=>{
 const bad=decode({actions:[{action:'inventory'},{action:'journal',op:'delete',id:'private-fixture'}]},{wire:true});
 assert.equal(bad.reason,'invalid_action');
 assert.equal(bad.plan,undefined);
 assert.deepEqual(rejectionDetail(bad),{issueCode:'required',rejectedTool:'journal',rejectedOperation:'delete',rejectedIndex:1,rejectedField:'revision'});
});
test('unknown keys and forged diagnostics cannot supply journal text',()=>{
 const secret='privateFixture';
 const bad=decode({actions:[{action:'reply',text:secret,[secret]:secret}]});
 assert.equal(bad.reason,'invalid_action');
 assert.equal(rejectionDetail(bad).issueCode,'unknown_field');
 assert.ok(!JSON.stringify(rejectionDetail(bad)).includes(secret));
 assert.deepEqual(rejectionDetail({tool:'reply',operation:secret,issue:{code:'required',path:secret}}),{issueCode:'required',rejectedTool:'reply'});
 assert.deepEqual(rejectionDetail({tool:'constructor',issue:{code:'required',path:'id'}}),{issueCode:'required'});
 assert.deepEqual(rejectionDetail({issue:{code:secret}}),{});
});
