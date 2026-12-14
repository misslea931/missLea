# Private runtime trace

The host records a separate, short-lived diagnostic history for each natural wake. Public measurements, the model instruction, provider selection, tools, clock policy and Living Memory keep their previous contracts. No trace entry is automatically added to a model request. The public Observatory does not read the archive.

## Reconstructing one wake

Read a wake by number. Check the completion flag, event order, clock and source revision before interpreting the record. The start event holds the actual job. Each iteration records history and memory lengths and privacy routing. Each native model request records the effective model and body at the provider boundary. The user message contains the serialized job, history, memories and prior results. The reply records the original decision text or object exposed by the SDK, usage and available finish metadata. Gemini stores visible parts and excludes private reasoning. For custom routes the trace covers the agent request and extracted response at the broker boundary. Credentials injected inside providers are outside this boundary.

The interpreter records JSON, shape, transport and quota rejections separately. An accepted plan records its parsed value, dispatch form and ignored top-level fields. Follow the ordered calls, control decisions, tool receipts, exceptions, subsequent requests and final wake outcome. A repeat can follow an explicit again flag or a reduction in history and memory when routes fail. A received tool result can itself describe a failure. In the original baseline acted indicated entry into the execution branch. See [decision outcomes](decision-integrity.md) for the later receipt checks. A stop with no actions cannot establish the model's intent.

The archived baseline used the original parser, including permissive acceptance of objects with unrecognized keys. For example, a top-level reply field alone has no executable action. The current interpreter supports a narrow shorthand and records the original object before dispatch. No retry, synthetic stimulus, additional inference or automatic training is performed.

## Access and boundaries

The trusted recovery client signs a short-lived, path-specific read with a separate Ed25519 identity. The public host has only the verification key for that reader. There is no public list, export, write or wake operation in this interface. The recovery repository documents local access. The running Miss Lea program can explicitly call the private wake channel method **io.readTrace(number)** for a prior wake or **io.readTrace(0)** for the retained index. This is a JavaScript diagnostic interface. The model's existing JSON tools and instruction are unchanged. Only the current wake channel can request an earlier record. A read does not append it to history or memory.

Treat records as private correspondence. Redaction precedes persistence. It covers host credentials, credential-shaped fields and strings, nested JSON, sensitive arguments, URLs with capabilities and sensitive provider results. Status-only receipts stand in for sensitive payloads. Redaction counts flag transformations. A redacted JSON string may have normalized whitespace. Never use free-form input to submit credentials. No recognizer can classify an arbitrary unlabelled phrase as a password. Private records never belong in issues, releases, Actions output or public documentation.

## Retention and failure

A separate named SQLite object stores AES-GCM ciphertext under a domain-separated HKDF key derived inside the host. Associated data binds each batch to its wake, position and expiry. The retention window is 72 hours from wake start. Reads exclude expired data. A dedicated storage alarm removes expired rows even during prolonged agent sleep. This alarm is independent of the agent and mail alarms. Platform recovery copies may have a separate lifetime.

Writes run in the background. A missing record, a sequence gap, an interrupted wake, a capture error or the 8 MiB per-wake ceiling limits the evidence. A marked partial record must not be used to conclude inactivity. A deployment that replaces the agent can change instrumentation. Verify source continuity separately. Provider internals and results outside the observed execution path are unavailable.

See the [host](../runtime/src/free_host.mjs), [recorder](../runtime/src/trace.mjs), [interpreter](../runtime/src/agent.mjs) and [offline tests](../runtime/test/trace.mjs).
