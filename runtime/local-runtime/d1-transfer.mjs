const quoteName=name=>'"'+String(name).replaceAll('"','""')+'"';
const internal=name=>name.startsWith("_cf_")||name.startsWith("sqlite_");
const fts="living_memory_fts";

// SQLite's string, identifier, and comment syntax is recognized before
// statement boundaries. Trigger bodies contain internal semicolons and CASE
// expressions; retain them in the same statement for D1 prepare().
export function statements(source){
 const output=[];
 let start=0,quote,comment,trigger=false,cases=0,last="",prefix=[];
 for(let i=0;i<source.length;i++){
   const c=source[i],next=source[i+1];
   if(comment==="line"){if(c==="\n")comment=undefined;continue;}
   if(comment==="block"){if(c==="*"&&next==="/"){comment=undefined;i++;}continue;}
   if(quote){
     if(c===quote){if(next===quote&&quote!=="]")i++;else quote=undefined;}
     continue;
   }
   if(c==="-"&&next==="-"){comment="line";i++;continue;}
   if(c==="/"&&next==="*"){comment="block";i++;continue;}
   if(["'",'"',"`","["].includes(c)){quote=c==="["?"]":c;continue;}
   if(/[a-z_]/i.test(c)){
     let j=i+1;while(j<source.length&&/[a-z_0-9]/i.test(source[j]))j++;
     last=source.slice(i,j).toUpperCase();i=j-1;
     if(prefix.length<4)prefix.push(last);
     if(last==="TRIGGER"&&prefix[0]==="CREATE")trigger=true;
     if(trigger&&last==="CASE")cases++;
     else if(trigger&&last==="END"&&cases>0){cases--;last="CASE_END";}
     continue;
   }
   if(c!==";")continue;
   if(trigger&&last!=="END")continue;
   const statement=source.slice(start,i).trim();
   if(prefix.length)output.push({statement,prefix:[...prefix]});
   start=i+1;trigger=false;cases=0;last="";prefix=[];
 }
 if(quote||comment==="block"||prefix.length)throw Error("incomplete_d1_sql");
 return output;
}

export async function importD1(db,sql){
 const current=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all()).results;
 if(current.some(row=>!internal(row.name)))throw Error("d1_import_requires_empty_store");
 const content=[];
 for(const {statement,prefix} of statements(sql)){
   const first=prefix[0];
   if(["BEGIN","COMMIT","END"].includes(first))continue;
   if(first==="PRAGMA"&&["FOREIGN_KEYS","DEFER_FOREIGN_KEYS"].includes(prefix[1]))continue;
   if(!["CREATE","INSERT","REPLACE","DELETE","UPDATE","ALTER","DROP"].includes(first))throw Error("unsupported_d1_dump_statement");
   content.push(db.prepare(statement));
 }
 // The complete snapshot is one transaction: partial imports must never be
 // mistaken for a usable local memory database.
 await db.batch([db.prepare("PRAGMA defer_foreign_keys=ON"),...content]);
 const foreign=(await db.prepare("PRAGMA foreign_key_check").all()).results;
 if(foreign.length)throw Error("d1_foreign_key_check");
 return {statements:content.length};
}

export async function exportD1(db){
 const schema=(await db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid").all()).results;
 const objects=schema.filter(row=>!internal(row.name)&&!(row.type==="table"&&row.name.startsWith(fts+"_")));
 const tables=objects.filter(row=>row.type==="table");
 if(tables.some(row=>/^CREATE\s+VIRTUAL\s+TABLE/i.test(row.sql)&&row.name!==fts))throw Error("unknown_virtual_table");
 const lines=["PRAGMA defer_foreign_keys=ON;",...tables.map(row=>row.sql+";")];
 for(const {name} of tables){
   if(name===fts)continue;
   const table=quoteName(name);
   const columns=(await db.prepare(`PRAGMA table_xinfo(${table})`).all()).results.filter(row=>row.hidden===0).map(row=>quoteName(row.name));
   const values=columns.map((column,index)=>`CASE WHEN typeof(${column})='text' THEN 'CAST(X'''||hex(${column})||''' AS TEXT)' ELSE quote(${column}) END AS c${index}`).join(",");
   for(let offset=0;;offset+=100){
     const rows=(await db.prepare(`SELECT ${values} FROM ${table} LIMIT 100 OFFSET ?`).bind(offset).all()).results;
     for(const row of rows)lines.push(`INSERT INTO ${table}(${columns.join(",")}) VALUES(${columns.map((_,index)=>row[`c${index}`]).join(",")});`);
     if(rows.length<100)break;
   }
 }
 if(schema.some(row=>row.name==="sqlite_sequence")){
   const rows=(await db.prepare("SELECT quote(name) AS name,quote(seq) AS seq FROM sqlite_sequence").all()).results;
   lines.push("DELETE FROM sqlite_sequence;",...rows.map(row=>`INSERT INTO sqlite_sequence(name,seq) VALUES(${row.name},${row.seq});`));
 }
 // The FTS index is derived from the exact externally stored table content.
 if(tables.some(row=>row.name===fts)){
   lines.push(`INSERT INTO ${fts}(${fts}) VALUES('rebuild');`);
   const secure=await db.prepare(`SELECT v FROM ${fts}_config WHERE k='secure-delete'`).first();
   if(secure?.v===1)lines.push(`INSERT INTO ${fts}(${fts},rank) VALUES('secure-delete',1);`);
 }
 lines.push(...objects.filter(row=>row.type!=="table").map(row=>row.sql+";"));
 return lines.join("\n")+"\n";
}
