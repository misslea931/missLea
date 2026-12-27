// Sandbox only: break the cycle without duplicating any schema definitions.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const file=name=>new URL('../runtime/src/'+name,import.meta.url);
const read=name=>readFileSync(file(name),'utf8').replaceAll('\r\n','\n');
const experience=read('experience.mjs');
const memory=read('living-memory.mjs');
const start=experience.indexOf('export async function maintainExperience(');
const end=experience.indexOf('\n}',start)+2;
assert.ok(start>0&&end>start);
const maintenance=experience.slice(start,end);
assert.ok(maintenance.endsWith('await db.batch([compacted,db.prepare("UPDATE experience_meta SET compacted=compacted+changes() WHERE id=1"),\n   expired,db.prepare("UPDATE experience_meta SET expired=expired+changes() WHERE id=1")]);\n}'));
const original='import {maintainExperience} from "./experience.mjs";';
assert.equal(memory.split(original).length,2);
const shared='"./experience-maintenance.mjs";';
writeFileSync(file('experience-maintenance.mjs'),maintenance+'\n',{flag:'wx'});
writeFileSync(file('experience.mjs'),experience.slice(0,start)+'export {maintainExperience} from '+shared+experience.slice(end));
writeFileSync(file('living-memory.mjs'),memory.replace(original,'import {maintainExperience} from '+shared));
