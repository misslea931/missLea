-- Add revision and retention metadata without replacing existing memories or FTS row IDs.
ALTER TABLE living_memory ADD COLUMN origin TEXT NOT NULL DEFAULT 'legacy' CHECK(origin IN ('legacy','deliberate','dream'));
ALTER TABLE living_memory ADD COLUMN sensitivity TEXT NOT NULL DEFAULT 'private' CHECK(sensitivity IN ('private','restricted'));
ALTER TABLE living_memory ADD COLUMN observed_at INTEGER;
ALTER TABLE living_memory ADD COLUMN valid_from INTEGER;
ALTER TABLE living_memory ADD COLUMN valid_until INTEGER;
ALTER TABLE living_memory ADD COLUMN strength_at INTEGER;
ALTER TABLE living_memory ADD COLUMN experience_anchor INTEGER NOT NULL DEFAULT 0 CHECK(experience_anchor>=0);
ALTER TABLE living_memory ADD COLUMN half_days REAL CHECK(half_days>0);
ALTER TABLE living_memory ADD COLUMN half_events REAL CHECK(half_events>0);
ALTER TABLE living_memory ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1));
ALTER TABLE living_memory ADD COLUMN evict_after INTEGER NOT NULL DEFAULT 0;
CREATE INDEX living_memory_eviction ON living_memory(pinned,evict_after,seq)
 WHERE NOT (origin='legacy' AND kind IN ('belief','goal','value'));

-- A pointer can outlive ordinary stream expiry. No event payload is copied by this table.
CREATE TABLE living_memory_sources (
 memory_id TEXT NOT NULL REFERENCES living_memory(id) ON DELETE CASCADE,
 event_id TEXT NOT NULL,
 revision INTEGER NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('context','evidence')),
 PRIMARY KEY(memory_id,event_id)
) WITHOUT ROWID;
CREATE INDEX living_memory_event ON living_memory_sources(event_id,memory_id);

CREATE TABLE living_memory_edges (
 source TEXT NOT NULL REFERENCES living_memory(id) ON DELETE CASCADE,
 target TEXT NOT NULL REFERENCES living_memory(id) ON DELETE CASCADE,
 type TEXT NOT NULL CHECK(type IN ('related','supports','contradicts','derived_from')),
 weight REAL NOT NULL CHECK(weight BETWEEN 0 AND 1),
 confidence REAL NOT NULL CHECK(confidence BETWEEN 0 AND 1),
 CHECK(source<>target),
 PRIMARY KEY(source,target,type)
) WITHOUT ROWID;
CREATE INDEX living_memory_edges_target ON living_memory_edges(target,source);
CREATE INDEX living_memory_edges_weight ON living_memory_edges(source,weight DESC,target);

CREATE TABLE living_memory_tombstones (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 revision INTEGER NOT NULL,
 forgotten_at INTEGER NOT NULL,
 reason TEXT NOT NULL CHECK(reason IN ('capacity','privacy','deleted'))
);
CREATE TRIGGER living_memory_no_resurrection BEFORE INSERT ON living_memory
 WHEN EXISTS(SELECT 1 FROM living_memory_tombstones WHERE id=new.id) BEGIN
 SELECT RAISE(ABORT,'forgotten memory');
END;
CREATE TRIGGER living_memory_remember_deletion BEFORE DELETE ON living_memory BEGIN
 INSERT OR IGNORE INTO living_memory_tombstones(id,revision,forgotten_at,reason)
 VALUES(old.id,old.revision+1,unixepoch()*1000,'deleted');
END;
CREATE TABLE experience_tombstones (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 purged_at INTEGER NOT NULL
);
CREATE TRIGGER experience_no_resurrection BEFORE INSERT ON experience_stream
 WHEN EXISTS(SELECT 1 FROM experience_tombstones WHERE id=new.id) BEGIN
 SELECT RAISE(IGNORE);
END;

CREATE TABLE living_memory_policy (
 id INTEGER PRIMARY KEY CHECK(id=1),
 scope TEXT NOT NULL DEFAULT 'ordinary' CHECK(scope IN ('minimal','ordinary','deep')),
 dreaming INTEGER NOT NULL DEFAULT 1 CHECK(dreaming IN (0,1)),
 pressure INTEGER NOT NULL DEFAULT 0 CHECK(pressure IN (0,1)),
 size_bytes INTEGER,
 headroom_bytes INTEGER,
 measured_at INTEGER,
 growth_per_day REAL NOT NULL DEFAULT 0,
 evicted INTEGER NOT NULL DEFAULT 0
);
INSERT INTO living_memory_policy(id) VALUES(1);

-- Keep prior self-model records out of the automatic capacity pool at cutover.
-- The guarded eviction query protects these legacy kinds without rewriting their rows.
INSERT INTO living_memory_fts(living_memory_fts,rank) VALUES('secure-delete',1);
