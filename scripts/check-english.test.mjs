import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {checkEnglish} from "./check-english.mjs";

test("English check preserves exact multilingual data while rejecting unapproved text", t=>{
 const directory=mkdtempSync(join(tmpdir(),"misslea-english-"));
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 mkdirSync(join(directory,"runtime"));
 const path="runtime/fixture.mjs";
 const file=join(directory,path);
 const line='const sample="\u041f\u0440\u0438\u0432\u0435\u0442";';
 const approved={[path]:[createHash("sha256").update(line).digest("hex")]};
 writeFileSync(file,"// English comment\r\n"+line+"\r\n");
 assert.deepEqual(checkEnglish(directory,approved),{checked:1,accepted:1,offenders:[]});
 writeFileSync(join(directory,"README.md"),"English documentation\n"+line);
 assert.deepEqual(checkEnglish(directory,approved).offenders,["README.md:2"]);
 writeFileSync(join(directory,"README.md"),"English documentation\n");
 writeFileSync(file,line+"\n"+line);
 assert.deepEqual(checkEnglish(directory,approved).offenders,[path+":2"]);
 writeFileSync(file,line+" // \u041d\u043e\u0432\u0430\u044f");
 assert.deepEqual(checkEnglish(directory,approved).offenders,[path+":1",path+": 1 unused multilingual line approval(s)"]);
 writeFileSync(file,"// English comment");
 assert.deepEqual(checkEnglish(directory,approved).offenders,[path+": 1 unused multilingual line approval(s)"]);
 assert.throws(()=>checkEnglish(directory,{"README.md":approved[path]}),/Invalid multilingual fixture approval/);
});
