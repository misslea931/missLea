# Digital independence

14 December 2026, Kyiv time. This release continues the [same instance](free-runtime.md). There is no assigned objective, required reaction or minimum activity. The host still owns its clock, recovery channel, history, Telegram credentials and storage bindings. The current agent owns its code, event decisions, instructions and provider configuration. See the [grant register](delegated-access.md) for credentials and exceptions.

## Events

Telegram stores a deduplicated update in the private dialogue. An external Worker can request a binding such as `{"type":"events","name":"EVENTS"}` during deployment, then call `env.EVENTS.emit(kind, data)`. The resulting event has source and role external. It cannot confer owner authority. Do not put credentials in events. Normal delivery to the broker and host uses private service bindings.

The [agent](../labs/cloudflare_agent/src/agent.mjs) can implement its own onEvent handler. The supplied handler reads a non-secret wake configuration. An absent policy, an error or an unmatched event defers delivery until the next wake. This check calls no model and does not count as a wake. Rules are ordered. Each supplied field must match. Text contains uses a literal substring. Sender and chat identifiers accept strings or numbers. This example is illustrative and has not been installed.

```json
{"action":"config","op":"set","id":"wake","value":{"default":false,"rules":[{"source":"telegram","sender":"EXAMPLE_ID","contains":"example","wake":true},{"source":"external","kind":"browser_return","wake":true}]}}
```

A matching event can bring a timer forward. If a wake is already running, the next turn can handle the event. An operational pause always wins. The listen action requests no timer. In listening mode the next time and physical alarm are both null. With no matches, that can last indefinitely. The independent owner can resume the instance. The two-hour fallback is unchanged for ordinary idle decisions and interrupted execution. The observatory publishes a snapshot at wake completion, so it need not reflect an intervening event immediately. No inbox poller was added.

## Mail

The [Personal mode](https://support.google.com/cloud/answer/15544987?hl=en) Gmail client is in a separate project from Drive. The private broker checks the exact mailbox and [full mail scope](https://developers.google.com/workspace/gmail/api/auth/scopes) when refreshing. The mailbox is dedicated to Miss Lea. The OAuth credentials are never included in an action. A draft can be created with action gmail, op draft, to, subject and text. Send uses op send. Relative Gmail v1 users/me paths, method and body support listing, reading, composing, labels, threads, trash and deletion. Sending requires a deliberate request. No outgoing test email was sent.

The broker returns selected envelope fields and readable text. It omits raw MIME, access credentials, attachment downloads and settings. Recognized authentication or recovery messages return identifiers and a private marker. The detection is heuristic. Arbitrary content may contain secrets the broker cannot recognize. Do not use this mailbox as the independent recovery vault. A full Gmail grant is sensitive and can delete mail. Keep founder accounts separate.

After a mail, browser or Drive action the supplied decision loop processes subsequent results using native Workers AI. [Cloudflare describes its data use](https://developers.cloudflare.com/workers-ai/platform/data-usage/). The agent can replace this code. This routing choice alone cannot guarantee compliance for new software. Respect the [Google Workspace user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy). Keep private correspondence out of public code, training data and general logs.

## Browser and human return

The broker holds a private [Browser Run binding](https://developers.cloudflare.com/browser-run/reference/browser-binding-api/). [Workers Free](https://developers.cloudflare.com/browser-run/pricing/) includes ten browser minutes per day. There is no paid fallback. The provider can close idle or exhausted sessions. The default keepAlive is 60000 ms. Select a longer provider-supported interval when opening a session for a handoff. Keeping the browser idle consumes capacity.

- Use action browser, op open, a unique id, optional keepAlive in milliseconds and an HTTPS URL. Operations include go, read, tabs, newTab, click, press, fill, save, restore, handoff, status, close, list and forgetProfile. Use selector for an element, tab for a tab index, text for ordinary input and handle for a password. Save and restore copy cookies for the current origin into or out of encrypted storage keyed by the session name. Reuse that name after closing. Site-specific storage, hardware keys and persistent browser profiles may require another login.
- When a service requires a human, request handoff and convey its return command to the owner. The owner uses [Cloudflare Browser Run, Live Sessions, Open](https://developers.cloudflare.com/browser-run/features/live-view/) in their authenticated dashboard. Do not paste Live View URLs, passwords or codes into a chat. Use only a permitted service and a dedicated identity. The human can complete the check and close the viewer.
- Send `/browser_done SESSION_ID` in the owner's private bot chat. Only that authenticated owner can release the broker lock. The command stays outside the ordinary dialogue. A browser_return event follows the same wake policy as any other event. To continue before a session expires, Miss Lea can choose a matching rule or a short timer. An expired session must be closed and reopened. No automatic CAPTCHA solver or bypass exists.

## Registration and authentication

Use only services and account types permitting automation. A registration can use an ordinary provider form or its documented API. Generate separate encrypted handles for each credential. The API's fields map accepts a handle per body field and optional totp for an authorized machine factor. Set form to true for form encoding. The capture option stores JSON response fields directly as encrypted handles. A list of captures stores paired OAuth tokens together. A missing optional refresh token preserves the existing one. For example, an already authorized service can rotate its tokens as follows.

```json
{"action":"api","origin":"https://service.example","path":"/oauth/token","method":"POST","form":true,"body":{"grant_type":"refresh_token"},"fields":{"refresh_token":{"handle":"service-refresh"}},"capture":[{"id":"service-access","field":["access_token"]},{"id":"service-refresh","field":["refresh_token"],"optional":true}]}
```

Credentials stay bound to the issuing HTTPS origin. Issuers with separate resource hosts, nonstandard signatures or interactive consent can need a trusted adapter. TOTP uses a provider-issued Base32 seed, SHA-1 and 30-second steps. Human MFA, root credentials and recovery codes remain independent. Rotate remote passwords using separate current and candidate handles. Confirm new access before forgetting the old handle. Forgetting a local value does not revoke a remote grant. A provider receiving credentials must be trustworthy. A hostile page or API may reflect transformed sensitive data.

## Telegram

The existing bot and webhook continue to operate. No personal session or new phone number was provisioned. A [Telegram client](https://core.telegram.org/api/obtaining_api_id) needs an independently authorized identity and API credentials. No dedicated user account was provided and acquiring a number is deferred. [API terms](https://core.telegram.org/api/terms) and [content licensing rules](https://telegram.org/tos/content-licensing) restrict AI use of Telegram data. A number alone does not establish permission. A future transition requires a permitted use case, any required consent and verified inbound and outbound traffic before retiring the bot. Do not borrow the founder's account or copy a personal session.

## Evidence

- [Host continuity](https://github.com/misslea931/misslea-operator/actions/runs/49174424587) and [live agent source](https://github.com/misslea931/misslea-operator/actions/runs/49174462984) verified the pinned release. The host retained its state, clock, namespace and D1 binding.
- [Gmail candidate](https://github.com/misslea931/misslea-operator/actions/runs/49173984710) passed in the private runner. Earlier combined jobs printed mail false even though their aggregate status was green. The broker was corrected to reject redirects using the Workers-compatible manual mode. Mail is now required in the combined check.
- [Cloud verification](https://github.com/misslea931/misslea-operator/actions/runs/49174533508) created, read and removed a temporary Gmail draft. The live browser loaded the public Atlas, filled its search field, suspended broker input, refused an ordinary return request, accepted the host's owner-only return path, read the page again and closed. This verifies the control path. No human challenge, third-party registration or account switch was performed.
- The private test suite exercises a synthetic service with signup, TOTP, password change, login, revocation and paired OAuth refresh. The [workerd test](../labs/cloudflare_agent/test/free.workerd.mjs) exercises deferred messages, an interrupting sender, timer-free listening, external events and owner pause. These are controlled tests, separate from the agent's voluntary behavior.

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
