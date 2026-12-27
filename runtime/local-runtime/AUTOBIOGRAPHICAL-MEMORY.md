# Miss Lea · Unified Autobiographical Memory

Production edition UAM 1, 27 December 2026. This is the operator and engineering specification for the installed Windows runtime. All times in storage are epoch milliseconds. The human report uses Kyiv time.

## Release and authority

The installation keeps the existing instance root, Windows principal, migration authority and generation, ingress bridge, subscription-only setting, model choices, broker, tool grants, Agent self-publication and rollback, schedule, mail, trace and execution state. The startup task selects the versioned **openai-luna-uam1** application. The original host source revision 43cf9a09567ee3494f1a3b75e5a3de3a494a3128 identifies the base distribution. Use the SHA-256 digests in release.json and the owner upgrade journal to identify the actual Host and Agent. The runner verifies the Host against protected settings and loads the selected Agent revision. Preserve later self-authored revisions. A replacement Agent cannot obtain a direct Archive binding.

The local process is the sole writer under the existing runtime lock and cloud generation fence. Its host-only LIVING binding calls a serialized SQLite worker. The instance holds archive/archive.sqlite under the same restricted Windows ACL as state/. The database uses full synchronous commits, rollback journaling and foreign keys. The live file is ordinary SQLite, readable by the owner and SYSTEM. Only encrypted checkpoints should leave that boundary. The owner key, machine settings, local inference profile and API credentials have separate custody. None are part of the code distribution.

## One logical past

| Record | Semantics |
| --- | --- |
| edition | Immutable wording, time, author, coverage, scope and identity (id, revision). Source-backed fragments retain a parent and Unicode range. A new interpretation gets its own identity. |
| stream | Ordered occurrences with a unique event identity, time, payload and optional exact edition reference. Journal observations and later appearances are distinct. |
| route | Evidence for directed, dated connections with provenance, optional weight and retirement. Retiring a link preserves its history. |
| citation | Exact edition-to-event joins. Context alone does not establish a supporting citation. |
| setting | Close pointer, input watermark, generation and visibility epoch, selected reading, views, policy and continuation state. |
| applied, applied_batch, boundary | Transactional receipts for actions, import packets, presentations, drafts, reads and closes. |

Stream of Experience is an ordered view of the Archive. The Host retains D1 as a durable event journal and compatibility source. D1 living_memory stays at its pre-switch contents for the previous reader. New memory commands target the Archive. Old compaction timestamps describe the originating journal. They never expire an Archive edition. Read-only SQL constructs an isolated authorized projection with four relations, living_memory, versions, living_memory_edges and experience_stream. SQL inventory counts differ from physical table totals. No access to operator tables is granted through this interface.

## Write path

1. Host records ingress and outgoing owner dialogue at acceptance or receipt. The decision, result and closing hooks append to lm_pending in the owning transaction. A plan records action types and operations. Tool details are bounded and scrubbed. Full private execution evidence follows the existing ledger and trace rules.
2. The Host drains its experience outbox into D1, avoiding duplicate IDs before allocating a sequence. It copies ordered rows past the committed watermark in pages of 64. Each batch checks continuity, commits events and linked editions atomically and updates the watermark. A gap fails the drain. Investigate it against authenticated checkpoints before retrying.
3. Pending captures, confirmed presentations, read receipts, drafts and closes are delivered in serial order. Delete each delivery only after success. A crash after commit can replay the same identity. A conflicting retry fails. The pre-wake drain orders a prior close ahead of later decisions. Maintenance also retries while active. Frozen backups include both durable queues. A failure is never permission to start with an empty Archive.
4. A confirmed presentation can contribute owner inputs, world titles and receipt status. Full deliberate reads require text equality and a receipt. Repeated presentation of the same card does not invent an additional author or experience. The source classifications include receipt, projection, redaction and unknown attention. An uncertain tool result remains uncertain.
5. The Host reads the sealed Working Note on close. A change creates one immutable edition and sets the pointer. An unchanged note retains its identity. An empty note unpins it. Draft digests are wake-scoped. The next context checks the pointer against the sealed wording and the current visibility projection. When admitted, it enters memory.selectedReading once and is also the starting point for the walk. Long notes are paged by work note. An unavailable or restricted copy is withheld. A snapshot only dates an old note by its observation bound, so it creates no speculative episode link.

The only inference is the existing decision path. The earlier background Dreaming alarm is disarmed. Its history remains recoverable. The Agent may opt into reflection for the present wake, focus a question, use its existing tools, mark writes as dream-derived and end reflection. A dedicated route is preferred only if already configured. Closing, storing, selecting and reading work with reflection off.

## Recall, control and semantics

The access layer resolves visibility, time, revisions, excluded sources and contradiction components before producing candidate cards. Current denials apply even to previously issued cursors. The first turn combines actual input, dialogue, world and experience cues with the selected note. Saved views are voluntary. A walk can fall silent. A returned association is a retrieval path, never authority, proof of a claim, or a personality description. Grouped corrections and previous versions travel with a card when budget allows. Exact contents remain available to authorized deliberate reads.

The disposable dynamics index combines complete normalized Unicode words and witnessed co-occurrences. An occurrence tape measures elapsed time in observed mean intervals with a one-day cold start. A rank r at idle distance d has mass log(1 + 1/(r+d)). The quiet channel competes with the integrated mass. Local rank distance gives a nearby previous or subsequent occurrence a chance. Joint events, use, links, citations and new closing notes can change subsequent paths. A continuation can temporarily reinstate accessibility. A repeated family or identical form stops a cycle. The seeded draw is reproducible per wake and iteration. Access can decay without a row deletion. The prior descriptive strength and the SQL link display are separate from walk probability.

Confirmed tool outcomes contribute conditional forecasts with residual unknown mass. Full-word matching and receipt-conditioned forecasts are deployed. Prefix-based Semantic Grounding is absent. The optional grounder dependency is null. A later adapter can propose (id, revision, weight) inside the current cut. Recheck admission before scoring any proposal. Keep the candidate generator, decay, route scoring, repetition policy, forecast calibration, quiet mass, tokenization and presentation budget replaceable without rewriting source facts. Changes to stored evidence schemas require an explicit compatibility plan.

| Agent operation | Intended use |
| --- | --- |
| memory timeline | Oldest first, stable time and sequence order, with filters including wake, kind, id, since and until. historical_gap identifies known missing records. A boundary-only timestamp is an upper bound. Reuse nextCursor with identical filters. |
| experience, memory event, memory sources | Page the Host journal, read an eligible occurrence, inspect provenance. |
| memory search, read, inspect, associate, spontaneous, export | Search admitted editions, follow exact versions or links, draw another path or page the authorized export. |
| remember, revise, fragment, link, unlink | Add a deliberate record, revise owned eligible wording, quote a span or record an interpretation, connect or retire a relation. |
| memory view, views, unview, policy, reflect | Change saved readings, automatic overview and voluntary reflection. |
| memory quota, sql | Inspect size or select from a disposable projection. |

## Migration evidence

merge.py combines the prior protected reconstruction with the authenticated current checkpoint. normalize.py joins exact identities, expands compact records only where the other recorded fields agree, recovers older versions and preserves uncertainty. It never completes missing text. build.mjs validates endpoint time, replay, referential integrity, the watermark and selected wording. The baseline includes 16,063 editions, 99,896 occurrences including 19,095 journal events, 8,648 directed routes and 54,560 citations. Do not sum those totals as independent memories. The 269 wake ordinals include seven missing receipts. Of 1,404 compacted events, 800 regained detail and 604 remain compact. Older action evidence includes 412 uncertain outcomes. Restricted evidence remains separate from the 10,879 initially admitted editions. The older evidence collection and the merge packets are retained under local protected custody.

At cutover the operator froze the existing authority while idle. The boundary check compared twelve logical D1 tables to the input dump and rejected unseen rows in the durable object tables. Between the earlier checkpoint and freeze, normal retirement had removed 100 sealed intent rows, 100 sealed result rows and 26 trace parts. The fuller earlier evidence was included in the union. A cold copy and an owner upgrade journal preceded the release change. On frozen restart all four snapshots matched after excluding only two new empty delivery tables. The migration file, authority, alarms and D1 content matched. Activation thawed that same writer. No handoff, second owner, test input or forced inference was used.

## Recovery and change control

Use the versioned application and its bundled Node binary. From PowerShell with the operator profile, inspect the current installed runtime as follows.

```powershell
$instance = Join-Path $env:LOCALAPPDATA 'MissLeaLocal'
$runtime = (Get-ScheduledTask -TaskName MissLeaPortableRuntime).Actions[0].WorkingDirectory
$node = Join-Path $instance 'bin/node.exe'
$cli = Join-Path $runtime 'local-runtime/cli.mjs'
& $node $cli status $instance
& $node $cli archive-probe $instance
```

Check active, selected versus loaded revision, subscription binding, mode, alarms and the Archive source versus watermark, pending deliveries and last close. archive-probe performs a local read, timeline check and integrity audit. It draws no inference. Zero associated cards can be a valid quiet draw. If the watermark stays behind, preserve both queues and the last authenticated checkpoint. Check available disk, the worker, integrity and the first missing sequence under an offline copy. Resume with the same authority and retry unchanged deliveries. Never adjust a watermark to jump over evidence.

The regular checkpoint freezes the four objects, serializes the Archive inside the worker, includes its length, SHA-256 and gzip image under snapshot.objects.foreground.uam, and exports D1 and the release history under the existing authenticated encrypted envelope. A new snapshot is required after new experience. A nightly schedule does not give zero loss after total disk failure. The original backup client cannot interpret this extension on restore. Use the UAM release and verify the image before importing. Keep the offline application package, recipient key custody and inference credentials recoverable separately.

A recovery drill uses a new private root, a verified envelope, restore-release, an offline runner with maintenance disabled, no subscription and blocked outbound traffic, then importState. The loader checks the image digest, integrity, watermark and stored batch before opening the application. It strips the extension from the object exchange after validation. Re-export each frozen object and D1 and compare. Never activate a rehearsal. Real disaster recovery additionally requires the existing authoritative transfer or recovery protocol, exclusive writer fencing, generation authorization, reattachment of the owner inference profile and validation of timers. A working old writer must be fenced before activating a recovered one. No cloud authority rotation is part of this deployment.

**Operational reversal after activation.** Take and authenticate a new checkpoint. Check that the selected revision and its predecessor are the intended pair in release/agent-revisions/revisions.json. If so, use the existing authenticated CLI operation rollback-agent on the same instance while idle and wait for status to show the previous digest both selected and loaded. The previous Agent uses the original context reader and note field. The compatibility Host keeps collecting experience, handling deliberate writes and serving Archive tools. The previous automatic context uses the frozen legacy memory dataset. Restoring the current reader resumes unified recall across the whole interval. A second rollback-agent toggles back only if no intervening publication changed the pair. For later publications select the explicitly verified digest using the existing revision service. Retain the newest revisions and journal.

**Abort before activation.** Only while still frozen with unchanged authority and no intervening writes can the operator use owner-upgrade rollback with its freeze ID, restore the former task action and thaw the previous runtime. A cold historical directory is evidence and a last-resort pre-activation safeguard. It is unsafe to substitute it for live state after thaw. Rolling back the full binary stack after new writes would bypass capture. The supported post-activation path rolls back the reader and keeps the compatible writer.

## Operating limits

Projection cost grows with admitted text, edges and evidence. Use the measured telemetry in verification.json, cycle.json and restore.json. The worker isolates projection CPU from the main loop, but commands still queue behind a long query. The 512 MiB control message limit applies to the expanded import request, independently of encrypted file size. Budget RAM for SQLite, full object export, D1 batch import and decompression. Monitor actual import bytes and disk headroom. Move to streamed, integrity-checked chunks and an incremental projection before approaching those limits. No Archive eviction is scheduled.

The priority tuning target is the high share of technical action and receipt associations. Test correlated-record grouping, note-to-episode weights only where justified, time units, word rarity, continuation, evidence weighting, self-selected views and context packing on held-out episodes. Never backfill synthetic emotions, conclusions or missing links. The isolated test uses scripted decisions. It proves transport and retention, while long-run effects on interpretation require natural use.
