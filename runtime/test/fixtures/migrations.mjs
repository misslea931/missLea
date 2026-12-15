import {readFile,readdir} from "node:fs/promises";

const directory=new URL("../../migrations/",import.meta.url);

export async function migrate(db,names){
 const files=names??(await readdir(directory)).filter(name=>name.endsWith(".sql")).sort();
 for(const name of files){
   const sql=await readFile(new URL(name,directory),"utf8");
   const statements=[];
   for(const fragment of sql.replace(/^--.*$/mg,"").split(/;\s*(?=(?:CREATE|ALTER|INSERT|UPDATE|DELETE|DROP) |$)/)){
     const text=fragment.trim();
     if(!text)continue;
     const last=statements.at(-1);
     if(last?.startsWith("CREATE TRIGGER")&&!/\bEND\s*$/.test(last))statements[statements.length-1]+=";\n"+text;
     else statements.push(text);
   }
   await db.batch(statements.map(statement=>db.prepare(statement)));
 }
}
