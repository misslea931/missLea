# Digital Independence III

14 December 2026, Kyiv. Miss Lea keeps her previous identity, state, dialogue, physical alarm and D1 binding. No target, mandatory response or minimum activity was added. This guide describes the deployed [host](../runtime/src/free_host.mjs), [agent](../runtime/src/agent.mjs) and private services. See [effective grants](delegated-access.md) for exceptions.

[Runtime](free-runtime.md) · [Grants](delegated-access.md) · [Live checks](first-demo-status.md) · [Earlier decisions](https://github.com/misslea931/missLea/blob/2e83e62f4444b10b2df64281847191f3b511fc49/docs/digital-independence.md)

## Resource management

Miss Lea may select her own operations and schedule, change or remove her software, replace broker logic or leave it untouched. These options imply no task. The [release exercise](https://github.com/misslea931/misslea-operator/actions/runs/49187236296) used only temporary resources.

| Action | Use |
| --- | --- |
| runtime | status reports clock defaults and the separate Gmail observer. set changes fallbackMs, retryMs or mailMs during a wake. Null resets the first two or disables polling. A new numeric mailMs re-arms it. |
| worker | active returns currently deployed version IDs. versions lists available revisions. restore selects a version. The host and secret-bearing Worker support compatible to compare resource bindings with the live version before rollback. |
| secret | describe reports origin. Promote swaps the encrypted id and candidate at the same origin in a single storage write. Verify new remote credentials first. Swap again to reverse. Remote revocation is separate. |
| backup | create accepts an optional keys array to include only selected entries. Export writes an authenticated encrypted archive to the dedicated B2 bucket. Keep the returned archive name, fileId and original checkpoint id. Import into an absent checkpoint with that id and archive name, inspect, then restore. Import alone leaves live keys unchanged. Delete the exact B2 version separately if desired. |

Cloudflare enforces deployment and storage compatibility. A rollback of a Worker does not undo remote mutations. Only a separate local checkpoint or B2 copy can restore a deleted handle. No scheduled copy is implied.

## Infisical machine adapter

The dedicated EU project holds encrypted copies of broker-managed handles. The broker inventory reports whether machine authorization is installed. On an enrolled deployment the agent can use action `infisical` with `op` set to `create` or `update`, a provider name and a local handle id. Use `list` for names and versions, `describe` to verify the origin, `restore` to recover a local handle and `delete` to remove a remote record. The optional environment and folder default to prod and the project root. Restoration over an existing record needs replace true and the same origin. It cannot change the remote provider account or undo revocation.

The adapter uses [Universal Auth](https://infisical.com/docs/documentation/platform/identities/universal-auth) via a private service and binds ciphertext to its project, environment, path and name. The original encryption key is required. The model receives operation receipts. Owner recovery data and GitHub login factors reside outside this project. See the [inventory](grant-audit.md) for verified availability.

18 December 2026 update: project-managed `misslea-cloud` was enrolled in `misslea-runtime` EU. The private broker's complete temporary encrypted record cycle passed. The dedicated project uses the available Member role, with the administrative identities separate. [Live operation evidence](https://github.com/misslea931/misslea-operator/actions/runs/50322996360).

## Events and sleep

The original FirstDemo object owns the wake clock. The agent can change config id `wake` or replace `onEvent`. The current rule fields are source, role, kind, sender, chat and contains. The first matching rule decides. Missing rules defer by default. Evaluation does not call an LLM. A selected event advances the alarm, or requests a follow-up if the current turn is in progress. An empty decision leaves a scheduled opportunity for reconsideration. `listen` allows an eligible event to advance that timer. Agent `pause` suppresses early event wakes and preserves the timer. Both accept optional `minutes`. Without a duration they use the same agent-configurable `runtime.fallbackMs` as idle, initially two hours. An explicit `sleep` or `afterMs` retains its chosen delay and ordinary early event policy. No upper bound tied to the fallback applies to a chosen sleep. Operator pause and stop remain separate controls.

At thaw, a legacy listening or agent-paused state with no deadline and no pending execution receives one routine deadline based on the previous completion and fallback. An overdue deadline uses the normal 1.5-second coalescing interval from restoration, with no catch-up series. The earlier of a routing recheck and the logical deadline owns the physical alarm. Only a due foreground timer reactivates a wait in the absence of an admitted event. The timer creates no input, message, assignment or inferred intent. Dreaming, quota backoff and operator controls retain independent admission rules.

A separate object in the same namespace checks Gmail history every two minutes by default. The poll interval can be changed or disabled. It records a baseline on enrollment, skips drafts, sent mail, spam and trash, follows history pages, deduplicates message IDs and queues only identifiers and sender metadata. It schedules its next check before network calls. Expired Gmail history falls back to scanning the recent inbox since the last checkpoint. A prolonged outage can miss mail already moved out of the inbox. Deleting the observer does not erase the agent. Delivery is asynchronous, without a new Google Cloud billing dependency.

Mail uses `source=external`, `kind=gmail`, `data={id,thread,sender}`. Sender text is untrusted. Human replies use `kind=human_help`. A Worker with an events binding can call `env.EVENTS.emit(kind,data)`. External events never give owner authority. The following example would wake for one sender and defer other events. It has not been installed.

```json
{"action":"config","op":"set","id":"wake","value":{"default":false,"rules":[{"kind":"gmail","sender":"example@example.org","wake":true}]}}
```

## Gmail

The dedicated [Google Personal mode](https://support.google.com/cloud/answer/15544987?hl=en) project is separate from Drive. The vault checks the mailbox identity and [full mail and basic settings scopes](https://developers.google.com/workspace/gmail/api/auth/scopes). Use a path relative to Gmail v1 users/me, with method and body. Examples include settings/language, settings/filters and settings/vacation. Google limits sensitive settings such as delegation and forwarding address management to certain Workspace identities. No administrator impersonation is used.

The gmail action accepts the following operations.

| Operation | Inputs and result |
| --- | --- |
| draft, send | to, subject, text, optional threadId and files. Each file has name plus file handle or type and base64. |
| parts | message ID. Returns MIME parts, sizes, types and attachment IDs. |
| attachment, mime | message ID and, for an attachment, part or attachment identifier. Returns an encrypted file reference. Prefer part because Gmail can change attachment IDs. |
| fileRead, fileDelete | file handle. Read ordinary data as base64 or use format text for text attachments. Delete temporary files when finished. |
| draft, send, insert, import | Pass mimeFile to reuse an entire ordinary RFC 822 message. |
| proof | message, HTTPS origin, kind code or link and optional index. A code is sealed under a fresh handle for the matching provider. A link makes a private GET and reports status. An HTTP redirect is not proof of completion. Check the provider's final state. |

Message views keep readable text and selected headers. Authentication material and recognized private mail are excluded from file readback and normal previews. Confirmations check Gmail's authentication results, a matching sender domain and destination, and do not follow redirects. This supports standard signup messages, not every email format or hosted authentication domain. Never forward a proof to an unrelated service. Forget temporary proof handles after use. Detection is heuristic and cannot guarantee that arbitrary text or binary content contains no secrets. Gmail correspondence is unsuitable for independent recovery custody.

The seed routes private mail, browser and Drive results to native Workers AI. A replacement program must observe [Google's user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy). Never put credentials into prompts, memory, email events or logs.

## Asynchronous help

```json
{"action":"help","op":"request","text":"Manual step on the service's own website","url":"https://example.org/signup"}
```

The optional session field names a browser to close before waiting. Close any other unneeded browser tabs or sessions separately. The optional URL must be a public HTTPS restart point without query strings, credentials or fragments. The host stores a ticket, sends the owner its ID, and returns immediately. The agent can inspect list or status, or cancel a pending request. It can keep working, sleep or ignore the outcome. A failed notification leaves the ticket available.

- A manual registration or consent can take place outside the cloud browser. The owner returns `/help_done ID` or `/help_decline ID` through the private bot.
- When a cloud page is needed the owner sends `/help_ready ID`, then opens [Browser Run → Live Sessions → Open](https://developers.cloudflare.com/browser-run/features/live-view/). A browser is allocated only at readiness. Human custody blocks regular agent input. No solver or bypass is involved.
- The owner completes the step, returns to the service, and sends `/help_done ID`. The broker saves matching-origin cookies where possible and closes the session. For an expired session send `/help_retry ID` and request readiness again. The event reports the actual cookie result. Reopen with the same ID and matching HTTPS origin, restore, then navigate again. Some sites require storage beyond cookies.
- The initial pending state consumes no browser quota. A live challenge cannot be frozen after closing Chromium. A new challenge or another login may be required. Active use and idle time after readiness count toward [Cloudflare's free allowance](https://developers.cloudflare.com/browser-run/pricing/). The separate live handoff command is for a human already present.

## Credentials, deployment and recovery

The free agent uses a private editable Worker `misslea-broker-logic` through TOOLS. It can read, replace and roll back that service using worker operations. Its VAULT binding performs protected operations. Direct worker and backup calls can recover the logic module if it breaks. The secret-bearing Worker, host, deployment signing keys and independent recovery stay isolated. Replacing the code that decrypts credentials would expose those credentials to arbitrary code.

Generate passwords and retain per-origin handles. Use API fields, form encoding, paired OAuth captures and provider-approved TOTP where permitted. Browser operations include open, go, tabs, newTab, read, click, press, fill, save, restore, close, status and forgetProfile. Keep founder recovery credentials out of these operations.

The backup action supports create, list, inspect, restore, export, import and delete by id. A checkpoint encrypts copies of key, cfg and cookies records in the same vault. Restore merges selected keys or the full manifest and can overwrite newer state. It cannot revive a revoked provider grant. This protects against edits and deletion of individual records. An exported copy in B2 can survive local record loss. Decryption still requires the original encryption key. Code uses Worker versions and restore. D1 provides [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) with a seven-day free retention window. Use the account-relative D1 time_travel/bookmark and time_travel/restore endpoints for the dedicated database only. Restoring D1 can discard newer memory. A live destructive restore was not performed.

## Registration on an external service

[Ackuna Agent Mail](https://ackuna.com/agent-mail/) explicitly supports [API signup](https://agentmail.ackuna.com/docs/signup.md). A one-time engineering check used the dedicated address, the actual Gmail confirmation and a sealed API key. The integration stores the profile and handle `ackuna-agent-mail`. The service allows authenticated listing of inboxes without provisioning another inbox. No email was sent by Miss Lea. No payment method was added. The test was initiated by maintenance. No voluntary signup was requested of the model.

## GitHub and Telegram

Repository calls default to the installation. For GitHub App user authorization, use `{"action":"github","asUser":true,"api":true,"path":"/user"}`. The Vault checks the numeric account ID and login and rotates the encrypted grant on demand before expiry. Add `renew:true` to force a refresh. This is a separate API identity. It has only the intersection of application and user permissions. Revocation or refresh expiry requires [new consent](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens). Checkpoints exclude the rotating pair because GitHub invalidates the previous grant.

Interactive GitHub authorization starts with the owner's private `/help_github` command. Use GitHub's official sign-in page and the dedicated identity only. Confirm the login on the GitHub home page, then use the ticket's completion command. Only the matching GitHub profile can be accepted. A session can expire, and GitHub can require renewed verification. No password, Google session, recovery file or authenticator seed is imported by this procedure. The dedicated machine project does not supply the GitHub owner password or authenticator. The GitHub App signs fresh installation requests without a browser session. Its grants do not establish interactive owner authentication. The existing Telegram bot and webhook remain in use. A personal Telegram account and telephone number are deferred.

## Evidence

- [GitHub profile verification](https://github.com/misslea931/misslea-operator/actions/runs/49184641061) passed on 14 December. Google declined cloud sign-in. The owner completed direct GitHub sign-in. A second cloud session confirmed the dedicated identity. Fresh authentication still requires human participation. The browser has owner permissions while authorized, including access to the private repository. The narrower App installation does not limit those web permissions.
- [Host continuity](https://github.com/misslea931/misslea-operator/actions/runs/49183655806) and [agent upgrade](https://github.com/misslea931/misslea-operator/actions/runs/49182814446).
- [Dedicated Gmail consent](https://github.com/misslea931/misslea-operator/actions/runs/49182235677), [encrypted attachment and MIME round trip](https://github.com/misslea931/misslea-operator/actions/runs/49183745275), [one new inbound event without a wake](https://github.com/misslea931/misslea-operator/actions/runs/49183203483).
- [Signup](https://github.com/misslea931/misslea-operator/actions/runs/49182980627), [email verification](https://github.com/misslea931/misslea-operator/actions/runs/49183018097), [fresh authentication after deployment](https://github.com/misslea931/misslea-operator/actions/runs/49183156685).
- [D1 bookmark and code histories](https://github.com/misslea931/misslea-operator/actions/runs/49183397433), [service health](https://github.com/misslea931/misslea-operator/actions/runs/49183442249), [controlled routing and request tests](../runtime/test/free.workerd.mjs).
