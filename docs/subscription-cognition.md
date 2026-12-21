# Subscription cognition

The owner-local subscription-only configuration uses included Codex inference for foreground decisions, autonomous wakes and Dreaming. The [decision budget](cognitive-context.md#subscription-decision-budget) applies to foreground and autonomous decision requests. The mixed configuration described below retains optional consultation alongside free routes. Switching configurations requires owner authorization.

## Local transport and account control

The Windows component uses the existing named Miss Lea Sign in with ChatGPT (SIWC) registration and the account-specific model catalog. Authentication, refresh and encrypted profile storage remain local under the owner's Windows account. The component uses the official public Responses API with `store: false` and `stream: true`, accepts a complete response only, and forwards neither OAuth tokens nor tools to another runtime. It requires the owner's express background consent and confirmation of subscription credit controls. The application limit must be below 100%, or permission for apps to spend credits must be disabled. SIWC has no documented endpoint that reports these ChatGPT settings to an application.

The local runner uses a private, in-process service binding, with its Workerd listener confined to loopback. A portable local instance can run the authoritative Host, Agent, memory, execution leases and alarms together with this binding under the owner's control. The cloud deployment has no such binding. The current public SIWC documentation directs remotely hosted applications to its separate access program. A cloud-originated subscription consultation still requires its own placement and grant approval.

On 20 December 2026 the owner confirmed submitting the remote-hosting interest form to OpenAI. Approval and the supported cloud transport are pending. The [production evidence](first-demo-status.md#20-december-2026-cognitive-autonomy-release) records the release of the cognitive identity and the independent free runtime.

Later on 20 December UTC, the authoritative Host and Agent moved to the owner-local Windows environment using the [portable living state protocol](portable-runtime.md). The existing locally authorized SIWC profile was converted to protected machine DPAPI custody under the same Windows owner and exclusive profile lock. The old cloud execution remains fenced. Its relay and remote tools cannot originate an SIWC request. The application-specific usage cap and credit restrictions were verified in the owner's ChatGPT settings.

- [SIWC placement and registration](https://developers.openai.com/siwc/token-sharing-open-source)
- [User control and authorization requirements](https://openai.com/policies/sign-in-with-chatgpt-terms/)
- [Application usage and credit settings](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites)

### Proposed Windows gateway for the cloud instance

The owner asked whether the existing Windows adapter could supply optional subscription consultations to the continuing Cloudflare instance while the remote-hosting application is pending. The 20 December review confirmed an active local SIWC connection and a successful account catalog read. Permission for this hybrid placement remains unconfirmed.

SIWC requires requests to originate in a runtime controlled exclusively by the authenticated user, user-specific authorization for background activity, and confinement to the connected application. Its integration guide directs remotely hosted applications to the interest form. In the proposed hybrid, the cloud agent originates consultation jobs and the Windows component performs the final API call. Local token custody alone establishes neither the placement approval nor the origin and data eligibility of those jobs. A private network tunnel or outbound polling would change transport, while those authorization requirements would still apply. The documented self-hosted VM procedure concerns a runtime deployed on a user's VM. [SIWC terms, sections 1, 2 and 3.1](https://openai.com/policies/sign-in-with-chatgpt-terms/) · [Placement guide](https://developers.openai.com/siwc/token-sharing-open-source) · [Self-hosted VMs](https://developers.openai.com/siwc/token-sharing-open-source/self-hosted-vms).

The production consultation route stays unavailable during this review. The Cloudflare Host holds canonical memory, execution leases and alarms. An approved gateway design would preserve these responsibilities and offer the Windows adapter only as an optional consultation resource, with bounded failure, provider admission and ordinary free-model continuation. Before enabling it, the approved arrangement must cover the cloud-originated consultation jobs, authenticated owner scope, retained-data provenance, and locally controlled OAuth session. Credit use must be prevented by the account's current app usage limit or credit settings. [Credit controls](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites).

Acceptance for the proposed gateway requires a successful consultation chosen by the live instance, verified model and usage receipts, a persistent local startup mechanism with a successful restart check, and a production free-model continuation while the gateway is unavailable. The 20 December Windows review found no active gateway process or startup task. All 13 local adapter regression tests passed, including profile recovery, owner admission and rejection of imported or mixed-source data. [Production Core status](https://github.com/misslea931/misslea-operator/actions/runs/50659432633) and [memory status](https://github.com/misslea931/misslea-operator/actions/runs/50659504272) confirm the existing cloud instance remains active on its independent free routes with its memory and alarms preserved.

### Windows alternatives reviewed on 20 December 2026

The [SIWC terms, sections 1–3.1](https://openai.com/policies/sign-in-with-chatgpt-terms/) allow expressly authorized background work for the authenticated user. Another user's activity must never trigger that user's subscription, including through deferred work. The [OpenAI Cookbook](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt) documents a local application using a result in another workflow. [OpenAI Support](https://community.openai.com/t/codex-login-on-3rd-party-apps/1404507/2) also directs remotely hosted implementations to the documented access process. The [interest form](https://openai.com/form/sign-in-with-chatgpt-interest/) describes commercial partners. None of these sources explicitly classifies a personal, open-source application with both local and hosted execution.

| Design | Assessment |
| --- | --- |
| The owner starts a personal session in the local Miss Lea application using authorized local inputs, reviews a finished artifact and shares it with the live instance through the existing owner channel. | Fits the documented local workflow in principle. A report, test case or proposed patch gives the live agent useful material. This provides no on-demand subscription capability to Cloudflare. |
| Windows independently initiates an authorized local session and exports completed work to a private collection that the cloud agent may read. | Local background execution has a basis in section 3.1. Automatic exchange within this hybrid application is an interpretation requiring clarification. A cloud-written inbox of prompts would change the design. |
| Windows starts an optional decision of the continuing instance and Cloudflare coordinates access to a limited view of state. | Closest to the desired autonomy. The hosting classification for this split remains open. See the proposal below. |
| Cloudflare requests an answer through a queue, tunnel, Windows service, MCP or Codex app-server. | Changing the transport leaves the cloud origin unresolved. The [app-server guide](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server) documents a local client transport. It grants no additional placement rights. |

The [Workers runtime](https://developers.cloudflare.com/workers/reference/how-workers-works/) uses isolates. A private [Durable Object](https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/) gives the instance a durable identity and private storage. Those properties alone do not establish that the [self-hosted VM procedure](https://developers.openai.com/siwc/token-sharing-open-source/self-hosted-vms) applies.

#### Proposed local decision for one continuing instance

1. The owner initiates a Windows session or expressly enables a local schedule for their personal use. A local timer must be independent of cloud events. The Windows application accepts no remote instruction, model selection, request slot or outstanding work item.
2. The local process asks the existing cloud Host for a short-lived, versioned right to contribute one observation, with no delay to normal cloud decisions. It reads only evidence with verified origin and authorized use. Exclude third-party activity, workspace data, their derivatives, unknown history, credentials and executable directives. If any dependency cannot be verified, skip subscription use.
3. Run Miss Lea's decision logic locally under the same basal instruction. She may do nothing, use free resources or select eligible models and efforts locally. Only the local process constructs and sends SIWC requests. Retain the protected Windows profile, revocation controls and a verified application cap below 100%. Never fall back to paid inference. The [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) exclude the Responses background field. An expressly authorized local scheduler can perform ordinary streaming requests.
4. Return at most one attributed observation for the correct state revision. Discard stale or duplicate submissions. Cloudflare retains all authoritative history, tools, side effects, ordinary alarms and recovery. Windows cannot directly write memory, deploy code or send messages. Losing it requires no state migration or failback. Miss Lea decides what to do with the observation.

The original 20 December implementation restricted its entire local grant to fresh owner-only state. The portable local implementation subsequently introduced exact source references and scope-specific admission, described below. Those changes apply when the authoritative Host and state run together on the owner's local machine. The proposed hybrid Windows-to-cloud contribution path still has no placement approval or active transport.

#### Question for OpenAI

Would the self-service SIWC flow cover a free, single-owner open-source app in which an owner-controlled Windows installation independently starts personal sessions, runs the agent's decision loop, chooses models and keeps all OAuth credentials locally, while a Cloudflare Worker retains canonical state and separately runs free inference? Can Windows read a restricted owner-only state view and append a completed observation if no cloud task or other user's activity can trigger or direct a plan request? If this counts as remotely hosted, is one-way export of finished local artifacts to the same user's cloud instance covered when Windows accepts no cloud input?

## Decision tool

When the local host admits subscription use, the following actions request the account catalog and consult the chosen model. These are ordinary `model` actions in the existing Decision Protocol.

```json
{"action":"model","provider":"subscription","model":"list"}
```

```json
{"action":"model","provider":"subscription","model":"gpt-6.3-astra","effort":"high","sourceIds":["telegram:123"]}
```

```json
{"action":"model","provider":"subscription","model":"gpt-6-luna","effort":"medium","path":"runtime/src/agent.mjs","offset":0}
```

The catalog exposes the account's visible model IDs, advertised reasoning levels, default effort and the supported fixed efforts for this transport. These choices are obtained with the same SIWC token used for the request. The Host also returns the admitted source inventory. `ownerInputIds` lists recent retained direct owner messages with verifiable original Telegram envelopes, `currentOwnerInputIds` identifies the active subset, and `architecturePaths` lists pinned public source files. A previously observed owner input ID can also be requested individually. Each selection is verified independently when used. Up to four exact owner inputs and one bounded public source page can be supplied in the same consultation. The receipt includes the public source's next offset when another page remains.

The adapter verifies the model and effort against the account catalog and rejects a different returned model or a conflicting reported effort. If the provider omits completed-response effort telemetry, the receipt identifies the requested effort and sets `effortConfirmed` to false. The result is a bounded JSON object as text. It can be used as evidence in a later ordinary decision. Consultations do not execute actions independently. The foreground lifecycle and existing action receipts remain authoritative.

The supported fixed reasoning levels are `low`, `medium`, `high`, `xhigh`, and `max`, subject to each returned catalog entry. Codex's `ultra` delegation and `persistent` operation are advertised separately when visible in the account catalog. They require their own execution and continuation protocol and are unavailable through the bounded direct Responses consultation. The official SIWC preview excludes the Responses `multi_agent` and `background` fields.

- [Account model catalog and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [SIWC preview capabilities](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [Fixed and persistent Astra reasoning](https://developers.openai.com/api/docs/models/gpt-6.3-astra)

## Authorization and continuity

The private local binding belongs to the authoritative local Host. Subscription access requires a live execution lease for a scope whose actual origin is the enrolled owner's direct activity or an independently scheduled local routine covered by background consent. A grant belongs to the exact execution scope and is carried only by its continuation. Other-user and external-triggered scopes cannot borrow the grant from another scope. An explicit next-wake schedule created during a third-party scope does not confer subscription authority on its successor. An independent owner message can establish a new foreground grant even when the restored state contains unrelated third-party history.

Ordinary free decisions retain their existing context, memory and tool access. Referenced subscription consultations carry only the exact independently validated source, with a fixed analysis instruction constructed by the Host. The source verifier checks the original authenticated owner Telegram envelope and matching retained text. It excludes forwarded, quoted, attached, assistant-generated, retired, restricted or unverifiable messages individually. Public architecture pages come from the public repository at the installed source commit (`DEMO_SOURCE_SHA`), with bounded reads, allowed paths and no redirects. Existing Workspace and derivative restrictions still apply to raw model-generated text. A consultation with `system` and `context` requires a verified fresh owner-only state and a clean decision context without unknown memories, prior work or private notes. Restored or mixed state continues to have access through source references. The local component independently verifies stored owner authorization and credit-control confirmation before submission. The Host applies credential redaction and execution bounds. Partial responses, substitutions, revoked consent and failed calls produce no independent action.

A consultation has a bounded deadline and the adapter serializes inference. Quota and transport pauses persist in the local encrypted profile. The free foreground route order is preserved and a configuration attempting to select only the subscription consultation provider retains the independent free defaults. The free model routes continue ordinary scheduled processing including memory and Dreaming. A portable handoff carries the existing state and provenance without deleting or resetting history. Source eligibility is evaluated only when subscription cognition is considered.

## Operator commands

Run from the runtime directory using the owner-controlled Windows account and Node.js 24. A prior local SIWC connection can be reused. For a fresh registration, `sign-in` launches the official OpenAI OAuth flow in the system browser.

```powershell
node local-astra/cli.mjs status
node local-astra/cli.mjs check
node local-astra/cli.mjs sign-in
```

In [ChatGPT Usage](https://chatgpt.com/#settings/Usage), confirm a positive Miss Lea application limit below 100% and/or that applications cannot spend credits. An owner who consents to the documented local background use can record those confirmed controls with the following command. The local component respects subsequent quota and authorization errors from OpenAI. Changes to credit permissions in ChatGPT should be accompanied by updated local confirmation or `disable`.

```powershell
node local-astra/cli.mjs enable --confirm-app-limit-and-no-credits
```

`check` reads the catalog without generation. `smoke` requests one synthetic JSON response and consumes included plan usage if generation proceeds. In December 2026 the existing local registration completed synthetic Astra `xhigh` requests for foreground, autonomous wake and Dreaming. The catalog read on 20 December returned nine visible models; all advertised the five fixed efforts, seven also advertised `ultra`, and GPT-6.3 Astra advertised `persistent`. Catalog presence alone does not establish generation entitlement or timing for each pair.

The `run` command opens a trusted Miniflare configuration module exporting `hostWorker` and `options`, with the local Host, Agent, Broker and storage paths in the same process environment. The runner binds the subscription component only to that Host. For an isolated test, use separate storage and the normal runtime migrations. A live portable instance must use an authorized continuity and recovery handoff preserving canonical state and exclusive execution ownership. The Host must expose its exact installed source commit through `DEMO_SOURCE_SHA` for public architecture references. Miss Lea decides whether to choose an eligible subscription consultation during ordinary processing.

```powershell
node local-astra/cli.mjs run C:\path\to\local-host-config.mjs
node local-astra/cli.mjs disable
node local-astra/cli.mjs sign-out
```

`disable` removes the local grant. `sign-out` attempts revocation and clears stored tokens. ChatGPT Login connections also provides account-side revocation. No account session materials belong in the repository or deployment bindings.

## Verification

The local regression suite exercises signed OAuth identity, Windows DPAPI persistence and exclusive profile access, token refresh and revocation, quota recovery, account-specific model and effort selection, completed SSE validation, and the trusted local binding. Workerd tests verify that other-user activity, its continuation and its explicit-schedule descendant cannot spend the owner's subscription; a later independent owner scope can consult eligible material; restored history is admitted by verified direct owner evidence; protected, forwarded and unverifiable records stay excluded; local background activity can select a pinned public architecture page; and free inference remains available in each case. Actual subscription use in the continuing instance is established by its ordinary consultation receipt.

## Subscription-only owner-local operation (21 December 2026)

The authorized local instance can be installed with the protected `inferenceMode` value `subscription-only`. Foreground and scheduled decisions use the same local SIWC connection, defaulting to `gpt-6.3-astra` with `low` effort. Dreaming uses the same default and existing selection gate. The Agent's opening instruction, Context Builder, memory schema and selection policy remain unchanged. No free or custom inference route is selected in this mode. The Host and local bridge reject ordinary free inference, including administrative free probes.

Miss Lea can discover the current model catalog using `model provider=subscription model=list`. To select primary reasoning resources, use the existing `config set` operation with id `models` and an array of subscription entries, for example:

~~~json
[{"provider":"subscription","model":"gpt-6.3-astra","effort":"low"}]
~~~

Explicit subscription entries determine the foreground order. Dreaming selects the first entry and validates its model and effort against its semantic gate. If configuration contains no subscription entry, the default is used. Catalog validation applies on every call. Fixed levels are low, medium, high, xhigh and max when offered by the account. Ultra and Persistent require different execution protocols and are outside the current direct Responses transport.

The existing authenticated owner activity and background consent fences remain authoritative. Other-user initiated scopes and Workspace-restricted contexts are held for review when they cannot be processed through the admitted route. Their stored inputs, receipts and memories remain accessible under existing authorization. Independent Dreaming alarms continue; ingress cannot accelerate those alarms in this mode. Quota errors retain the current decision checkpoint and provider retry time. The shared protected subscription profile persists backoff across process restarts. A provider denial cannot activate another model provider. Credit prevention relies on the existing confirmed ChatGPT app limit below 100 percent or disabled app credit use, enforced by ChatGPT.

The owner can restore mixed inference through a verified owner upgrade with the final argument `mixed` instead of `subscription-only`. The selection is encrypted with Host settings and travels in recovery checkpoints. Existing provider bindings, configuration and credentials remain available for that operation.
