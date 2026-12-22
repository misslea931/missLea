// Database authorization belongs to this adapter. A data-bearing expression
// without lineage cannot be declassified just by choosing an innocent alias.
const scalar=/^\s*select\s+(?:[\d\s,?.()+*/%<>=!-]|'(?:[^']|'')*'|\bas\s+[a-z_]\w*\b|\b(?:null|true|false)\b)+$/i;
const inventory=/^\s*select\s+count\s*\(\s*\*\s*\)(?:\s+as\s+[a-z_]\w*)?\s+from\s+(?:living_memory|experience_stream|living_memory_edges)\s*$/i;
export async function selectPage(db,sql,args=[],offset=0,limit=50){
 if(typeof sql!=="string"||!/^\s*SELECT\b/i.test(sql)||sql.includes(";")||!Array.isArray(args)||
   !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1)return {error:"read_only_select"};
 // The over-read tests for a further page without an independent count.
 const size=Math.min(limit,50);
 try{
   const result=await db.prepare("SELECT * FROM (\n"+sql+"\n) LIMIT "+(size+1)+" OFFSET "+offset).bind(...args).all();
   if(result.success===false)return {error:"sql_failed"};
   const rows=result.results.slice(0,size);
   return {rows,offset,nextOffset:result.results.length>size?offset+size:null,
     privateContext:!(scalar.test(sql)||inventory.test(sql))};
 }catch(error){
   return {error:"sql_failed",reason:/too (many|large)|limit|too long/i.test(error?.message)?"database_capacity":"invalid_query"};
 }
}
