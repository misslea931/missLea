CREATE TABLE IF NOT EXISTS experience_meta (
  id INTEGER PRIMARY KEY CHECK(id=1),
  material_count INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  compacted INTEGER NOT NULL DEFAULT 0,
  expired INTEGER NOT NULL DEFAULT 0,
  purge_epoch INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO experience_meta(id) VALUES(1);

CREATE TABLE IF NOT EXISTS experience_stream (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  wake INTEGER,
  iteration INTEGER,
  causal_id TEXT,
  origin TEXT NOT NULL,
  at INTEGER NOT NULL,
  detail TEXT,
  compact TEXT NOT NULL,
  source_ref TEXT,
  eligible INTEGER NOT NULL CHECK(eligible IN (0,1)),
  material INTEGER NOT NULL CHECK(material IN (0,1)),
  detail_until INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS experience_wake ON experience_stream(wake,sequence);
CREATE INDEX IF NOT EXISTS experience_eligible ON experience_stream(eligible,sequence);
CREATE INDEX IF NOT EXISTS experience_expiry ON experience_stream(expires_at,sequence);
CREATE INDEX IF NOT EXISTS experience_detail ON experience_stream(detail_until,sequence) WHERE detail IS NOT NULL OR source_ref IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS experience_insert AFTER INSERT ON experience_stream BEGIN
  UPDATE experience_meta SET inserted=inserted+1,material_count=material_count+new.material WHERE id=1;
END;
