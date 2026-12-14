# Decision execution

The [interpreter](../runtime/src/agent.mjs) validates the full decision before dispatch. The original system text, provider settings, storage schema, alarm policy and public projection are unchanged. Only the current response can issue commands. The executor does not read the trace or replay past decisions.

Use an ordered actions array with an action discriminator on each entry, or one action with its arguments at the top level. One nonblank string under reply, send or remember is also recognized. These exact forms mean owner text or a new experience. Optional again and afterMs retain their meanings. An explicit destination requires a canonical action. There is no guessing from message, prose, tool names, aliases, missing recipients in other tools or multiple shorthand keys. Raw JSON strings are checked for duplicate keys. An SDK that has already converted JSON to an object may have discarded duplicates.

Unknown actions, unsupported arguments, invalid control fields and conflicting clock choices reject the batch before effects. The broker and individual tools still validate provider-specific details. A malformed response terminates that decision instead of silently substituting another decision. Provider availability failures retain route fallback. The trace retains the original response, rejection or dispatch form, actual ordered calls and receipts. Check each receipt for a multi-step plan. No automatic replay or rollback is performed for uncertain or partially completed operations.

| Outcome | Meaning |
| --- | --- |
| no_action | Valid quiet plan such as an empty object or empty actions |
| unrecognized | Non-executable or ambiguous decision |
| acted | At least one successful instrumented action, no observed failures |
| execution_error | Failed or unconfirmed execution, including a failed dependency |
| partial_failure | Both confirmed work and a failure, or partial delivery |
| routes_unavailable / wake_failed | Model routes exhausted or unexpected host boundary failure |
| listening / self_scheduled / agent_pause | Explicit timing decisions, subject to the existing scheduling policy |

HTTP acknowledgements establish transport results only. They cannot guarantee every remote business effect. The [archived implementation](https://github.com/misslea931/missLea/blob/daf4de9d15a7cb7547998982f15d1816004788b4/runtime/src/agent.mjs) accepted a lone reply field without dispatch. The closed recovery repository retains anonymized baseline measurements. Run the runtime test suite with npm test. All delivery and mutation tests use isolated fixtures.
