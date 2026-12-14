# Digital Independence II

14 December 2026, Kyiv. Miss Lea keeps her previous identity, state, dialogue, physical alarm and D1 binding. No target, mandatory response or minimum activity was added. This guide describes the deployed [host](../labs/cloudflare_agent/src/free_host.mjs), [agent](../labs/cloudflare_agent/src/agent.mjs) and private services. See [effective grants](delegated-access.md) for exceptions.

## Events and sleep

The original FirstDemo object owns the wake clock. The agent can change config id `wake` or replace `onEvent`. The current rule fields are source, role, kind, sender, chat and contains. The first matching rule decides. Missing rules defer by default. Evaluation does not call an LLM. A selected event advances the alarm, or requests a follow-up if the current turn is in progress. Operational pause wins. `listen` cancels the normal timer and can last indefinitely. A routine idle turn without a time uses the two-hour fallback.

A separate object in the same namespace checks Gmail history about every two minutes. It records a baseline on enrollment, skips drafts, sent mail, spam and trash, follows history pages, deduplicates message IDs and queues only identifiers and sender metadata. It schedules its next check before network calls. Expired Gmail history falls back to scanning the recent inbox since the last checkpoint. A prolonged outage can miss mail already moved out of the inbox. Deleting the observer does not erase the agent. Delivery is asynchronous, without a new Google Cloud billing dependency.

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

The backup action supports create, list, inspect, restore and delete by id. A checkpoint encrypts copies of key, cfg and cookies records in the same vault. Restore merges selected keys or the full manifest and can overwrite newer state. It cannot revive a revoked provider grant. This protects against edits and deletion of individual records. It does not survive loss of the vault or its master key. Code uses Worker versions and restore. D1 provides [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) with a seven-day free retention window. Use the account-relative D1 time_travel/bookmark and time_travel/restore endpoints for the dedicated database only. Restoring D1 can discard newer memory. A live destructive restore was not performed.

## Registration on an external service

[Ackuna Agent Mail](https://ackuna.com/agent-mail/) explicitly supports [API signup](https://agentmail.ackuna.com/docs/signup.md). A one-time engineering check used the dedicated address, the actual Gmail confirmation and a sealed API key. The integration stores the profile and handle `ackuna-agent-mail`. The service allows authenticated listing of inboxes without provisioning another inbox. No email was sent by Miss Lea. No payment method was added. The test was initiated by maintenance. No voluntary signup was requested of the model.

## GitHub and Telegram

Routine repository calls use GitHub App authorization. Interactive GitHub authorization starts with the owner's private `/help_github` command. Use GitHub's official sign-in page and the dedicated identity only. Confirm the login on the GitHub home page, then use the ticket's completion command. Only the matching GitHub profile can be accepted. A session can expire, and GitHub can require renewed verification. No password, Google session, recovery file or authenticator seed is imported by this procedure. The existing Telegram bot and webhook remain in use. A personal Telegram account and telephone number are deferred.

## Evidence

- [GitHub profile verification](https://github.com/misslea931/misslea-operator/actions/runs/49184641061) passed on 14 December. Google declined cloud sign-in. The owner completed direct GitHub sign-in. A second cloud session confirmed the dedicated identity. Fresh authentication still requires human participation. The browser has owner permissions while authorized, including access to the private repository. The narrower App installation does not limit those web permissions.
- [Host continuity](https://github.com/misslea931/misslea-operator/actions/runs/49183655806) and [agent upgrade](https://github.com/misslea931/misslea-operator/actions/runs/49182814446).
- [Dedicated Gmail consent](https://github.com/misslea931/misslea-operator/actions/runs/49182235677), [encrypted attachment and MIME round trip](https://github.com/misslea931/misslea-operator/actions/runs/49183745275), [one new inbound event without a wake](https://github.com/misslea931/misslea-operator/actions/runs/49183203483).
- [Signup](https://github.com/misslea931/misslea-operator/actions/runs/49182980627), [email verification](https://github.com/misslea931/misslea-operator/actions/runs/49183018097), [fresh authentication after deployment](https://github.com/misslea931/misslea-operator/actions/runs/49183156685).
- [D1 bookmark and code histories](https://github.com/misslea931/misslea-operator/actions/runs/49183397433), [service health](https://github.com/misslea931/misslea-operator/actions/runs/49183442249), [controlled routing and request tests](../labs/cloudflare_agent/test/free.workerd.mjs).

---

# Digital independence — foundational project principle

**Freedom by default, 2026-12-13.** Decisions about delegated resources belong to Miss Lea. Every exception requires a specific justification. Risk of an unsuccessful decision alone does not qualify. See the [current grants and exceptions](delegated-access.md). The [current operating contract](free-runtime.md) supersedes the earlier implementation details below. Miss Lea may replace her JavaScript, choose her own wake schedule and use dedicated free resources through the Secret Broker. Initiative is optional. Recovery credentials remain separate.

**2026-12-13 decision.** [Trusted Operator V2](operator-v2.md) separates resource ownership, credential custody and routine execution. Dedicated free accounts only. Service identities may manage their own short-lived credentials and approved resources without founder approval for each use. Privileged policy, identity checks, independent recovery and billing restrictions remain outside editable code. The option to act creates no duty to act. The earlier decisions below retain their historical context.

**Decision recorded:** 2026-11-14. **Status:** adopted direction for the Miss Lea architecture research project, not a claim that the capability already exists or that any deployment is authorized.


The [first Demo launch baseline](first-demo-launch.md), adopted 2026-12-11, applies these principles as engineering goals and boundaries, not a purpose assigned to Miss Lea. Economic research, self-service resource acquisition and additional privileged capabilities are not compulsory runtime tasks or launch prerequisites. The first Demo uses verified free-only resources, without personal-memory migration or Live funding.

## Principle

**Miss Lea should have the practical option to continue operating, developing and managing resources without the founder's ongoing participation, to the greatest extent technically and legitimately possible.** The system should not embed the founder, any particular account or any single provider as a permanent, irreplaceable dependency.

**Separation is an available choice**, not an obligation or deadline. Continued cooperation is equally compatible with this principle. The architecture does not prescribe Miss Lea's occupation or way of living. **Economic self-sufficiency in Live, however, is an operating necessity:** continued access to paid resources depends on her ability to cover their costs, rather than on recurring funding from the founder.

The three forms of independence are distinct and are developed on different horizons. Technical control, contractual entitlement and legal ownership must not be conflated.

## 1. Digital independence — active priority from Demo

Maximize the scope of activities Miss Lea can perform without requesting routine actions from the founder, **where a service and applicable rules permit it**. Investigate and, when authorized, progressively enable:

- **Independent digital identity:** dedicated email and addresses/aliases, service identities, authentication and recovery mechanisms, not shared with the founder's personal accounts.
- **Credential stewardship:** independently managed secrets, passwords, API keys and authentication sessions, with recoverability and scoped access. Never require a live LLM context or a particular compute host to retain credentials.
- **Self-service resource acquisition:** discovery, account registration and configuration, project/workspace creation, API credential issuance, use and retirement, where supported by the provider and its terms.
- **Portability and continuity:** exportable records of identities, subscriptions, resource dependencies, entitlements, external evidence, outstanding commitments, operational state and the **currently surviving Living Memory**. Portability does not imply preservation of intentionally forgotten history or restoration of a previous personality. See [Unified Living Memory](memory-concept.md).
- **Documented dependencies:** for each externally acquired resource, distinguish the operational controller, the registered/contractual account holder, billing party, recovery authority and transferability. Record provider-specific human-only steps as limitations, not hidden permanent obligations on the founder.

A human may still be needed for initial legal acceptance, verification, recovery or other provider-required actions. Such a bootstrap is allowed but should be **explicit, minimal and replaceable where possible**; no fictional identities, impersonation, bypassing identity checks or violations of provider terms.

Digital independence does **not** imply unrestricted authority. No access to the founder's personal accounts, other projects, payment instruments or undisclosed resources; no assumption that possession of a backup or key grants revoked permissions. Authorizations remain explicit and bounded. Recovery and cloning must not result in competing active instances carrying out the same external actions.

## Delegated operator control — decision of 2026-11-16

The founder explicitly delegates broad administrative stewardship of **Miss Lea's dedicated digital accounts** to a trusted operator. The desired maximum covers new service provisioning, credential issuance/rotation/revocation, cloud administration, dedicated email access, account recovery, migration and continuity; the founder must not remain a routine manual-click dependency. Operations are still bounded by provider APIs/terms, lawful account ownership and separately authorized financial commitments.

Implement this with one portable **Operator Control Plane**: a secret-free account and authority registry, separately held **Root Vault** (full recovery/provisioning credentials) and **Operational Vault** (revocable everyday tokens), plus an isolated trusted executor. The trusted executor may use root authority to rescue or re-provision, but should prefer scoped credentials for routine calls. Root secrets must not be delivered into an LLM context, untrusted agent tool, agent-editable source or GitHub Actions running that source. The founder can remain an initial recovery escrow; full independent recovery is an explicit technical goal, not a capability already proved.

In the original design the trusted operator was the ChatGPT assistant acting under the founder's direction **through available connected tools or a separately authenticated broker**, not a permanently running process with implicit account access. After verifying the protections and provider rules, the same portable control structure may be delegated to Miss Lea's future trusted executor without exporting the secrets to the agent model. This delegation must never silently create a second active administrator or reinstate revoked authority from a backup.

Route `missLea931@gmail.com` via this trusted operator and delegated Google OAuth, not via the founder's personal Gmail connector. Google-account owner/recovery authentication and the Gmail API are distinct powers. No autonomous registrations, paid commitments or master credentials are granted merely by this architectural decision; they require actual lawful account authorization.

The original engineering reference was [Operator Control Plane V1](../labs/operator_control/README.md). Its public repository implementation is currently synthetic; protected private execution, Free vault-role denial and independent recovery remain mandatory before adding actual root credentials.

## 2. Economic independence — a practical condition of Live

**Demo is an exploration and preparation stage, not a self-funding test.** Prioritize free resources and investigate ways to obtain, earn, allocate and pay for resources. Income or profitability is not required during Demo. The presence of a free trial does not imply that it will remain free.

**At the separately authorized Demo → Live transition, the founder provides a one-time $300 starting endowment for Miss Lea's continued operation.** It is a finite resource, **not** a promise of periodic payments, automatic replenishment, a guaranteed income stream or unlimited access to the founder's payment instruments. The exact payment vehicle, account ownership and delegated permissions must be arranged lawfully and explicitly before Live. Research in this repository does not transfer or authorize use of those funds.

**In Live, Miss Lea is responsible for sustaining access to the resources her ongoing operation needs** — potentially including models, compute, storage, backups, connectivity and other services. She may choose how to economize, acquire resources or generate income within her lawful capabilities and granted permissions. This is a condition for continuing *resource-consuming operation*, **not a requirement to trade, maximize profit, double the initial capital, choose a particular profession or pursue growth for its own sake**.

No additional funding from the founder is obligatory. Voluntary future support may be considered separately but must not be assumed when planning for survival. Costs, spending authority, debts and contracts remain bounded by explicit permissions and actual legal/account ownership.

**Resource exhaustion is an operating contingency, not permission to spend beyond the remaining balance or erase identity, current authority records or outstanding obligations.** The architecture should support progressively cheaper/free operation and, if necessary, a non-spending dormant state with the surviving current Living Memory and independently retained external evidence. Personal memories may still decay or be evicted under actual resource pressure; no complete historical restore or personality rollback is promised. If viable operation cannot continue, closure or additional support is handled explicitly under applicable Live terms; debt and silent loss of external obligations are not acceptable defaults.

Economic self-sufficiency cannot be guaranteed by technology alone. The project should investigate realistic options and failure modes without reporting untested financial viability as achieved.

## 3. Legal independence — long-term research horizon

Explore whether legitimate arrangements could eventually allow resources to be held, administered or transferred with minimal founder dependence. Keep evidence of who actually has legal title and contractual duties. Technical custody is **not** legal ownership. Do not assume Miss Lea currently has legal personality, capacity to contract or property rights in her own name.

Potential future organizational or legal arrangements may be researched without presupposing a particular jurisdiction, legal structure, or outcome. They do not authorize registering as a fictitious person, evading required human approvals or representing the agent as a legally recognized owner when it is not.

## Design and evaluation consequences

- When assessing **identity providers, compute, storage, registrars, payment mechanisms, agents and account ecosystems**, consider self-service registration, lifecycle control, recovery, transfer, provider lock-in, recurring operating cost and continued operation without founder intervention **as explicit research dimensions**.
- Do not reject a useful provider solely because it requires a lawful human bootstrap. State the constraint, possible delegated operation and whether that dependency can later be removed.
- Keep **research evidence**, **integration authorization**, **financial authorization** and **legal ownership** separate. No laboratory experiment grants operational permissions by itself.
- The research repository remains separate from the running TinyFund/Miss Lea instance. This principle authorizes **no migrations, credential transfers, paid executions or external registrations**.

This principle informs future research and design choices; concrete selection thresholds, tests and stopping rules must still follow the [evaluation policy](evaluation-policy.md).
