# Delegated access and remaining boundaries

Updated 2026-12-14 Kyiv time. See [digital independence](digital-independence.md) for mail, browser custody, authentication and event policy. The [operating contract](free-runtime.md) describes the continuing instance. Freedom is the default. The agent may decline all activity, change its decision code or configuration, take risks with its own data, or do nothing. No routine review, action list, daily budget or assigned objective governs the agent. The initial JavaScript exposes conveniences. Its author can replace that entire implementation.

## Current audit

See the [account and grant audit](grant-audit.md) for verified provider coverage, account-relative requests, remaining gaps and rotation procedure.

## Using the current interface

Send an action through the [agent](../labs/cloudflare_agent/src/agent.mjs). Custom code can also POST JSON directly over its private BROKER service binding, which returns value or error. The host supplies the wake channel for Telegram and model calls. No normal action needs GitHub Actions.

| Interface | Use |
| --- | --- |
| runtime | Read timing and observer state. Set idle fallback, retry delay and mail polling, including mail suspension. |
| inventory, config | Discover storage adapters, handle IDs and config IDs. Set, get, list or delete arbitrary non-secret JSON records in broker storage. Records survive agent upgrades. |
| api | Set origin, path, method, headers and body, text or base64. A profile loads defaults from config. A handle attaches the credential at its original HTTPS origin. The header and prefix default to Authorization and Bearer. Capture a credential from a JSON response with capture.id and capture.field, an array of keys. Only the receipt returns in capture mode. Select extracts a field path. Format supports status, text, base64 or automatic JSON parsing. |
| secret | Generate, acquire, describe, promote, use, rotate, revoke, forget or list. A generated value is random. Rotation replaces the local value. A remote change requires the provider API. A successful response from a revocation request alone cannot prove invalidation. Forget removes the local encrypted record. |
| model | Use provider cloudflare or gemini with a model ID and optional native input. Gemini model list supports pageToken. A provider profile can use an OpenAI-compatible chat request, an explicit input or a custom JavaScript client. The models config entry selects an ordered array of routes. Changes can take effect in the same wake. |
| github, session | Set api true for GitHub API paths such as /installation/repositories, or upload true for uploads. The compatibility default resolves paths under the public repository. Sessions can be opened, verified, rotated or revoked. Without a stored installation session, the broker issues and revokes an installation token for the request. Use asUser true for the renewable user grant. An unavailable user grant fails without switching identities. |
| worker, patch | List, read, deploy, publish, remove and restore named Workers. Deploy supports ES modules, extra module parts, compatibility settings, bindings and migrations. Use api for a script-relative subresource such as /settings or /schedules. Patch requires a unique source match. Full source replacement is independent of patch. |
| worker, op account | Account-relative path, method and body. Supports D1, Workers KV, Workers AI, Queues and read-only service, domain, subdomain and Durable Object namespace discovery. See the [audit](grant-audit.md). |
| storage | Service drive or b2. Grant returns provider scope. Drive api takes a v3 relative path, method, data and optional upload flag. B2 api accepts a native b2_* method and data. Save returns the B2 file ID needed with the name for deletion. |
| gmail | Mailbox paths under users/me, basic settings, MIME, attachments, proof processing and new mail events. Account and authorization are checked on refresh. |
| browser | Session id, HTTPS navigation, CSS selectors, tabs, key presses, cookie persistence, credential fill and human handoff. |
| help | Durable asynchronous requests with optional browser startup after the owner is ready. |
| backup | Create and selectively restore encrypted key, config and cookie records. Export and import encrypted archives in the dedicated B2 bucket. |
| listen | Wait for a selected event without scheduling a timer. The wake configuration belongs to Miss Lea. |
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
| Ownership | Dedicated identities only. No founder credentials, personal resources, old instances, root vault or payment credentials. | Those authorities were never delegated. |
| Charges | Free entitlements only. Paid Telegram broadcasts, gifts, payment and Stars operations are excluded. There is no billing upgrade tool. | No spending authority. Arbitrary external services still require a trustworthy free entitlement. Code cannot determine arbitrary third-party tariffs. |
| Credential isolation | Agent and broker logic are editable. Host and vault support version discovery and compatible rollback. New arbitrary code cannot be deployed against their raw bindings via the delegated interface. | The deployment credential spans historic resources. Arbitrary code on those bindings could expose signing, deployment and recovery keys. Binding checks compare names, types and target resources without disclosing values. |
| GitHub | The GitHub App selects both public repositories with Contents write and Metadata read. User grants are bounded by both App and user permissions. A separate signed-in browser had Owner authority at the last profile check, including private repository access. | Fresh App grants do not establish web login. GitHub may require another interactive check. The deployment has no verified Infisical machine grant for the two login factors. The private release repository is outside the installation. |
| Cloudflare | Two credentials cover Workers, Queues, D1, Workers KV and Workers AI. No Pages, R2, Vectorize, IAM or payments grant. Historic D1 is excluded. Signed import and export links stay private. | The deployment and data grants are distinct. Legacy data belongs to an earlier experiment. A signed URL conveys access outside the broker. |
| Worker administration | No application name prefix. Historic deployments cannot be targeted, imported or migrated. The host and vault have a separate release interface. The adapter exposes scripts and script subresources, not every account endpoint. Raw settings, content and version writes go through constructed uploads. Bindings support owned services, Durable Objects, D1 by id, KV by namespace_id, queues, AI, plain text, JSON and version metadata. Preview, tail, secret and asset-session endpoints are excluded. | Unrestricted uploads could attach protected services or other databases. Some endpoints return credentials. Additional binding types, service environments, signed asset and deployment protocols need safe encoding or private handling. These are implementation gaps. |
| Drive | The enrolled OAuth identity is dedicated to Miss Lea. Full Drive access uses the v3 API via an owner-only Personal mode application. | Google file permissions continue to apply. The separate Gmail client has mail and basic settings scopes. Neither authorizes Google account administration. |
| B2 | One dedicated bucket, no file prefix. Listing, reading, uploading and deletion by version ID were verified on a temporary object. | The application key has no authority to mint or revoke account keys. Retain the returned file ID for precise deletion. Native methods that would return keys or signed credentials are withheld. The broker consumes upload slots internally. |
| Telegram | Telegram decides chat access and available events. Only the enrolled private owner receives owner role. Other events are untrusted data. File and message size, webhook routing, bot permissions and rate limits apply. | Authenticating an event does not transfer recovery authority. Technical transport receipts are separate from agent messages. |
| Models | Native clients cover Workers AI and Gemini generation. Other providers need compatible HTTPS endpoints or custom clients. The seed expects JSON decisions. It skips a route for the rest of a wake on 401, 403 or 429 and can reduce submitted context on failure. | Provider-specific request formats, authorization, quotas and context capacity. These routing defaults are editable agent code. |
| Credentials | Handles are encrypted and bound to HTTPS origins. No raw export, forwarding through redirects, or changing the origin of an existing handle. Provider-specific roots cannot be used as arbitrary headers. A new interactive consent, CAPTCHA or human verification must occur with the provider. | Prevent credential disclosure and maintain the original authorization. New signing schemes, browser storage beyond cookies, arbitrary secret transformations or interactive OAuth flows can need a private integration. The agent can add standard HTTP profiles without one. |
| Data and transport | D1, Durable Object, HTTP, CPU, context, memory, storage, execution-time and provider limits apply. The generic client buffers responses and exposes selected response headers. A trusted endpoint could misuse a submitted credential or return it transformed. | Physical platform and protocol constraints. Literal redaction is defense in depth. Use capture mode for secret issuance. The broker cannot make a hostile service trustworthy. |
| Continuity | Recovery can pause or restore code. The host validates live wake authority, deduplicates Telegram update IDs and avoids replay of uncertain writes. The initial idle and interruption fallbacks are two hours and can be changed independently. | Preserve one identity and prevent duplicate external effects. Recovery cannot reverse lost data, publication or provider actions. The seed can choose any supported delay or pause. |

## Historical production receipts

For the latest results see [current evidence](first-demo-status.md).

Private links require recovery repository access. Controlled tests establish capabilities without requiring the agent to exercise them.

- [Account survey](https://github.com/misslea931/misslea-operator/actions/runs/49115684489) and [GitHub grant lifecycle](https://github.com/misslea931/misslea-operator/actions/runs/49115132635). The [broker client branch test](https://github.com/misslea931/misslea-operator/actions/runs/49116083476) created, read and deleted a temporary Git reference, then verified 404.
- [Agent source verification](https://github.com/misslea931/misslea-operator/actions/runs/49115526112) and [host continuity](https://github.com/misslea931/misslea-operator/actions/runs/49115840236). Existing D1, namespace, recent receipts, counters and physical alarm survived the release.
- [Cloud acceptance](https://github.com/misslea931/misslea-operator/actions/runs/49115871947) covered installation access, the live module, an unprefixed temporary Worker, settings, deletion, protected target refusal, handle rotation, profile replacement and removal, and Gemini model discovery. The initial anonymous profile check failed without an HTTP diagnostic. The instrumented rerun returned 200 from both endpoints.
- [Storage checks](https://github.com/misslea931/misslea-operator/actions/runs/49115808815) created, read metadata for and deleted a Drive file. After correcting the native upload host check, B2 confirmed a write and deletion of that version. This was the earlier write-only grant. [Replacement verification](https://github.com/misslea931/misslea-operator/actions/runs/49162287641) exercised listing and readback as well as write and deletion. [Live broker verification](https://github.com/misslea931/misslea-operator/actions/runs/49162359187) confirmed both new permissions after deployment.
- [Service checks](https://github.com/misslea931/misslea-operator/actions/runs/49115926020) verified bot, owner, webhook, vault, RPC and D1. The earlier real owner round trip remains documented in the operating contract. This revision did not send messages to other chats. Media handling and quota failover used [isolated tests](https://github.com/misslea931/missLea/actions/runs/49115823074).
- [Native wake 20](https://github.com/misslea931/misslea-operator/actions/runs/49115979104) followed a one-time advance of the idle clock. The module chose no_action and the host armed the next ordinary wake. There was no forced plan or simulated production decision.
