# Private runtime trace

The host records a separate, short-lived diagnostic history for each natural wake. The Stream of Experience and Living Memory use their own storage and retention. Trace entries stay out of automatic model context and public Observatory snapshots.

## Reconstructing one wake

Read a wake by number. Check the completion flag, event order, clock and source revision before interpreting the record. The start event holds the job, actual alarm trigger and available ingress routing receipts. A receipt can contain both the original routing result and the last policy recheck. A route-only alarm evaluates the hook without invoking the reasoning model. Each decision request records the effective provider body. The Context Builder carries the current situation, unfinished inputs, work decisions and receipts, selected past dialogue and recollections. The private context event records the request byte budget, retained counts and omissions before transmission. Earlier traces use the original job and context schema. The reply records the SDK's visible response, native function calls where present, usage and available finish metadata. Gemini stores visible parts and excludes private reasoning. Custom routes record the request and extracted response at the broker boundary.

The interpreter records format, action validation, transport and quota failures separately. Follow provider mode selection, validation, bounded repair, the accepted plan and its ordered calls. Compare the input acknowledgement and actual action receipt. A reactive reply can be rejected at the eligibility boundary before transport. A confirmed Telegram receipt carries an action and event link where applicable. A repeat can follow an explicit again flag. A technical retry uses the current decision boundary and the durable inputs still eligible for work. See the [Agent Core](agent-core.md) and [decision outcomes](decision-integrity.md) for the distinction.

The archived baseline uses the parser and authority rules of its source revision. The current runtime records a format repair as its own attempt and supports a compatibility shorthand for earlier providers. The production quality probe uses synthetic data in a separate authenticated readout. It exercises formatting without dispatching tools or changing the wake alarm.

## Access and boundaries

The trusted recovery client signs a short-lived, path-specific read with a separate Ed25519 identity. The public host has the verification key for that reader. The recovery repository documents local access. The running Miss Lea program can explicitly call the private wake channel method **io.readTrace(number)** for a prior wake or **io.readTrace(0)** for the retained index. This is a JavaScript diagnostic interface. A read does not append the trace to history or memory.

Treat records as private correspondence. Redaction precedes persistence. It covers host credentials, credential-shaped fields and strings, nested JSON, sensitive arguments, URLs with capabilities and sensitive provider results. Status-only receipts stand in for sensitive payloads, including exact unpublished intentions read through `work`. Redaction counts flag transformations. A redacted JSON string may have normalized whitespace. Never use free-form input to submit credentials. No recognizer can classify an arbitrary unlabelled phrase as a password. Private records never belong in issues, releases, Actions output or public documentation.

## Retention and failure

A separate named SQLite object stores AES-GCM ciphertext under a domain-separated HKDF key derived inside the host. Associated data binds each batch to its wake, position and expiry. The retention window is 72 hours from wake start. Reads exclude expired data. A dedicated storage alarm removes expired rows even during prolonged agent sleep. This alarm is independent of the agent and mail alarms. Platform recovery copies may have a separate lifetime.

Writes run in the background. A missing record, a sequence gap, an interrupted wake, a capture error or the 8 MiB per-wake ceiling limits the evidence. A marked partial record must not be used to conclude inactivity. A deployment that replaces the agent can change instrumentation. Verify source continuity separately. Provider internals and results outside the observed execution path are unavailable.

See the [host](../runtime/src/free_host.mjs), [recorder](../runtime/src/trace.mjs), [interpreter](../runtime/src/agent.mjs) and [offline tests](../runtime/test/trace.mjs).
