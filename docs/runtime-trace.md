# Private runtime trace

The host records a separate, short-lived diagnostic history for each logical wake. A wake can have multiple technical segments. The Stream of Experience and Living Memory use their own storage and retention. Trace entries stay out of automatic model context and public Observatory snapshots.

## Selection and delivery

The request coverage describes selection. For a primary local decision, a matching model response allows the Host to record `exposure` against the final protected request. Its presentation ID connects the response, the delivered memory forms and the newly recorded perceptions. A retry can have its own presentation. A pointer and a masked body cannot establish exposure to memory text. Repeated projections of one memory revision count once per presentation. A deliberate read or a reference in a later decision is separately observable. None of these receipts demonstrates understanding or agreement.

## Reconstructing one wake

Read a wake by number. Check the completion flag, event order, clock, and source revision before interpreting the record. `start` denotes the first segment. Later `segment_start` events show the physical trigger, segment index, and whether the watchdog is recovering an interrupted invocation. A `segment_finish` that yields is paired with the next segment of the same wake. A watchdog recovery can identify an interruption whose previous segment ended without a terminal receipt. `finish` denotes the final outcome of the logical wake. The archive summarizes multipart wakes by segment.

An ingress routing receipt can contain the first routing result and the last policy recheck. A route-only alarm evaluates the hook without invoking the reasoning model. Each decision request records the effective provider body. The context event records retained counts, omitted details, and the request byte budget before transmission. Earlier records keep the job and context schema of their original release. Responses hold the provider's visible output, native function calls where present, usage, and available finish metadata. Gemini's private reasoning stays out of the archive. Custom routes record the request and extracted response at the broker boundary.

A `private_policy` skip records a route blocked before inference. Accepted decisions report `canonicalizedEventReads` when a Gmail notification alias was bound to its canonical input ID. The tool call and receipt then use that canonical ID.

The context event also counts whole tool results and references for omitted input, result, history and memory content. `noteCoverage` describes whether the exact note fitted. The note itself remains masked. Compare coverage with subsequent retrieval, repeated operations, reported tokens, and segment yields before adjusting budgets. In the provider body, `segment.previous` shows the previous technical outcome and `segment.provider` shows provider statuses observed in the current segment up to that request.

For redundancy calibration, `textReferences` and `argumentReferences` count links to original values already represented in the request. `duplicateBytes` measures savings against the same selection before sharing. `reinvestedBytes` measures extra request bytes accepted after the initial compact selection. Compare these with the selected history and memory counts. A protected content table is masked in the trace and remains available to the model that received the request.

Telegram `send_part` entries carry the action ID when the current decision contract supplies it. An input ID identifies the conversation anchor. The action ID identifies a particular delivery attempt. Distinct actions may address the same input. An uncertain attempt remains attached to its original action across recovery.

The interpreter records format, action validation, transport, and quota failures separately. Follow the selected provider format, rejection path and code, bounded repair, accepted plan, and ordered calls. Compare the input acknowledgement with the action receipt. A reactive reply can fail the eligibility check before transport. A confirmed Telegram receipt carries an action and event link where applicable. `repeat` records an explicit `again` choice. `segment_yield` records the technical reason, resource counters, and any resume time. `plan_resume` identifies work resumed from an accepted plan. An interrupted or unavailable read has its own diagnostic outcome. An operation that may already have taken effect retains its uncertain outcome. See the [Agent Core](agent-core.md) and [decision outcomes](decision-integrity.md) for the distinction.

The archived baseline uses the parser and authority rules of its source revision. The current runtime records a format repair as its own attempt and supports a compatibility shorthand for earlier providers. The protected quality probe tests ordered, actionable synthetic plans without dispatching tools or changing the wake alarm. The protected memory status is the diagnostic source for the separate Dreaming cycle log.

## Access and boundaries

The trusted recovery client signs a short-lived, path-specific read with a separate Ed25519 identity. The public host has the verification key for that reader. The recovery repository documents local access. The running Miss Lea program can explicitly call the private wake channel method **io.readTrace(number)** for a prior wake or **io.readTrace(0)** for the retained index. This is a JavaScript diagnostic interface. A read does not append the trace to history or memory.

Treat records as private correspondence. Redaction precedes persistence. It covers host credentials, credential-shaped fields and strings, nested JSON, sensitive arguments, URLs with capabilities and sensitive provider results. Status-only receipts stand in for sensitive payloads, including exact unpublished intentions read through `work`. Redaction counts flag transformations. A redacted JSON string may have normalized whitespace. Never use free-form input to submit credentials. No recognizer can classify an arbitrary unlabelled phrase as a password. Private records never belong in issues, releases, Actions output or public documentation.

## Retention and failure

A separate SQLite object stores authenticated encrypted batches bound to wake, position and expiry. The private diagnostic retention default is 72 hours and can be set using the host binding `TRACE_RETENTION_MS`. Existing deadlines remain in force. The archive returns `nextCursor` for the next signed path `/runtime-trace/{wake}/{cursor}`. Wake zero lists archived wakes. `observe` returns scoped lifecycle metadata with an event offset. Completion requires a continuous recorded sequence through the actual finish.

Writes run in the background. Capture budgets are 1 MiB per technical segment or 8 MiB per legacy wake. An aggregate read admits up to 16 MiB of encrypted batches. Sequence gaps, interrupted segments without a terminal receipt, capacity limits, and capture errors can make the record partial. Check the completion flag and segment coverage before drawing conclusions. A deployment that replaces the agent can change instrumentation. Verify source continuity separately. Evidence covers observed requests and receipts.

See the [host](../runtime/src/free_host.mjs), [recorder](../runtime/src/trace.mjs), [interpreter](../runtime/src/agent.mjs) and [offline tests](../runtime/test/trace.mjs).
