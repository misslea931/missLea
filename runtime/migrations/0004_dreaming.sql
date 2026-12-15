-- A checkpoint, lease generation and aggregate metrics for autonomous consolidation.
CREATE TABLE dreaming_checkpoint (
 id INTEGER PRIMARY KEY CHECK(id=1),
 cursor INTEGER NOT NULL DEFAULT 0,
 generation INTEGER NOT NULL DEFAULT 0,
 batches INTEGER NOT NULL DEFAULT 0,
 retained INTEGER NOT NULL DEFAULT 0,
 unstored INTEGER NOT NULL DEFAULT 0,
 last_commit_at INTEGER
);
INSERT INTO dreaming_checkpoint(id) VALUES(1);
