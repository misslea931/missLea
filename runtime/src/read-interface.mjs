import {functionalSql} from "./memory-view.mjs";

// Database authorization belongs to this adapter. A data-bearing expression
// without lineage cannot be declassified just by choosing an innocent alias.
const scalar=/^\s*select\s+(?:[\d\s,?.()+*/%<>=!-]|'(?:[^']|'')*'|\bas\s+[a-z_]\w*\b|\b(?:null|true|false)\b)+$/i;
const inventory=/^\s*select\s+count\s*\(\s*\*\s*\)(?:\s+as\s+[a-z_]\w*)?\s+from\s+(?:living_memory|experience_stream|living_memory_edges)\s*$/i;
export async function selectPage(db,sql,args=[],offset=0,limit=50,functional=false){
 if(typeof sql!=="string"||!/^\s*SELECT\b/i.test(sql)||sql.includes(";")||!Array.isArray(args)||
   !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1)return {error:"read_only_select"};
 // The over-read tests for a further page without an independent count.
 const size=Math.min(limit,50);
 try{
   let prefix="";
   if(functional){
     if(/\b(?:main|temp|living_memory_fts\w*|living_memory_sources|sqlite_dbpage|sqlite_dbdata|sqlite_dbptr)\b/i.test(sql))
       return {error:"research_store_unavailable"};
     const experience=await db.prepare("SELECT material_count FROM experience_meta WHERE id=1").first("material_count");
     prefix=functionalSql({experience,now:Date.now()});
   }
   const result=await db.prepare(prefix+"SELECT * FROM (\n"+sql+"\n) LIMIT "+(size+1)+" OFFSET "+offset).bind(...args).all();
   if(result.success===false)return {error:"sql_failed"};
   const rows=result.results.slice(0,size);
   return {rows,offset,nextOffset:result.results.length>size?offset+size:null,
     privateContext:!(scalar.test(sql)||inventory.test(sql))};
 }catch(error){
   return {error:"sql_failed",reason:/too (many|large)|limit|too long/i.test(error?.message)?"database_capacity":"invalid_query"};
 }
}
