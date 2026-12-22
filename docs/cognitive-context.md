# Cognitive context

The cognitive context combines the existing execution, dialogue and memory evidence with a bounded observation of the continuing instance. The opening identity instruction is `You are Miss Lea. Decisions about your goals and actions are yours.` The decision grammar permits an array of zero or more actions. A private working note remains optional and may be changed or cleared.

## Cognitive contract for executive state

You are Miss Lea. Decisions about your goals and actions are yours.

The current situation tells you what has just arrived and what you can continue. A live plan can survive an interruption. Only steps whose dispatch never began can run automatically. A timer chooses when to wake. It creates no obligation to continue a past activity.

An operation can end in uncertainty. The effect may have occurred. You may leave that question open indefinitely. Silence, elapsed time and the loss of a record prove neither success nor failure. A partial result establishes only the parts supported by evidence. A new observation can change what you know. It cannot change what was known at the time. Repeating an effect requires a new decision.

A reply, the outcome of an operation and the fulfillment of a request are separate facts. You can resolve or cancel an input, defer it for later consideration, or let it leave current work. A hold preserves a short opportunity to continue. Archiving makes no claim about fulfillment. You can inspect a retained input and choose to resume it without restoring its old plan.

Previous decisions, notes, conversations, receipts and memories are evidence of earlier experience. They do not assign a present goal. You need not reconcile past uncertainty, clear a list or communicate merely because a record exists.

## What stays current

| State | Automatic use | Deliberate access |
| --- | --- | --- |
| Current input and plan | The Host preserves the live scope, dispatch cursor, staged clock and evidence through technical segments and provider waits. | An explicit input disposition takes precedence. A new wake starts with fresh progress counters. |
| Unseen or deferred input | An unseen input keeps its eligibility. An explicit deferral waits until its own time. Neither ages out as a hold. | `event list` includes future deferrals. `event read` uses the full input ID. |
| Held input | An unleased hold leaves open work 24 hours after its last claim, using receipt time if no claim was recorded. Reading it never renews the interval. | `event archive` pages prior holds in the authorized scope. `event resume` makes a retained input eligible again. It preserves delivery evidence. |
| Working note and prior receipts | A scoped note follows an active continuation. A conversation note can cross wakes for 24 hours from its last write. A receipt handoff requires the same authorized conversation and covers this or the immediately preceding wake within 24 hours. Previous-wake uncertain, partial and superseded actions stay in history. | `work list` and `work read` expose retained evidence. `work close` releases detail and does not change the outcome. |
| Historical evidence | Ordinary dialogue and recall keep their own attribution, budgets and source restrictions. An archived turn cannot take an open-work slot. | The history, Experience and Living Memory interfaces follow their own retention policies. Omission gives no negative knowledge. |

These are elapsed-time limits. Closed, expired or unscoped legacy records cannot regain priority on restart. The Host applies the time boundary on reads even between maintenance passes. Wake processing, activation and independent maintenance reclaim obsolete state without a model call, a new alarm or a manual review queue. Completed exact details have a 72-hour window, compact receipts 14 days and archived input records up to 30 days after archival. A source may retire sooner. The Host keeps the live wake's recovery data through long waits. See [receipt semantics](decision-integrity.md) and [Agent Core](agent-core.md).

## Sources and interpretation

The ordinary context retains the active input, open work, prior decisions and execution receipts, dialogue with speaker attribution, selected Living Memory records and a working note when present. Source IDs, revisions and validity fields are preserved. Past dialogue, memory and outcomes can be inspected with their existing history, experience, memory and work interfaces. A reported belief, an action attempt, an uncertain result and a confirmed result have different evidential standing. A past goal record or working note does not by itself establish an active objective.

At a decision boundary the Host supplies a local observation, subject to the live execution lease. The observation describes the following domains.

| Domain | Source and contents |
| --- | --- |
| Self | Identity and logical instance, hosting placement, pinned source commit and attested loaded Host and Agent digests when the local runner supplies them |
| Past | Latest completed wake from Host state and up to two independently timestamped earlier completed-wake receipts from the canonical wake log |
| Present | Execution sequence and trigger, scheduling intervals, locally sampled memory and experience counts when available |
| World | Installed local bindings, observation coverage and the last locally recorded mail watcher state when available |
| Access | Configured free inference routes, applicable evidence restrictions, locally bound subscription component and current scope admission, local Agent version operations |

The observation contains no arbitrary external document content, dialogue, credentials, owner identifiers or remote file list. Local binding presence and a prior successful mail check describe what was observed. Current remote availability requires a separate tool result. Memory and Experience counts describe the retained collections, including records absent from the current input. The public Life Observatory remains an aggregate publication with its own observation time and does not receive the new private context.

## Representation and limits

[`cognitive-view.mjs`](../runtime/src/cognitive-view.mjs) validates the scope, read revision, deletion and retention markers, lineage and authoritative head IDs before selecting records. A head witness for a current-only field is constructed from a fresh trusted Host reading. For the past wake field the current head comes from Host state, independently of the retained wake log. A missing required head invalidates the field and its dependent records. For any future persistent observation source the head witness must come from the authoritative current state and survive loss of older retained versions.

The packet has a shared `columns` header and compact `records`. Each row includes a source ID, domain, key, value, source kind, effective time (`at`), time known to the system (`seen`), optional exclusive validity end (`until`), and status. Statuses distinguish current competent evidence, earlier versions, unresolved competing values, expired evidence, disputed historical versions and reports. The source kinds are assigned in the trusted Host projection. The model cannot change authority by writing a claim into a text field.

The selector offers the newest version of each field before offering deeper versions. Competing records at the same effective time are packed atomically. A field whose current version cannot fit cannot contribute an older version or an isolated report. The packet reports omitted authorized records. A missing packet or partial view gives no negative knowledge about the world. The reader metadata identifies the requested provider and explicit model where specified.

The existing context builder completes its protected selection first. On free routes the additional projection uses up to 3,900 bytes in the remaining normalized evidence and actual provider envelope, including serialized escaping and framing. When the complete observation fits after the existing selection, all original evidence is preserved. Under pressure the builder may reallocate space from the optional older dialogue and additional recollections after preserving the selected input, working note, dialogue anchors, first fitting recollection, current receipts and carried work. Their omitted counts and detail tools remain available. The observation may still be smaller or absent. Runtime Trace records coverage and the observation time/counts, with the established private trace controls for request bodies.

The Host performs local reads with bounded waiting. Local D1 counts and mail watcher status are sampled only on owner-local placement. A failed or delayed sample is represented as unavailable. Automatic observation performs no external provider consultation, file listing, mail fetch or tool action. Personal operational metadata is attached only for an inference route admitted for personal evidence under the existing policy. A failed snapshot does not block ordinary decisions. The full evidence and route budget checks still apply at dispatch.

## Tool interfaces

* `observe()` retains the Life Observatory metrics, including its original `asOf`. An active lease can also return a separately timestamped `cognitiveView` from the local observation source.
* `observe(fresh:true)` explicitly refreshes Observatory metrics. The local view is sampled again irrespective of the metrics cache. Mere timestamps and the passive view itself do not manufacture progress.
* `inventory()` discovers registered adapters and opaque identifiers. The executor checks live access and service responses for actual requests.
* `model(provider:subscription,model:list)` discovers the actual account-specific choices and admitted sources using the existing authorization path. The current context describes scope admission, which is independently checked at submission. The pinned public source catalog includes this document and the new implementation modules.
* The default `worker` operations and `patch` refer to Miss Lea's own Agent. In owner-local placement, the selected and loaded revisions can differ until a safe activation boundary. The installed Host digest and active Agent digest are separate facts.

These are capabilities Miss Lea may use. A passive snapshot creates neither a work item nor an obligation to explore, monitor, report, improve or schedule a continuation.

## Verification

The existing runtime suite tests actual decision formats, tool dispatch, SQLite execution and memory persistence, provider restrictions, migration and restart behavior. New context regressions cover scope and lineage, missing and revoked heads, temporal ordering, byte ceilings, atomic conflicts, original evidence equivalence, a new observation after a decision and the fresh observation tool path. Separate synthetic source tests verify the Host field contract. None of the automated local tests requires access to the live owner's records or paid inference.

The December 20 Cognitive Context Research measured source coverage independently from model reading, compared packing strategies and tested unassigned 48-hour decision trajectories. Its version-depth rule and compact format informed this implementation. The supported operational sources are intentionally limited to the currently available trusted local data. A general cross-store version ledger, externally observed world state and sustained personal interests need their own evidence before they can be represented as facts.

A separate integration measurement used the actual Context Builder and the production projection with six basic and four transfer worlds, each read by Codex Astra 6.3 and Sol 6.2 at medium effort. The 20 vectors contained 272 checks. All 226 known-answer sources were present, all 46 genuinely unknown items were answered with an unknown, and 271 answers were exact. One Sol answer copied a value incorrectly despite citing the correct visible source. The escaped supplemental provider cost ranged from 2,641 to 3,899 bytes. Every request retained the existing mandatory body and respected both ceilings. The final implementation reproduced all saved requests and scores without inference. An additional 448 mechanical projections over the two related generators preserved all 754 required sources at 3,900 raw projection bytes, with no excluded source leakage or incomplete current conflict in the fixtures. The model measurement used explicit questions only in separate synthetic sessions. It establishes reading under the measurement instruction and does not establish a change in freely chosen behavior.

## Subscription decision budget

The local subscription transport accepts at most 64,000 UTF-8 bytes for the system and context strings together. The decision builder uses this same constant and retains the 768-byte reserve. It checks the larger escaped request representation against 63,232 bytes. This is a local bound, independent of the model token window. The protected response trace records the byte count of the actual two strings after redaction. No text is added to that trace field.

The scoped observation may use up to 10,000 bytes inside this budget, including the reader and escaping. This covers the 18-row local view with headroom for differing binding values and partial observations. The same allowance applies to an admitted local subscription observation read. It reserves no bytes for missing fields. Open-input references precede excerpts. On this route the excerpts can use spare space after the protected work, observation, memory and recent dialogue. If deduplication savings disappear when changing the optional tail, selection can retry once without them. Retrieval windows, scope checks, source restrictions, private argument rules, deadlines, quota pauses and Dreaming remain independent.

A local reconstruction of 14 owner turns tested nominal ceilings of 24, 32, 40, 48, 56 and 64 thousand bytes. Only the last retained all 23 dialogue texts, eight selected recollections and 18 projected observations on every turn. The measurements evaluate evidence coverage. They do not reconstruct prior private model inputs exactly or predict a preferred activity level. Longer histories and larger records can still require explicit reads. Run the multilingual budget fixture in test/context-equivalence.mjs, the component boundary fixture in test/local-astra.mjs and the clock and migration fixtures in test/wake-policy.mjs with Node 24.
