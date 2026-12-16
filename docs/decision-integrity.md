# Decision execution

The [interpreter](../runtime/src/agent.mjs) validates the full decision before dispatch. Miss Lea keeps her original identity and purpose. Only the current validated decision can issue commands. The [Agent Core](agent-core.md) describes the native function, structured output, compatibility and bounded repair paths. The executor reads live inputs and durable receipts. Runtime Trace is a separate diagnostic record.

Native and structured requests use ordered `actions` with `tool` and `arguments` per entry. The compatibility path accepts an `actions` array with an `action` discriminator, or one action with its arguments at the top level. One nonblank string under `reply`, `send` or `remember` is also recognized. The JSON parser checks raw strings for duplicate keys. A provider SDK that already converted JSON to an object may have discarded duplicates.

Unknown actions, unsupported arguments, invalid control fields and conflicting clock choices reject the batch before effects. An omitted or explicitly null `afterMs` selects the existing idle schedule. The broker and individual tools validate provider-specific details. A malformed attempt can receive a bounded correction before any execution. Provider availability failures can use the next configured route. The trace retains the response after redaction, its validation or dispatch outcome, ordered calls and receipts.

GitHub decisions use a REST path beginning with `/`, such as `/contents/README.md` for the default repository. A filesystem path triggers format correction. The broker still checks the resulting endpoint against its credential and repository scope.

## Context and delivery

The [Context Builder](../runtime/src/context-builder.mjs) builds the provider request at each attempt. It keeps new events and their roles, accepted decisions and current-wake receipts, earlier dialogue, and selected Living Memory recollections in distinct fields. Current inputs are excluded from earlier dialogue by update ID. Each request measures serialized UTF-8 bytes including the provider framing and system instruction. Large optional results and crowded sections carry explicit omission indicators. The experience ID and dialogue sequence are references for bounded reads. Earlier outputs and memories are evidence for continuity.

`reply` binds to an eligible Telegram event in the current wake. One pending owner event suffices for shorthand. Explicit `event_id` selects among multiple inputs or addresses a current message from another chat. An explicit `chat_id` must match the selected event. The host claims the event before dispatch. A definite pre-delivery failure reopens eligibility. A confirmed, partial or uncertain outcome closes it and remains visible to later decisions. An archived event cannot authorize a reply.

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
