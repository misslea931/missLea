# Dedicated account and grant audit

14 December 2026. [Updated verification](first-demo-status.md) covers the four live Workers, fresh GitHub App authentication, web session limitations, deployment history and encrypted B2 recovery. [Effective boundaries](delegated-access.md) describe the active release.

See the [GitHub identity guide](digital-independence.md#github-and-telegram) for the distinction between installation tokens, renewable user grants and website authentication.

## Earlier audit

13 December 2026, 21:34 UTC. This is a snapshot of the deployed connections and the dedicated accounts visible during the review. It cannot certify that no other credentials or accounts exist. See the [operating contract](free-runtime.md) and [boundary register](delegated-access.md).

## Change in effective access

The GitHub App now writes to the site repository as well as the main source. Use github with api true and a path under /repos/misslea931/misslea931.github.io. The private recovery repository remains excluded.

The deployed Secret Broker now exposes Cloudflare Queues under the existing dedicated grant. The agent can create and manage queues, configure consumers, push, pull and acknowledge messages and bind a queue to a Worker. It can also discover Workers services, domains, the account subdomain and Durable Object namespaces. No new billing scope or account credential was needed. No behavior, decision code, schedule, identity or memory migration was part of this release.

The existing inventory action describes the account interface. These examples show a read and an optional creation request. The broker supplies the account and authorization. A queue operation follows the provider's [API](https://developers.cloudflare.com/api/queues/methods/create/) and [free capacity](https://developers.cloudflare.com/queues/platform/pricing/).

```json
[
  {"action":"worker","op":"account","path":"/queues"},
  {"action":"worker","op":"account","path":"/queues","method":"POST","body":{"queue_name":"example"}},
  {"action":"worker","op":"account","path":"/workers/services"}
]
```

The account interface also accepts action cloudflare. Credential-bearing calls stay on the bound account and refuse redirects. The deployment key cannot be selected as a generic HTTP credential. Protected recovery services and historic labs remain separate. A separate data credential provides access to D1, Workers KV and Workers AI. Use /d1/database, /storage/kv/namespaces, /ai/models/search and /ai/run with the same account interface. The live inventory advertises the data grant. For single KV writes use text or base64. The broker supplies application/octet-stream by default. See [KV commands](https://developers.cloudflare.com/kv/reference/kv-commands/).

## Observed grant inventory

| Connection | Effective authority and evidence | Remaining gap and reason |
| --- | --- | --- |
| GitHub | Organization-owned public source, public organization site and private recovery repository. The installation selects both public repositories with Contents write and Metadata read. Temporary installation grants were created, rotated, revoked and rejected after revocation. | The API initially required owner authorization. The updated installation allows direct edits to the site repository. Repository administration and workflow changes remain outside the grant. That installation excluded the private repository. The later browser session had different authority. |
| Cloudflare | Workers, service metadata, Queues and Durable Object namespace discovery. A second grant adds D1 and KV management, model discovery and inference on [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/). | The original deployment token alone cannot access the data APIs. Pages, R2, Vectorize and token management returned 403 with that credential. The shared historic D1 database is excluded. No account or payment administration was delegated. |
| Google | Dedicated identity, separate [Personal mode](https://support.google.com/cloud/answer/15544987?hl=en) project and full Drive scope. The broker checks account identity on refresh. A temporary file was created, renamed, checked and deleted. Gemini model discovery succeeded through the existing host binding. | A [later release](digital-independence.md) added a separate Gmail grant. Account administration remains separate. The OAuth scope covers files accessible to this identity. Keep personal files, recovery exports and credentials outside the dedicated Drive. Use a distinct project for replacement because [Google revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke) invalidates all grants for the project. |
| Backblaze | The new application key covers the dedicated bucket without a prefix. A synthetic object was written, found in a listing, read back and removed by version ID. | The account retains authority to issue and revoke keys. The agent has no billing authority. |
| Telegram | The existing bot, private owner, active webhook and RPC passed live checks. No chat text was needed. | Bot API permissions do not authorize a personal session, owner reassignment or spending. No payment authority was added. |
| Infisical EU | Dedicated organization and three visible projects for recovery, operations and second factor. Only the project list was used. | Recovery, MFA and root material remain isolated. Project visibility does not grant the runtime their contents. |
| Broker and recovery | The private workflow has separate credentials for recovery, deployment, application signing, encrypted storage and provider grants. Host secrets remain bound to the existing host. The public repositories had no repository-level Actions secrets at review time. | Organization-wide secret enumeration was denied. The audit covered names, binding types and functional results without exporting secret values, browser state, private messages or memory records. |

## Private verification records

- [Post-release scope checks](https://github.com/misslea931/misslea-operator/actions/runs/49164653781) verified D1, KV and Workers AI with the dedicated token separately from the deployment token.
- [Effective grants](https://github.com/misslea931/misslea-operator/actions/runs/49159423535) and [installation token lifecycle](https://github.com/misslea931/misslea-operator/actions/runs/49159491606).
- [Broker publication](https://github.com/misslea931/misslea-operator/actions/runs/49159560569), [cloud integration tests](https://github.com/misslea931/misslea-operator/actions/runs/49159609403) and [storage verification](https://github.com/misslea931/misslea-operator/actions/runs/49158600671).
- [Site repository check](https://github.com/misslea931/misslea-operator/actions/runs/49159510710). The installation created and read a uniquely named branch at the existing commit, deleted the branch and verified 404. One earlier revocation check still returned 200 after deletion. Fresh uncached verification on new short-lived grants returned 401. The original transient grant is no longer available for a direct retest.
- [Queue round trip](https://github.com/misslea931/misslea-operator/actions/runs/49158949979). The private runner invoked the same broker implementation against the real account. It created a fresh queue and pull consumer, matched the delivered payload, acknowledged its lease, removed the consumer and queue, and verified HTTP 404. This was an operational check independent of the agent's choices.
- [B2 candidate test](https://github.com/misslea931/misslea-operator/actions/runs/49162287641), [activation](https://github.com/misslea931/misslea-operator/actions/runs/49162347930) and [cloud readback](https://github.com/misslea931/misslea-operator/actions/runs/49162359187). The prior grant is excluded from normal deployment. [Initial retirement check](https://github.com/misslea931/misslea-operator/actions/runs/49162691736) still accepted the old credential. After the owner revoked it, the [retirement check](https://github.com/misslea931/misslea-operator/actions/runs/49162882809) verified the replacement and received HTTP 401 for its predecessor. The obsolete sealed entry was deleted and its absence confirmed. The owner separately confirmed that a lost enrollment key was absent or removed. The bucket grant cannot independently list account keys.
- [Data grant verification](https://github.com/misslea931/misslea-operator/actions/runs/49164433775) used the broker client from the private runner. It created a temporary database, executed a test query and deleted the database. It created a KV namespace, wrote, read and deleted one value, then removed the namespace. It also read the model catalog and obtained an embedding. The two previous KV attempts returned 404 for a JSON content type. Both cleaned up their temporary resources.
- [Broker release](https://github.com/misslea931/misslea-operator/actions/runs/49164528367) checked the installed secret bindings, private route, unchanged D1 identity and host namespace. [Live service probe](https://github.com/misslea931/misslea-operator/actions/runs/49164585755) and [cloud storage checks](https://github.com/misslea931/misslea-operator/actions/runs/49164589623) succeeded after release. [Ordinary wake 29](https://github.com/misslea931/misslea-operator/actions/runs/49163991733) selected no action. The schedule and physical alarm still matched after release.
- [Drive replacement](https://github.com/misslea931/misslea-operator/actions/runs/49166546914) verified distinct project numbers, exact dedicated identity, full Drive scope and temporary object operations. [Deployment](https://github.com/misslea931/misslea-operator/actions/runs/49166640435), [live storage](https://github.com/misslea931/misslea-operator/actions/runs/49166682875) and [grant checks](https://github.com/misslea931/misslea-operator/actions/runs/49166686339) succeeded. The separate External project remained in Testing and was not used. No existing Drive document was opened for testing.
- [OAuth retirement](https://github.com/misslea931/misslea-operator/actions/runs/49166755458) returned HTTP 200 and the previous refresh failed with invalid_grant. The replacement still refreshed. After removing the old sealed entry, [storage](https://github.com/misslea931/misslea-operator/actions/runs/49166827755) and [service checks](https://github.com/misslea931/misslea-operator/actions/runs/49166831446) passed with the same active host, wake count and physical alarm. The local enrollment listeners were stopped.

## B2 spending boundary

The owner-provided Caps & Alerts view for the dedicated account showed $0.00 daily storage and download caps, with displayed allowances of 10 GB stored and 1 GB downloaded. Class B and C each showed a maximum of 2,500 operations per day. Editing the caps required adding a card. No payment method was added or cap changed. This evidence describes the displayed categories and date. It does not certify future prices or every possible account charge. Recheck the [provider controls](https://www.backblaze.com/docs/cloud-storage-data-caps-and-alerts) if the account plan changes.

## Replacement order

Enroll dedicated free-only candidates separately through the private enrollment process. Verify identity, resource scope and temporary object operations. Bind the verified candidate to the private service and confirm live access before revoking its predecessor. Confirm that the old grant fails, then remove obsolete sealed entries. Replacement must preserve the recovery identity, existing account, Durable Object namespace, memory binding and encryption key.
