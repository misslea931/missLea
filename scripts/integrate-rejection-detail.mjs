// Offline source integration only. Never deploys or changes a running instance.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const files=[];
function prepare(name,expected,addition,needle,replacement){
 const path=fileURLToPath(new URL('../runtime/src/'+name,import.meta.url));
 const original=readFileSync(path,'utf8');
 const source=original.replaceAll('\r\n','\n');
 const bytes=Buffer.from(source);
 const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(hash,expected,'Unexpected source revision: '+name);
 assert.equal(source.split(needle).length,2,'Expected one integration point: '+name);
 const updated=addition+'\n'+source.replace(needle,()=>replacement);
 files.push({path,original,updated:original.includes('\r\n')?updated.replaceAll('\n','\r\n'):updated});
}
prepare('agent.mjs','903a17bf685c5a23daf3ba039efbced8a9fd23a4',
 'import {rejectionDetail} from "./rejection-detail.mjs";',
 'await journal(io,"decision_rejected",{...request,reason:repair.reason,status:"rejected"});',
 'await journal(io,"decision_rejected",{...request,reason:repair.reason,status:"rejected",...rejectionDetail(decision)});');
prepare('experience.mjs','28ad5960494aa0e23e8767960f9319f5e1150bda',
 'import {safeRejectionDetail} from "./rejection-detail.mjs";',
 ' const detail={...compact};',
 ` if(kind==="decision_rejected"){
   if(codes.has(data.reason))compact.reason=data.reason;
   if(data.reason==="invalid_action")Object.assign(compact,safeRejectionDetail(data));
 }
 const detail={...compact};`);
for(const file of files)assert.equal(readFileSync(file.path,'utf8'),file.original);
if(process.argv.length===2){
 console.log('Both source revisions and integration points verified. Pass --apply to edit the checkout.');
}else{
 assert.deepEqual(process.argv.slice(2),['--apply']);
 for(const file of files)writeFileSync(file.path,file.updated);
 console.log('Updated checkout only. Inspect git diff and run the runtime tests before committing.');
}
