import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {Biography,hash} from '../../local-runtime/uam/engine/bio.mjs';
import {attachArchive} from '../../local-runtime/uam/service/archive.mjs';

// Exercise the real archive schema and import checks without any owner data.
export function syntheticArchive(wake=1){
  const dir=mkdtempSync(join(tmpdir(),'misslea-archive-fixture-'));
  try{
    const path=join(dir,'fixture.sqlite');
    const db=new DatabaseSync(path);
    try{
      const memory=new Biography(db);
      memory.commit('biography/v1',[
        {op:'setting',at:1,name:'watermark',value:0},
        {op:'setting',at:1,name:'sequenceBase',value:0}
      ]);
      memory.closeWake({wake,at:2,note:null});
    }finally{db.close();}
    const bytes=readFileSync(path);
    return {version:1,bytes:bytes.length,sha256:hash(bytes),image:gzipSync(bytes).toString('base64')};
  }finally{rmSync(dir,{recursive:true,force:true});}
}

export function prepareArchive(root,snapshot={objects:{foreground:{}}},wake=1){
  // The legacy cloud fixture has no UAM delivery queue. Model an empty
  // queue on both non-trace FirstDemo objects, in snapshot table order.
  for(const name of ['foreground','mail']){
    const tables=snapshot.objects[name]?.sql;
    if(!tables||tables.some(table=>table.name==='lm_pending'))continue;
    const index=tables.findIndex(table=>table.name>'lm_pending');
    tables.splice(index<0?tables.length:index,0,{
      name:'lm_pending',columns:['serial','kind','wake','body'],rows:[]
    });
  }
  snapshot.objects.foreground.uam??=syntheticArchive(wake);
  attachArchive(root,snapshot);
  return snapshot;
}
