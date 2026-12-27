export async function maintainExperience(db,now=Date.now(),pressure=false){
 if(!pressure)return;
 const compacted=db.prepare(`UPDATE experience_stream SET detail=NULL,source_ref=NULL
    WHERE sequence IN (SELECT sequence FROM experience_stream WHERE detail_until<=? AND
      (detail IS NOT NULL OR source_ref IS NOT NULL) ORDER BY detail_until LIMIT 200)`).bind(now);
 const expired=db.prepare(`DELETE FROM experience_stream WHERE sequence IN
    (SELECT sequence FROM experience_stream WHERE expires_at<=? ORDER BY expires_at LIMIT 400)`).bind(now);
 await db.batch([compacted,db.prepare("UPDATE experience_meta SET compacted=compacted+changes() WHERE id=1"),
   expired,db.prepare("UPDATE experience_meta SET expired=expired+changes() WHERE id=1")]);
}
