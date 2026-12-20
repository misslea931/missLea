# Optional subscription cognition

Miss Lea's free model routes continue to provide ordinary decisions, tool execution, memory maintenance and Dreaming. A subscription consultation is an additional cognitive resource. Miss Lea may discover available choices, request a consultation from one model, combine several consultations with her existing tools, or use ordinary free inference throughout.

## Local transport and account control

The Windows component uses the existing named Miss Lea Sign in with ChatGPT (SIWC) registration and the account-specific model catalog. Authentication, refresh and encrypted profile storage remain local under the owner's Windows account. The component uses the official public Responses API with `store: false` and `stream: true`, accepts a complete response only, and forwards neither OAuth tokens nor tools to another runtime. It requires the owner's express background consent and confirmation of subscription credit controls. The application limit must be below 100%, or permission for apps to spend credits must be disabled. SIWC has no documented endpoint that reports these ChatGPT settings to an application.

The local runner uses a private, in-process service binding, with its Workerd listener confined to loopback. The cloud deployment has no such binding. No subscription inference is available from the cloud deployment until its placement and grant are approved through the appropriate integration. The current public SIWC documentation directs remotely hosted applications to its separate access program. Authentication to the local component alone does not establish that permission.

On 20 December 2026 the owner confirmed submitting the remote-hosting interest form to OpenAI. Approval and the supported cloud transport are pending. The [production evidence](first-demo-status.md#20-december-2026-cognitive-autonomy-release) records the release of the cognitive identity and the independent free runtime.

- [SIWC placement and registration](https://developers.openai.com/siwc/token-sharing-open-source)
- [User control and authorization requirements](https://openai.com/policies/sign-in-with-chatgpt-terms/)
- [Application usage and credit settings](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites)

## Decision tool

When the local host admits subscription use, the following actions request the account catalog and consult the chosen model. These are ordinary `model` actions in the existing Decision Protocol.

```json
{"action":"model","provider":"subscription","model":"list"}
```

```json
{"action":"model","provider":"subscription","model":"gpt-6.3-astra","effort":"high","system":"Return a JSON object with your analysis.","context":"The question or evidence selected for this consultation."}
```

The catalog exposes the account's visible model IDs, advertised reasoning levels, default effort and the supported fixed efforts for this transport. These choices are obtained with the same SIWC token used for the request. The adapter verifies the selection against the catalog and rejects a different returned model or a conflicting reported effort. If the provider omits completed-response effort telemetry, the receipt identifies the requested effort and sets `effortConfirmed` to false. The result is a bounded JSON object as text. It can be used as evidence in a later ordinary decision. Consultations do not execute actions independently. The foreground lifecycle and existing action receipts remain authoritative.

The supported fixed reasoning levels are `low`, `medium`, `high`, `xhigh`, and `max`, subject to each returned catalog entry. Codex's `ultra` delegation and `persistent` operation are advertised separately when visible in the account catalog. They require their own execution and continuation protocol and are unavailable through the bounded direct Responses consultation. The official SIWC preview excludes the Responses `multi_agent` and `background` fields.

- [Account model catalog and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [SIWC preview capabilities](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [Fixed and persistent Astra reasoning](https://developers.openai.com/api/docs/models/gpt-6.3-astra)

## Authorization and continuity

The private local binding belongs to the Host. Subscription access is admitted only during a live execution lease for an owner direct input or an approved autonomous wake. Continuations preserve eligibility only when their original work was eligible. A new owner-local state establishes admission after verifying that its host and memory database are empty. Existing state without verifiable origins and mixed-source environments remain ineligible. If other-user or external activity enters a local state, the local state becomes mixed and subscription access closes. Workspace-restricted decisions and results keep the existing provider restrictions. The local component independently verifies its stored owner authorization and credit-control confirmation before submitting a request. The host applies existing credential redaction and execution bounds. Partial responses, substitutions, revoked consent and failed calls produce no independent action.

A consultation has a bounded deadline and the adapter serializes inference. Quota and transport pauses persist in the local encrypted profile. The free foreground route order is preserved and a configuration attempting to select only the subscription consultation provider retains the independent free defaults. The free model routes perform all scheduled processing including memory and Dreaming. This change requires no migration, copy, deletion or reset of the existing cloud state.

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
node local-astra/cli.mjs smoke foreground gpt-6.3-astra xhigh
```

`check` reads the catalog without generation. `smoke` requests one synthetic JSON response and consumes included plan usage if generation proceeds. In December 2026 the existing local registration completed synthetic Astra `xhigh` requests for foreground, autonomous wake and Dreaming. The catalog read on 20 December returned nine visible models; all advertised the five fixed efforts, seven also advertised `ultra`, and GPT-6.3 Astra advertised `persistent`. Catalog presence alone does not establish generation entitlement or timing for each pair.

The `run` command opens a trusted Miniflare configuration module exporting `hostWorker` and `options`, with the local Host, Agent, Broker and storage paths in the same process environment. The runner binds the subscription component only to that Host. Use an isolated, owner-only test state and the normal runtime migrations. Starting a live replacement of the currently running cloud instance requires an authorized continuity and recovery handoff preserving state and execution ownership.

```powershell
node local-astra/cli.mjs run C:\path\to\local-host-config.mjs
node local-astra/cli.mjs disable
node local-astra/cli.mjs sign-out
```

`disable` removes the local grant. `sign-out` attempts revocation and clears stored tokens. ChatGPT Login connections also provides account-side revocation. No account session materials belong in the repository or deployment bindings.

## Verification

The local regression suite exercises signed OAuth identity, Windows DPAPI persistence and exclusive profile access, token refresh and revocation, quota recovery, account-specific model and effort selection, completed SSE validation, and the trusted local binding. Workerd tests cover the ordinary Host channel, consultation denial after other-user activity and continuing free inference. Production deployment can verify the identity instruction and absence of an unadmitted local subscription binding without spending subscription usage or moving memory.
