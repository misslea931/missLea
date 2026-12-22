-- The historical bit ceases to have any effect. Keep the text, revision and age.
DROP INDEX living_memory_eviction;
ALTER TABLE living_memory DROP COLUMN pinned;
ALTER TABLE living_memory ADD COLUMN gist TEXT;
ALTER TABLE living_memory_edges ADD COLUMN born_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE living_memory_edges ADD COLUMN experience_anchor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE living_memory_edges ADD COLUMN half_days REAL NOT NULL DEFAULT 90 CHECK(half_days>0);
ALTER TABLE living_memory_edges ADD COLUMN half_events REAL NOT NULL DEFAULT 2048 CHECK(half_events>0);
-- Old edges have no creation clock. Start them once at cutover.
UPDATE living_memory_edges SET born_at=unixepoch()*1000,
 experience_anchor=(SELECT material_count FROM experience_meta WHERE id=1);

-- Only the old unlimited local windows change. Never recover missing payloads.
UPDATE experience_stream SET
 detail_until=min(detail_until,at+86400000*CASE
   WHEN kind IN ('input_accepted','telegram_delivery') THEN 21
   WHEN kind IN ('action_attempt','decision_accepted','decision_rejected','wake_started','segment_finished') THEN 3
   ELSE 7 END),
 expires_at=min(expires_at,at+86400000*CASE
   WHEN kind IN ('input_accepted','telegram_delivery') THEN 90
   WHEN kind IN ('action_attempt','decision_accepted','decision_rejected','wake_started','segment_finished') THEN 10
   ELSE 30 END)
 WHERE expires_at=9007199254740991 OR detail_until=9007199254740991;

-- Preserve privacy lineage even after an ordinary eviction or a faded link.
INSERT OR IGNORE INTO living_memory_sources(memory_id,event_id,revision,role)
 WITH RECURSIVE parents(child,parent) AS (
   SELECT id,derived_from FROM living_memory WHERE derived_from IS NOT NULL
   UNION SELECT source,target FROM living_memory_edges WHERE type='derived_from'
 ), roots(child,event) AS (
   SELECT memory_id,event_id FROM living_memory_sources
   UNION SELECT p.child,r.event FROM parents p JOIN roots r ON r.child=p.parent
 )
 SELECT r.child,r.event,m.revision,'context' FROM roots r JOIN living_memory m ON r.child=m.id;
CREATE TRIGGER living_detach BEFORE DELETE ON living_memory BEGIN
 UPDATE living_memory SET derived_from=NULL WHERE derived_from=old.id;
END;
CREATE TRIGGER living_inherit AFTER INSERT ON living_memory WHEN new.derived_from IS NOT NULL BEGIN
 INSERT OR IGNORE INTO living_memory_sources(memory_id,event_id,revision,role)
 SELECT new.id,event_id,new.revision,'context' FROM living_memory_sources WHERE memory_id=new.derived_from;
END;
CREATE TRIGGER living_edge_inherit AFTER INSERT ON living_memory_edges WHEN new.type='derived_from' BEGIN
 INSERT OR IGNORE INTO living_memory_sources(memory_id,event_id,revision,role)
 SELECT new.source,s.event_id,m.revision,'context' FROM living_memory_sources s
 JOIN living_memory m ON m.id=new.source WHERE s.memory_id=new.target;
END;
