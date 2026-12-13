# First autonomous Demo: operator runbook

**Current controls.** Use [Private Operator V2](https://github.com/misslea931/misslea-operator/actions/workflows/control.yml) on main. Choose status for authenticated state, providers for bounded metadata checks, pause or resume for intervention. An agent pause is valid. The rollback operation selects the pinned preceding host version and retains storage. If the host cannot answer, use the dedicated Cloudflare deployment history. Never create a second instance. Confirm the authenticated version after rollout, allowing a quiet interval for Durable Object propagation. The historical workflow below remains an independent recovery route. Its release evidence and SHA gates are version-specific.

Use this runbook for the isolated first Demo. The [launch contract](first-demo-launch.md) defines acceptance, and the [launch status](first-demo-status.md) records what has actually been verified. The November lab and TinyFund are outside this runbook.

## Check, pause, resume, stop

In the private Trusted Operator repository, open **Actions → Operator — First Demo manual release and controls → Run workflow**. Use `main`, select one operation, and enter the exact reviewed public commit SHA confirmed by the Demo's health and authenticated status. Do not enter tokens or chat IDs in the form.

| Operation | Effect and expected evidence |
| --- | --- |
| `status` | Read only. Confirm the current mode, wake count, and next native alarm. |
| `pause` | Owner pause. Confirm `mode: paused` and no physical alarm. Stored memories remain. Pause clears pending Telegram events. |
| `resume` | Resume an intentionally paused instance when the owner wants that, or re-arm a confirmed lost alarm after checking the exact source and Free capacity. Confirm `mode: active` and a future physical alarm. Do not resume a healthy instance or override the agent's own pause as a routine check. |
| `stop` | End this instance's experiment. Confirm `mode: stopped` and no physical alarm. The app refuses to resume a stopped instance; do not use this where a pause would suffice. |

`new` means the experiment has not started. `agent_paused` is a valid agent decision. A successful wake can choose no action and schedule another wake. A quota deferral is not a request to upgrade the plan. On `blocked`, get authenticated status before acting; if a control delivery is uncertain, inspect the resulting state rather than reissuing it. Do not replay an ambiguous model call or Telegram reply.

## First-time activation and verification

1. Confirm the dedicated Worker, pinned source, existing SQLite Durable Object, D1 memory, and private owner bot. Check current Free entitlements and available capacity before a release.
2. Run `probe` through the private Operator until both fixed routes have a current passing receipt. Before start, each route allows one probe per UTC day. A completed transport failure or timeout with no upstream HTTP response allows one retry that day. A passing route's same-day receipt remains valid when probing the other route again.
3. Run `check-memory` while the instance is `new`. Cloudflare runs four native alarms to write a synthetic fixture, recall and revise it through FTS5, read back its new revision, and confirm cleanup. This uses the dedicated Demo D1 and leaves no record for the agent to recall. Check for `passed` and four alarms. The operation has no inference and allows up to four attempts per UTC day. A failed check blocks activation until a new check confirms cleanup.
4. Run `activate-check` once. It verifies both provider receipts and the completed memory check, configures the dedicated Telegram webhook if empty, and schedules the first agent wake. The commissioning interval can shorten up to two neutral delays to 20 seconds within a five-minute window. Agent-selected sleep and pause, normal quota limits and quota deferrals apply throughout. After the window, the regular two-hour neutral cadence applies. Use `observe` for bounded read-only polling, then `status` for follow-up. Neither drives the agent's wakes.
5. The enrolled owner can send `/demo-ping` in the dedicated private bot chat. The next eligible alarm returns `Miss Lea Demo transport online.` and records a confirmed send without inference. Send `/demo <text>` for an event the model may act on. Both are accepted only from the enrolled owner in the private chat. A pending self-scheduled sleep or quota deferral can delay the reply.
6. Retain sanitized receipts for several native agent wakes and the restored steady cadence. Verify renewal of daily limits and quota deferral with controlled tests. Terminal `stop` can be exercised with a disposable local instance.

## Capacity, recovery and portability

Workers AI and the direct Gemini route use independent providers. Keep the dedicated Gemini project without billing and Cloudflare on its Free plan; there is no paid fallback. The Demo policy currently caps wakes and each provider route at 24 per UTC day, contextual recall per wake, and stored writes at 512. Provider entitlements can change, so check actual account usage and limits, and defer rather than enabling paid capacity.

Cloudflare currently hosts the alarm and durable stores; Telegram is the owner channel. The code separates model adapters and the Memory Manager from those providers. For a future migration, export the authorized memory and operational state privately, validate a replacement against synthetic fixtures, and confirm ownership, alarms and webhook routing before switching. Preserve the existing instance until the replacement is accepted. The runtime does not need control of the Trusted Operator or access to its credentials.

Keep public evidence limited to commit IDs, dates and summarized results. Keep credentials, private chat data and raw provider bodies out of notes, workflow inputs and logs.
