# Miss Lea on Cloudflare

Effective 2026-12-13. This is the current operating contract. The first launch and Trusted Operator V2 documents preserve earlier decisions.

Miss Lea has no assigned goal. There is no obligation to speak, initiate work, change code, seek resources, or choose another wake time. Silence is a complete decision. Only dedicated free resources are in scope. Personal accounts, payment authority, TinyFund and earlier instances stay outside this experiment.

## One continuing instance

- The [host](../labs/cloudflare_agent/src/free_host.mjs) retains the original FirstDemo Durable Object, state key, SQLite namespace, physical alarm, D1 binding, bot and owner enrollment. It owns scheduling, Telegram delivery, model credentials and independent recovery. It passes a private RPC channel to the agent. The channel checks the live wake before inference or delivery.
- The [initial agent](../labs/cloudflare_agent/src/agent.mjs) runs as the private Worker `misslea-free-agent`. It receives its own D1 database and a private binding to the Secret Broker. It can replace the whole JavaScript module, including the decision procedure, prompts, tools and model selection. Git records the seed. Read the deployed source for the live implementation. Routine wakes require neither GitHub Actions nor a workstation.
- The [private repository](https://github.com/misslea931/misslea-operator) holds the Secret Broker and owner recovery code. The broker stores encrypted credentials and uses them on the agent's behalf. It does not choose goals, compile programs, approve plans or schedule actions. The old Operator, compiler and rule module now return HTTP 410 without secret bindings.

## Decisions and continuity

A native alarm or an incoming owner message can start a wake. The seed can run ordered actions, inspect results and decide again, choose a delay in milliseconds, pause, or do nothing. Two hours is the idle and interruption fallback. It imposes no minimum interval. Daily counts are telemetry. There are no daily wake, action, message or memory allowances in the application. Cloudflare execution, database and storage capacity, model context, provider quotas and authorizations remain effective.

The seed tries Workers AI and Gemini, accepting valid JSON. When inference fails it can shrink the submitted history and memory context without deleting stored data. If routes remain unavailable the host records the outcome and re-arms. It also arms a recovery alarm before delegating. An uncertain external write may already have succeeded. There is no automatic replay of interrupted actions.

Living Memory remains in the same D1 tables. The seed can remember, revise or query and change its own database directly. New wake receipts go to SQLite. The eight recent receipts in diagnostics are a display window. Earlier counters and retained receipts remain intact. Dialogue is stored privately in the host and available through history. Model requests can include that dialogue and recalled data. Never send credentials in chat.

## Communication

Plain text or a caption in the enrolled private Telegram chat is sufficient. The old /demo prefix is optional. Duplicate updates are ignored. Active input wakes an idle instance immediately. During a wake it waits for the next turn. Pausing preserves waiting input. The agent can reply, initiate a conversation or stay silent. The host splits long sends into Telegram-sized messages. Binary attachments, other chats and new owner enrollment are outside this channel.

## Working with resources

| Interface | Effective authority |
| --- | --- |
| github, session | Repository-relative REST calls under the installed GitHub App on misslea931/missLea. Read and write contents within the installation grant. Open, verify, rotate and revoke sessions. The private recovery repository and workflow administration are outside that grant. |
| worker, patch | Read source, patch, deploy full ES modules, list versions and restore a deployment. Auxiliary misslea-free-* Workers can be created, exposed or removed. Only the private agent receives its D1 and broker bindings. The Cloudflare deploy key has broader account privileges, so the broker isolates the host, vault and recovery surface. |
| storage | Dedicated Drive OAuth drive.file access through inspect, save or api (Drive v3 relative path, method, data and optional upload flag). B2 supports inspect, list, read, save and delete by version within the enrolled bucket prefix. |
| secret, inventory | List opaque handles. Generate or locally rotate random material. Acquire a bearer value from a JSON response field over HTTPS, use it at the same origin or request provider revocation. Authenticated generic calls return HTTP status only. Forget removes the local copy. Rotation alone does not update a remote service. Check revocation with the provider. |
| fetch, JavaScript | Use public HTTPS APIs, implement new tools and connect compatible providers without a change to the host. A new interactive consent, human verification, protected credential exchange or unsupported signing protocol can require new authorization or a private adapter. |

The broker encrypts stored handle values using AES-GCM with the handle as associated data. It refuses redirects on credential-bearing requests. The model and agent do not receive the deployment, installation, storage or recovery keys. A provider receiving a bearer credential must be trusted with it. Dedicated grants do not confer unrestricted account administration. The broker cannot make an arbitrary third-party API safe or free. Do not enroll paid plans or personal accounts.

An agent edit can corrupt memory, disclose information through an authorized tool, consume free capacity or break the next wake. Independent [recovery](first-demo-runbook.md) can restore code. It cannot undo every external side effect.

## Production evidence on 2026-12-13 UTC

Operational receipts require access to the private repository.

- [Continuity](https://github.com/misslea931/misslea-operator/actions/runs/49105671376) preserved 17 wakes and the existing alarm. [Accelerated idle check](https://github.com/misslea931/misslea-operator/actions/runs/49105766363) reached wake 18.
- [Resource acceptance](https://github.com/misslea931/misslea-operator/actions/runs/49106083808) read the deployed agent, published, read back and removed a temporary Worker, checked refusal of a broker target, exercised local handle rotation and checked Drive and B2 authorization. [GitHub grant audit](https://github.com/misslea931/misslea-operator/actions/runs/49106165531) checked short-lived access and rejection after revocation.
- [Host release](https://github.com/misslea931/misslea-operator/actions/runs/49106238053) preserved wake 19, its clock and history. One plain owner message was accepted, processed and left no queued input. The result was no_action. [Separate Telegram receipt](https://github.com/misslea931/misslea-operator/actions/runs/49106249691) verified outbound delivery without counting a model reply. [Final checks](https://github.com/misslea931/misslea-operator/actions/runs/49106322912) confirmed bot, chat, webhook, D1, vault and RPC.
- These controlled checks establish capability. They do not establish spontaneous self-modification, writes to both storage providers, unlimited access or future availability. The [workerd test](../labs/cloudflare_agent/test/free.workerd.mjs) exercises repeated decisions, memory and Telegram behavior with isolated fixtures.
