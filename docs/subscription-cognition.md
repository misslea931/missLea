# Subscription cognition

The owner-local subscription-only configuration uses included Codex inference for foreground decisions, autonomous wakes and Dreaming. The [decision budget](cognitive-context.md#subscription-decision-budget) applies to foreground and autonomous decision requests. The mixed configuration described below retains optional consultation alongside free routes. Switching configurations requires owner authorization.

## Local transport and account control

The Windows component uses the named Sign in with ChatGPT registration. Authentication, refresh and encrypted profile storage remain local. The owner authorizes background modes for that client. The provider controls credit spending. The adapter verifies the completed streamed Responses result and uses `store: false`.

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
3. Run the decision logic on the owner machine and use the registered application for SIWC calls. Account and app limits are managed in ChatGPT Usage.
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

The account catalog supplies model IDs and supported reasoning efforts. Display visibility is separate from availability. `model=list` also returns a page of validated direct owner messages and examples of public source paths. Pass `sources.nextOffset` as `offset` for the next page. Public source reads use the active source revision and exact UTF-16 offsets.

The adapter verifies the model and effort against the account catalog and rejects a different returned model or a conflicting reported effort. If the provider omits completed-response effort telemetry, the receipt identifies the requested effort and sets `effortConfirmed` to false. The result is a bounded JSON object as text. It can be used as evidence in a later ordinary decision. Consultations do not execute actions independently. The foreground lifecycle and existing action receipts remain authoritative.

Fixed efforts come from the returned catalog. Delegation and persistent jobs need their own protocols.

- [Account model catalog and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [SIWC preview capabilities](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [Fixed and persistent Astra reasoning](https://developers.openai.com/api/docs/models/gpt-6.3-astra)

## Authorization and continuity

The private local binding belongs to the authoritative local Host. Subscription access requires a live execution lease for a scope whose actual origin is the enrolled owner's direct activity or an independently scheduled local routine covered by background consent. A grant belongs to the exact execution scope and is carried only by its continuation. Other-user and external-triggered scopes cannot borrow the grant from another scope. An explicit next-wake schedule created during a third-party scope does not confer subscription authority on its successor. An independent owner message can establish a new foreground grant even when the restored state contains unrelated third-party history.

The host reconstructs referenced consultations from individual authenticated messages or public source pinned to its release. Quoted and forwarded material does not acquire owner authorship. An authorized subscription decision can consult using already admitted context. Mixed provider decisions require a separate clean-context check. An ineligible input remains recorded when an independent local clock comes due.

The local adapter queues concurrent calls, persists interrupted and delayed calls in the encrypted profile and respects provider retry information. Authorization failures that require renewed consent remain visible. A model selection error can be corrected without locking the entire catalog.

## Operator commands

Run from the runtime directory using the owner-controlled Windows account and Node.js 24. A prior local SIWC connection can be reused. For a fresh registration, `sign-in` launches the official OpenAI OAuth flow in the system browser.

```powershell
node local-astra/cli.mjs status
node local-astra/cli.mjs check
node local-astra/cli.mjs sign-in
```

Manage credit spending in [ChatGPT Usage](https://chatgpt.com/#settings/Usage). To authorize the documented use of this client in foreground, scheduled and Dreaming modes, run the following command.

```powershell
node local-astra/cli.mjs enable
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

Explicit subscription entries determine the foreground order. Dreaming uses an entry explicitly marked `dreaming: true` or its own default. Catalog validation applies on every call. Ultra and Persistent require different execution protocols.

The existing authenticated owner activity and background consent fences remain authoritative. Other-user initiated scopes and Workspace-restricted contexts are held for review when they cannot be processed through the admitted route. Their stored inputs, receipts and memories remain accessible under existing authorization. Independent Dreaming alarms continue; ingress cannot accelerate those alarms in this mode. Quota errors retain the current decision checkpoint and provider retry time. The shared protected subscription profile persists backoff across process restarts. A provider denial cannot activate another model provider. Credit prevention relies on the existing confirmed ChatGPT app limit below 100 percent or disabled app credit use, enforced by ChatGPT.

The owner can restore mixed inference through a verified owner upgrade with the final argument `mixed` instead of `subscription-only`. The selection is encrypted with Host settings and travels in recovery checkpoints. Existing provider bindings, configuration and credentials remain available for that operation.

## Choosing resources during an activity

The subscription catalog is obtained through the local account. A model's `efforts` are the fixed levels usable on this transport. The catalog also shows advertised levels, source availability, raw context permission and any current pause. Catalog reads and route changes do not initiate an inference.

A `model` action with `op: "select"` replaces the entire ordered list with one primary route. If the action supplies just a model or just an effort, the other value comes from the decision making the selection. The complete pair is sealed with that action. Use `config set` with `id: "models"` for multiple routes or a separate Dreaming choice. The first marked entry determines Dreaming. A single primary selection clears the prior list, including any Dreaming marker. Deleting the setting restores the installation defaults.

The Agent verifies the shape and catalog membership of every proposed entry before writing and reads back the result. A stored receipt describes configuration only. The next decision reads routing again, including after a checkpoint or a later wake. If every configured pair has vanished from the catalog, the runtime can use its existing installation default and identifies that condition in the reader observation. Authorization and quota failures remain subject to the shared profile.

Consultations use the same `model` tool. Independent actions run in order. A single explicit group runs concurrently. Each member can use a question, a system and context pair, or eligible references. The Host checks each source and combines results in input order. For example, the following shows the wire format with placeholders for values returned by the catalog.

~~~json
{"actions":[{"tool":"model","arguments":{"provider":"subscription","parallel":[
  {"model":"<model>","effort":"<level>","question":"<first question>"},
  {"model":"<model>","effort":"<level>","question":"<second question>"}
]}}],"again":true}
~~~

Consultants return evidence without execution authority. The next decision can make another consultation using earlier results. An explicit group has a single durable action identity and one profile reservation. A failed member leaves successful replies available. A late success cannot cancel a quota or authorization pause. No further decision or consultation is required.

The subscription reader in the situation identifies the requested pair, its route source and its position. A previous response within the activity carries separate confirmation flags. The existing Stream of Experience accepts `experience` with `kind: "cognition"` for selection, reset, primary, consultation, parallel, gate and Dreaming records. A completed response must identify the requested model. An absent effort echo leaves the effort unconfirmed. A conflicting echo invalidates the response. Records carry available timing, token counts, status and action references. They exclude prompts and answer bodies and do not count as material for another wake. Existing work receipts retain the results under their normal access rules.
