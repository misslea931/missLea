// Repository-wide Cyrillic check for English documentation and code.
// Exact approved lines preserve multilingual research data and a security regex.
import {createHash} from "node:crypto";
import {readdirSync,readFileSync,statSync} from "node:fs";
import {join,relative,sep} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=fileURLToPath(new URL("..",import.meta.url));
const extensions=new Set([".md",".html",".css",".mjs",".js",".ts",".py",".json",".yaml",".yml",".toml",".sh",".txt"]);
const ignored=new Set([".git","node_modules",".venv","venv","__pycache__","reports"]);
const cyrillic=/\p{Script=Cyrillic}/u;
const digest=line=>createHash("sha256").update(line,"utf8").digest("hex");

export function checkEnglish(directory, approved){
 const remaining=new Map(Object.entries(approved).map(([path,hashes])=>{
   if(!path.endsWith(".mjs")||!Array.isArray(hashes)||!hashes.every(hash=>/^[a-f0-9]{64}$/.test(hash))){
     throw Error("Invalid multilingual fixture approval: "+path);
   }
   return [path,[...hashes]];
 }));
 const offenders=[];
 let checked=0,accepted=0;
 function walk(dir){
   for(const name of readdirSync(dir)){
     if(ignored.has(name))continue;
     const path=join(dir,name);
     if(statSync(path).isDirectory()){walk(path);continue;}
     const ext=name.slice(name.lastIndexOf(".")).toLowerCase();
     if(!extensions.has(ext))continue;
     checked++;
     const relativePath=relative(directory,path).split(sep).join("/");
     const hashes=remaining.get(relativePath);
     const lines=readFileSync(path,"utf8").split(/\r?\n/);
     for(const [index,line] of lines.entries()){
       if(!cyrillic.test(line))continue;
       const approval=hashes?.indexOf(digest(line))??-1;
       if(approval>=0){
         hashes.splice(approval,1);
         accepted++;
       }else offenders.push(relativePath+":"+(index+1));
     }
   }
 }
 walk(directory);
 for(const [path,hashes] of remaining){
   if(hashes.length)offenders.push(path+": "+hashes.length+" unused multilingual line approval(s)");
 }
 return {checked,accepted,offenders};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const approved=JSON.parse(readFileSync(new URL("./multilingual-fixtures.json",import.meta.url),"utf8"));
 const {checked,accepted,offenders}=checkEnglish(root,approved);
 if(offenders.length){
   console.error("Unapproved Cyrillic text or stale approvals:\n"+offenders.join("\n"));
   process.exitCode=1;
 }else console.log("PASS: English text check ("+checked+" files, "+accepted+" exact multilingual lines)");
}
