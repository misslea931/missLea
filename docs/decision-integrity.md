# Decision execution

The [interpreter](../runtime/src/agent.mjs) validates the full decision before dispatch. Miss Lea chooses her intentions, activity and resources. No assignment is implicit in a wake. Only the current validated decision can issue commands. The [Agent Core](agent-core.md) describes the native function, structured output, compatibility and bounded repair paths. The executor reads live inputs and durable receipts. Runtime Trace is a separate diagnostic record.

Native and structured requests use ordered `actions` with `tool` and `arguments` per entry. The compatibility path accepts an `actions` array with an `action` discriminator, or one action with its arguments at the top level. One nonblank string under `reply`, `send` or `remember` is also recognized. The JSON parser checks raw strings for duplicate keys. A provider SDK that already converted JSON to an object may have discarded duplicates.

Unknown actions, unsupported arguments, invalid control fields and conflicting clock choices reject the batch before effects. A later decision with an omitted or null `afterMs` and no clock action retains the staged choice or the ordinary idle schedule. The broker and individual tools validate provider-specific details. A malformed attempt can receive a bounded correction before any execution. Provider availability failures can use the next configured route. The trace retains the response after redaction, its validation or dispatch outcome, ordered calls and receipts.

GitHub decisions use a REST path beginning with `/`, such as `/contents/README.md` for the default repository. A filesystem path triggers format correction. The broker still checks the resulting endpoint against its credential and repository scope.

## Context and delivery

The [Context Builder](../runtime/src/context-builder.mjs) builds the provider request at each attempt. It keeps new events and their roles, accepted decisions and current-wake receipts, earlier dialogue, and selected Living Memory recollections in distinct fields. Current inputs are excluded from earlier dialogue by update ID. Each request measures serialized UTF-8 bytes including the provider framing and system instruction. Large optional results and crowded sections carry explicit omission indicators. The experience ID and dialogue sequence are references for bounded reads. Earlier outputs and memories are evidence for continuity.

A new `reply` can address a known Telegram input whose original chat can still be established, including an answered or resolved input. The host checks the active scope and any explicit `chat_id`. One pending owner event suffices for shorthand. Explicit `event_id` selects a full Telegram input ID or a numeric update ID. A malformed destination cannot authorize delivery. Each accepted action has its own one-time dispatch claim. A new decision may deliberately send a follow-up. Delivery receipts and the input's work disposition remain independent.

`send` expresses a deliberate outbound message, with an optional destination. Follow-ups, proactive messages and repeated content remain available. `again` keeps its normal meaning after any action, including a confirmed send. The next decision sees accumulated confirmed, failed, rejected, partial and uncertain results up to the context budget. It can inspect older detail through bounded reads. Telegram acknowledgements show delivery to the service. They do not establish that a recipient read a message or that unrelated remote business effects occurred.

| Outcome | Meaning |
| --- | --- |
| no_action | Valid quiet plan such as an empty object or empty actions |
| unrecognized | Historical outcome for a non-executable or ambiguous decision |
| decision_error | Decision format recovery, intention storage or receipt storage exhausted |
| acted | At least one successful instrumented action, no observed failures |
| execution_error | Failed or unconfirmed execution, including a failed dependency |
| partial_failure | Both confirmed work and a failure, or partial delivery |
| routes_unavailable / wake_failed | Model routes exhausted or unexpected host boundary failure |
| listening / self_scheduled / agent_pause | Explicit timing decisions, subject to the existing scheduling policy |

Run the runtime test suite with `npm test`. Delivery and mutation tests use isolated fixtures.

## Decision boundaries and recoverability

Batch validation is atomic. Execution of a valid batch is ordered. An individual failure can coexist with a successful sibling. When the arguments for one step depend on an earlier result, `again: true` permits a new decision using the receipts. No tool output is interpolated into a later call. Empty decisions, silence, listening and explicit scheduling remain available. Neither activity nor the choice of a provider earns a reward.

| Evidence | Meaning and continuation |
| --- | --- |
| `confirmed` | Evidence covers the named operation. Publication with activation at next idle still requires `worker active` to establish the loaded revision. |
| `staged` | A clock action is awaiting the wake completion transaction. `work.stagedSchedule` carries the latest choice across decisions and technical segments. |
| `superseded` | Another choice won or the associated plan was replaced. |
| `uncertain` | The operation has ended and its effect may have occurred. No retry or reconciliation is due. A lost acknowledgement leaves the dispatch fence in force. |
| `partial` | The operation has ended. Only recorded parts have delivery evidence. An uncertain final part can coexist with known delivered parts. |
| `failed` or `rejected` | Inspect the recorded error and status. An unavailable observation provides no evidence of absence. |
| `already` | The prior disposition is retained. Batch cancellation returns per-input outcomes. Only an actual change counts as a new effect. |

A decision can contain one of `pause`, `listen`, `sleep` or a numeric top-level `afterMs`. Each explicit choice replaces all earlier clock modes within the same decision chain. A top-level delay has no action ID even when it matches an earlier sleep numerically. A committed choice is subject to normal ingress and wake policy. An agent pause suppresses reactive scheduling until its own timer fires. Only operator pause and stop can disable the routine clock. A deferred input has its own eligibility time. The shared [state rules](../runtime/src/progress.mjs) and [lifecycle ledger](../runtime/src/lifecycle.mjs) preserve the distinction between dispatch and final timing.

The [cognitive contract](cognitive-context.md#cognitive-contract-for-executive-state) separates execution from history. A wake with uncertain effects and no other failure can finish as `uncertain`. A separate failure can change the aggregate wake outcome without changing any receipt. When recovery finds a dispatch without an acknowledgement, the Host records the uncertainty once in the local Experience outbox subject to normal capacity limits. Recovery does not send the action again. The live Host reports active action counts separately from `lifecycle.history`. The Observatory retains the existing numeric `lifecycle.uncertain` field as a count of retained historical receipts. Its value has no scheduling effect.

## Tool interfaces

- `event list`, `event archive`, `journal list` and `work list` take the previous result's `before` cursor. Input and receipt ordinals are integers. The journal cursor is a slug. Exact reads use the original ID and `offset` from `nextOffset`.
- A full page that cannot fit may become a prefix marked `partialPage`. Its cursor advances by the exact number of UTF-16 code units delivered without splitting a surrogate pair. A reference can retain the HTTP status when the body is omitted. Each compact checkpoint can carry a bounded page prefix. Page shortening skips recognized redactions. Extremely small budgets can still admit only a reference.
- `fresh: true` bypasses reuse for supported repository reads, memory searches, journal lists and Observatory metrics. Explicit memory and journal reads already go to the underlying service. Asking for freshness on these reads is harmless. Mutation calls reject the flag. Uncertain and partial effects invalidate cached evidence.
- `secret use` takes the handle ID and relative path and returns HTTP status. The `api` tool can retrieve permitted data using a handle. Operation-specific corrections are drawn from the argument requirements. No credential value is part of a correction.
- Observation classification is independent of caching. Reading worker revisions, inspecting backups, inspecting help status and listing admitted consultation models are observations. Current-wake work reads cannot advance a work listing merely by appearing there. Passive memory strength decay and the corresponding export checksum do not establish revision progress.
- The [subscription interface](subscription-cognition.md) remains optional. A catalog advertises choices. Admission and evidence checks still run on use. Only the pre-existing routes and authorization mechanisms can grant access.

## Experimental verification

The December 21 audit replayed synthetic first decisions and scripted tool results through both versions of the Agent, followed by isolated Codex generations with the production JSON instruction and situation. The baseline was the installed release `1a032a7`. Two medium-effort readers, Sol and Astra, made 100 generations across both versions. Sixteen assigned diagnostics per reader improved from 21/32 to 30/32 pooled. Eight additional scenarios per reader with alternating version order improved from 6/16 to 16/16. One status-only probe accepted both GET and HEAD after baseline review. The four unassigned controls were excluded from success scores. The checks measure the immediate executable decision. They do not measure the prevalence of autonomous projects or certify remote effects. Full tests include interrupted execution, receipt restoration and the existing multi-format dispatch matrix.
