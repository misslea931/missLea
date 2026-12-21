# Delegated access and remaining boundaries

Updated 2026-12-20 Kyiv time. See [digital independence](digital-independence.md) for mail, browser custody, authentication and event policy. The [operating contract](free-runtime.md) describes the continuing instance. Freedom is the default. The agent may decline all activity, change its decision code or configuration, take risks with its own data, or do nothing. No routine review, action list, daily budget or assigned objective governs the agent. The initial JavaScript exposes conveniences. Its author can replace that entire implementation.

## Current audit

See the [account and grant audit](grant-audit.md) for verified provider coverage, account-relative requests, remaining gaps and rotation procedure.

## Using the current interface

Send an action through the [agent](../runtime/src/agent.mjs). Custom code can also POST JSON directly over its private BROKER service binding, which returns value or error. The host supplies the wake channel for Telegram and model calls. No normal action needs GitHub Actions.

| Interface | Use |
| --- | --- |
| runtime | Read timing and observer state. Set idle fallback, retry delay and mail polling, including mail suspension. |
| inventory, config | Discover storage adapters, handle IDs and config IDs. Set, get, list or delete arbitrary non-secret JSON records in broker storage. Records survive agent upgrades. |
| api | Set origin, path, method, headers and body, text or base64. A profile loads defaults from config. A handle attaches the credential at its original HTTPS origin. The header and prefix default to Authorization and Bearer. Capture a credential from a JSON response with capture.id and capture.field, an array of keys. Only the receipt returns in capture mode. Select extracts a field path. Format supports status, text, base64 or automatic JSON parsing. |
| infisical | When enrolled, store encrypted remote copies, list, describe, update, restore and delete them. See [machine integration](digital-independence.md#infisical-machine-adapter). |
| secret | Generate, acquire, describe, promote, use, rotate, revoke, forget or list. A generated value is random. Rotation replaces the local value. A remote change requires the provider API. A successful response from a revocation request alone cannot prove invalidation. Forget removes the local encrypted record. |
| model | Use provider cloudflare, gemini or groq with an admitted model ID and optional native input. Gemini model list supports pageToken. Provider subscription with model list discovers an optional local subscription consultation binding. An admitted consultation accepts model, effort, system and context. In the cloud runtime this binding is unavailable. A provider profile can use an OpenAI-compatible chat request, an explicit input or a custom JavaScript client. The models config entry selects an ordered array of free decision routes. Changes can take effect in the same wake. The agent can choose and combine available cognitive resources. |
| github, session | Set api true for GitHub API paths such as /installation/repositories, or upload true for uploads. The compatibility default resolves paths under the public repository. Sessions can be opened, verified, rotated or revoked. Without a stored installation session, the broker issues and revokes an installation token for the request. Use asUser true for the renewable user grant. An unavailable user grant fails without switching identities. |
| worker, patch | List, read, deploy, publish, remove and restore named Workers. Deploy supports ES modules, extra module parts, compatibility settings, bindings and migrations. Use api for a script-relative subresource such as /settings or /schedules. Patch requires a unique source match. Full source replacement is independent of patch. |
| worker, op account | Account-relative path, method and body. Supports D1, Workers KV, Workers AI, Queues and read-only service, domain, subdomain and Durable Object namespace discovery. See the [audit](grant-audit.md). |
| storage | Service drive or b2. Grant returns provider scope. Drive api takes a relative v3 path, method and one payload. A simple file upload uses `upload:true`, `files?uploadType=media` (POST) or `files/FILE_ID?uploadType=media` (PATCH). The adapter infers these methods when omitted. Multipart upload admits object metadata in `body` together with exactly one `text` or `base64` payload. B2 api accepts a native b2_* method and data. Save returns the B2 file ID needed with the name for deletion. |
| gmail | Mailbox paths under users/me, basic settings, MIME, attachments, proof processing and new mail events. Account and authorization are checked on refresh. |
| browser | Session id, HTTPS navigation, CSS selectors, tabs, key presses, cookie persistence, credential fill and human handoff. |
| help | Durable asynchronous requests with optional browser startup after the owner is ready. |
| backup | Create and selectively restore encrypted key, config and cookie records. Export and import encrypted archives in the dedicated B2 bucket. |
| listen | Wait until a selected event or a timer, whichever comes first. Optional minutes override the current fallback for this wait. |
| telegram | Call a Bot API method with body and optional files containing field, type, name and base64. Use download with body.file_path for file bytes. Send and reply default to owner, with optional chat_id. |

Example configuration shapes use placeholders only. Registering a profile by itself neither sends traffic nor obtains consent. Never paste secrets into a prompt, history, config, public source or a workflow field.

```json
[
  {"action":"config","op":"set","id":"my-service","value":{"origin":"https://provider.example","path":"/v1/chat/completions","handle":"my-grant"}},
  {"action":"config","op":"set","id":"models","value":[{"profile":"my-service","model":"provider-model-id"},{"provider":"cloudflare"},{"provider":"gemini"}]}
]
```

## Remaining boundaries and their reasons

| Surface | Effective boundary | Reason |
| --- | --- | --- |
| Ownership | Dedicated identities and specifically authorized included Codex inference through an admitted integration. No founder credentials, personal account access, old instances, root vault or payment credentials. | The Codex authorization covers cognitive capacity only. The subscription account and credentials remain with the owner. |
| Charges | Free entitlements and included subscription inference only. Paid credits, separate API billing, paid Telegram broadcasts, gifts, payment and Stars operations are excluded. There is no billing upgrade tool. Arbitrary external services still require a trustworthy free entitlement. Code cannot determine arbitrary third-party tariffs. | No spending authority. |
| Credential isolation | Agent and broker logic are editable. Host and vault support version discovery and compatible rollback. New arbitrary code cannot be deployed against their raw bindings via the delegated interface. | Arbitrary code on these bindings can export signing, deployment and recovery keys into model-visible channels. Binding checks compare names, types and target resources without disclosing values. |
| GitHub | The GitHub App selects both public repositories with Contents write and Metadata read. User grants are bounded by both App and user permissions. The dedicated user grant passed an authenticated `/user` read on 18 December. A separate signed-in browser had Owner authority at the last profile check, including private repository access. | Fresh App grants do not establish web login. GitHub may require another interactive check. The deployment has no verified Infisical machine grant for the two login factors. The private release repository is outside the installation. |
| Cloudflare | Two credentials cover Workers, Queues, D1, Workers KV and Workers AI. No Pages, R2, Vectorize, IAM or payments grant. Signed import and export links stay private. | The deployment and data grants are distinct. A signed URL conveys access outside the broker. |
| Worker administration | No application name prefix. The host and vault have a separate release interface. The adapter exposes scripts and script subresources, not every account endpoint. Raw settings, content and version writes go through constructed uploads. Bindings support owned services, Durable Objects, D1 by id, KV by namespace_id, queues, AI, plain text, JSON and version metadata. Preview, tail, secret and asset-session endpoints are excluded. | Unrestricted uploads could attach protected services or other databases. Some endpoints return credentials. Additional binding types, service environments, signed asset and deployment protocols need safe encoding or private handling. These are implementation gaps. |
| Drive | The enrolled OAuth identity is dedicated to Miss Lea. Full Drive access uses the v3 API via an owner-only Personal mode application. | Google file permissions continue to apply. The separate Gmail client has mail and basic settings scopes. Neither authorizes Google account administration. |
| B2 | One dedicated bucket, no file prefix. Listing, reading, uploading and deletion by version ID were verified on a temporary object. | The application key has no authority to mint or revoke account keys. Retain the returned file ID for precise deletion. Native methods that would return keys or signed credentials are withheld. The broker consumes upload slots internally. |
| Telegram | Telegram decides chat access and available events. Only the enrolled private owner receives owner role. Other events are untrusted data. File and message size, webhook routing, bot permissions and rate limits apply. | Authenticating an event does not transfer recovery authority. Technical transport receipts are separate from agent messages. |
| Models | Native clients cover Workers AI, Gemini and Groq. The Groq Free inference grant uses the pinned ZDR admission and GPT-OSS 120B/20B. Decision Protocol supports the verified JSON, structured and native formats. Routing accounts for provider admission, independent events, actual usage and quota retry. Other providers require an authorized compatible HTTPS profile or custom client. | Provider-specific request formats, authorization, quotas and context capacity. On 18 December the Groq and Gemini synthetic canaries succeeded and the Cloudflare inference free quota returned 429. |
| Credentials | Handles are encrypted and bound to HTTPS origins. No raw export, forwarding through redirects, or changing the origin of an existing handle. Provider-specific roots cannot be used as arbitrary headers. A new interactive consent, CAPTCHA or human verification must occur with the provider. | Prevent credential disclosure and maintain the original authorization. New signing schemes, browser storage beyond cookies, arbitrary secret transformations or interactive OAuth flows can need a private integration. The agent can add standard HTTP profiles without one. |
| Data and transport | D1, Durable Object, HTTP, CPU, context, memory, storage, execution-time and provider limits apply. The generic client buffers responses and exposes selected response headers. A trusted endpoint could misuse a submitted credential or return it transformed. | Physical platform and protocol constraints. Literal redaction is defense in depth. Use capture mode for secret issuance. The broker cannot make a hostile service trustworthy. |
| Continuity | Recovery can pause or restore code. The host validates live wake authority, deduplicates Telegram update IDs and avoids replay of uncertain writes. The initial idle and interruption fallbacks are two hours and can be changed independently. | Preserve one identity and prevent duplicate external effects. Recovery cannot reverse lost data, publication or provider actions. The seed can choose any supported delay or pause. |

[Release evidence](first-demo-status.md) includes controlled checks and ordinary operation.

[Technical tool verification](tool-verification.md) describes the operation catalogue, isolated regressions, live verification and owner contact metadata.
