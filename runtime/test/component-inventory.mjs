import test from 'node:test';
import assert from 'node:assert/strict';
import {componentInventory} from '../local-runtime/component-inventory.mjs';

const a = 'a'.repeat(64), b = 'b'.repeat(64);

test('absence, history and release labels cannot establish loaded behavior', () => {
  const report = componentInventory({release:'a'.repeat(40),components:{agent:{observed:a,selected:a,packaged:a,history:[a],behaviorTest:{revision:a,result:'pass'}}}});
  assert.equal(report.components.agent.loaded,null);
  assert.equal(report.components.agent.behavior,'unknown');
  assert.equal(report.components.agent.selectedVsLoaded,'unknown');
  assert.equal(report.archiveCompatibility,'unknown');
});

test('selection, packaging and behavior are independent', () => {
  const report = componentInventory({components:{agent:{selected:b,loaded:a,packaged:a,behaviorTest:{revision:b,result:'pass'}},host:{loaded:b,behaviorTest:{revision:b,result:'fail'}}}});
  assert.equal(report.components.agent.selectedVsLoaded,'different');
  assert.equal(report.components.agent.packagedVsLoaded,'match');
  assert.equal(report.components.agent.behavior,'unknown');
  assert.equal(report.components.host.behavior,'fail');
});

test('adapter evidence does not transfer across routes', () => {
  const report = componentInventory({components:{subscriptionAdapter:{loaded:a,behaviorTest:{revision:a,result:'pass'}},apiAdapter:{loaded:a}}});
  assert.equal(report.components.subscriptionAdapter.behavior,'pass');
  assert.equal(report.components.apiAdapter.behavior,'unknown');
});

test('archive compatibility requires evidence for the directional pair', () => {
  const components = {archiveWriter:{loaded:a},archiveReader:{loaded:b}};
  const check = (writer,reader,result) => componentInventory({components,archiveTest:{writer,reader,result}}).archiveCompatibility;
  assert.equal(check(a,b,'pass'),'pass');
  assert.equal(check(b,a,'pass'),'unknown');
  assert.equal(check(a,b,'fail'),'fail');
  assert.equal(check(a,b,true),'unknown');
});

test('projection omits arbitrary metadata and does not mutate evidence', () => {
  const marker = 'privateFixtureMarker';
  const input = {settings:marker,components:{agent:{loaded:marker,selected:[a],behaviorTest:{result:marker}},extra:marker}};
  const before = structuredClone(input);
  const report = componentInventory(input);
  assert.deepEqual(input,before);
  assert.ok(!JSON.stringify(report).includes(marker));
  assert.equal(report.components.agent.selected,null);
  assert.deepEqual(componentInventory(null),componentInventory());
});
