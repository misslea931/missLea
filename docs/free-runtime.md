# Miss Lea on Cloudflare

[Documentation map](index.md) · [Current release evidence](first-demo-status.md)

See the [current grant audit](grant-audit.md) for the deployed GitHub installation, Cloudflare data APIs, dedicated Drive and B2 bucket, credential retirement and cloud checks.

Effective 2026-12-14, revision 4.0. This is the current operating contract. The first launch and Trusted Operator V2 documents preserve earlier decisions.

**Freedom is the default.** Each remaining restriction needs a concrete reason. The risk of a bad decision about a delegated resource is insufficient. Miss Lea has no assigned goal. There is no obligation to speak, initiate work, change code, seek resources, or choose another wake time. Silence is a complete decision. Only dedicated free resources are in scope. Personal accounts, payment authority, TinyFund and earlier instances stay outside this experiment.

## One continuing instance

- The [host](../labs/cloudflare_agent/src/free_host.mjs) retains the original FirstDemo Durable Object, state key, SQLite namespace, physical alarm, D1 binding, bot and owner enrollment. It owns scheduling, Telegram delivery, model credentials and independent recovery. It passes a private RPC channel to the agent. The channel checks the live wake before inference or delivery.
- The [initial agent](../labs/cloudflare_agent/src/agent.mjs) runs as the private Worker `misslea-free-agent`. It receives its own D1 database and private bindings to the editable broker logic and isolated vault. See [Digital Independence III](digital-independence.md) for mail events, credentials, deferred human help and recovery. It can replace the whole JavaScript module, including the decision procedure, prompts, tools and model selection. Git records the seed. Read the deployed source for the live implementation. Routine wakes require neither GitHub Actions nor a workstation.
- The [private repository](https://github.com/misslea931/misslea-operator) holds the Secret Broker and owner recovery code. The broker stores encrypted credentials and uses them on the agent's behalf. It does not choose goals, compile programs, approve plans or schedule actions. The retired Operator and compiler are outside the execution path. The agent can inspect release versions and roll back compatible host and vault deployments.

## Decisions and continuity

A native alarm or an event selected by the agent can start a wake. See [event rules, mail and browser operation](digital-independence.md). The seed can run ordered actions, inspect results and decide again, choose a delay in milliseconds, pause, or do nothing. Two hours is the initial idle and interruption fallback. Miss Lea can change each interval independently during a wake. It imposes no minimum interval. Daily counts are telemetry. There are no daily wake, action, message or memory allowances in the application. Cloudflare execution, database and storage capacity, model context, provider quotas and authorizations remain effective.

Workers AI and Gemini are the initial decision routes. The agent can replace their order, models, providers and clients. The seed expects JSON decisions and skips a route for the rest of that wake after HTTP 401, 403 or 429. When inference fails it can shrink the submitted history and memory context without deleting stored data. If routes remain unavailable the host records the outcome and re-arms. It also arms a recovery alarm before delegating. An uncertain external write may already have succeeded. There is no automatic replay of interrupted actions.

Living Memory remains in the same D1 tables. The seed can remember, revise or query and change its own database directly. New wake receipts go to SQLite. The eight recent receipts in diagnostics are a display window. Earlier counters and retained receipts remain intact. Dialogue is stored privately in the host and available through history. Model requests can include that dialogue and recalled data. Never send credentials in chat.

## Communication

The authenticated Telegram webhook accepts delivered update types, including captions, media metadata, callbacks and group events. A private message from the enrolled owner has role owner. Other updates have role telegram and confer no owner authority. The old /demo prefix is optional. Duplicate update IDs are ignored. By default incoming messages stay queued until the next ordinary wake. Miss Lea controls early delivery via onEvent. Selected events arriving during a wake request a follow-up. The listen action removes the timer until a selected event arrives. The authenticated browser return command is handled outside the dialogue. Pausing preserves waiting input.

The agent may reply, initiate or remain silent. Owner text uses a split-send helper. Other destinations, Bot API methods, uploads and downloads are available through the bot channel. Raw method calls are outside the owner helper's delivery counters. Moving the webhook changes where future events go. Restore it to the original host using setWebhook to reapply its secret internally.

## Working with resources

See [delegated access and remaining boundaries](delegated-access.md) for the interface, verified grants, isolation rules, remaining implementation gaps and evidence.

The broker encrypts stored handle values using AES-GCM with the handle as associated data. It refuses to follow redirects on credential-bearing requests. The model and agent do not receive the deployment, installation, storage or recovery keys. A provider receiving a bearer credential must be trusted with it. Dedicated grants do not confer unrestricted account administration. The broker cannot make an arbitrary third-party API safe or free. Do not enroll paid plans or personal accounts.

An agent edit can corrupt memory, disclose information through an authorized tool, consume free capacity or break the next wake. Independent [recovery](first-demo-runbook.md) can restore code. It cannot undo every external side effect.

## Earlier production evidence on 2026-12-13 UTC

Operational receipts require access to the private repository.

- [Continuity](https://github.com/misslea931/misslea-operator/actions/runs/49105671376) preserved 17 wakes and the existing alarm. [Accelerated idle check](https://github.com/misslea931/misslea-operator/actions/runs/49105766363) reached wake 18.
- [Resource acceptance](https://github.com/misslea931/misslea-operator/actions/runs/49106083808) read the deployed agent, published, read back and removed a temporary Worker, checked refusal of a broker target, exercised local handle rotation and checked Drive and B2 authorization. [GitHub grant audit](https://github.com/misslea931/misslea-operator/actions/runs/49106165531) checked short-lived access and rejection after revocation.
- [Host release](https://github.com/misslea931/misslea-operator/actions/runs/49106238053) preserved wake 19, its clock and history. One plain owner message was accepted, processed and left no queued input. The result was no_action. [Separate Telegram receipt](https://github.com/misslea931/misslea-operator/actions/runs/49106249691) verified outbound delivery without counting a model reply. [Final checks](https://github.com/misslea931/misslea-operator/actions/runs/49106322912) confirmed bot, chat, webhook, D1, vault and RPC.
- These controlled checks establish capability. They do not establish spontaneous self-modification, unlimited access or future availability. The [workerd test](../labs/cloudflare_agent/test/free.workerd.mjs) exercises repeated decisions, memory and Telegram behavior with isolated fixtures.
