# Dedicated account and grant audit

13 December 2026, 20:27 UTC. This is a snapshot of the deployed connections and the dedicated accounts visible during the review. It cannot certify that no other credentials or accounts exist. See the [operating contract](free-runtime.md) and [boundary register](delegated-access.md).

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

The account interface also accepts action cloudflare. Credential-bearing calls stay on the bound account and refuse redirects. The deployment key cannot be selected as a generic HTTP credential. Protected recovery services and historic labs remain separate. The data API adapter requires a separate data grant. No such grant was active at review time.

## Observed grant inventory

| Connection | Effective authority and evidence | Remaining gap and reason |
| --- | --- | --- |
| GitHub | Organization-owned public source, public organization site and private recovery repository. The installation selects both public repositories with Contents write and Metadata read. Temporary installation grants were created, rotated, revoked and rejected after revocation. | The API initially required owner authorization. The updated installation allows direct edits to the site repository. Repository administration and workflow changes remain outside the grant. The private recovery repository must remain independent. |
| Cloudflare | Active Workers grant, service metadata, Queues and Durable Object namespace discovery. The continuing instance uses D1 and Workers AI bindings. | Direct account D1 and KV calls returned 401. AI catalog, Pages, R2, Vectorize and token management returned 403. These results refer to the current credential. No account or payment administration was delegated. |
| Google | Dedicated identity and storage project. Drive OAuth refresh authorized drive.file. A temporary application file was created, checked and deleted. Gemini model discovery succeeded through the existing host binding. | Full Drive and mailbox access are separate grants. A signed-in Google session alone confers neither on a Worker. A wider Drive grant needs provider consent. Use a distinct project for replacement because [Google revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke) invalidates all grants for the project. |
| Backblaze | The enrolled bucket and prefix accepted a verified upload and deletion by version ID. | The key lacks readFiles, listFiles and writeKeys. A new read/write key from the provider is needed. A key without writeKeys cannot mint its replacement. |
| Telegram | The existing bot, private owner, active webhook and RPC passed live checks. No chat text was needed. | Bot API permissions do not authorize a personal session, owner reassignment or spending. No payment authority was added. |
| Infisical EU | Dedicated organization and three visible projects for recovery, operations and second factor. Only the project list was used. | Recovery, MFA and root material remain isolated. Project visibility does not grant the runtime their contents. |
| Broker and recovery | The private workflow has separate credentials for recovery, deployment, application signing, encrypted storage and provider grants. Host secrets remain bound to the existing host. The public repositories had no repository-level Actions secrets at review time. | Organization-wide secret enumeration was denied. The audit covered names, binding types and functional results without exporting secret values, browser state, private messages or memory records. |

## Private verification records

- [Effective grants](https://github.com/misslea931/misslea-operator/actions/runs/49159423535) and [installation token lifecycle](https://github.com/misslea931/misslea-operator/actions/runs/49159491606).
- [Broker publication](https://github.com/misslea931/misslea-operator/actions/runs/49159560569), [cloud integration tests](https://github.com/misslea931/misslea-operator/actions/runs/49159609403) and [storage verification](https://github.com/misslea931/misslea-operator/actions/runs/49158600671).
- [Site repository check](https://github.com/misslea931/misslea-operator/actions/runs/49159510710). The installation created and read a uniquely named branch at the existing commit, deleted the branch and verified 404. One earlier revocation check still returned 200 after deletion. Fresh uncached verification on new short-lived grants returned 401. The original transient grant is no longer available for a direct retest.
- [Queue round trip](https://github.com/misslea931/misslea-operator/actions/runs/49158949979). The private runner invoked the same broker implementation against the real account. It created a fresh queue and pull consumer, matched the delivered payload, acknowledged its lease, removed the consumer and queue, and verified HTTP 404. This was an operational check independent of the agent's choices.
- [Candidate inventory](https://github.com/misslea931/misslea-operator/actions/runs/49158831845) found zero staged replacement credentials. Existing long-lived grants were retained. No replacement is represented as activated or revoked.

## Replacement order

Enroll dedicated free-only candidates separately through the private enrollment process. Verify identity, resource scope and temporary object operations. Bind the verified candidate to the private service and confirm live access before revoking its predecessor. Confirm that the old grant fails, then remove obsolete sealed entries. Replacement must preserve the recovery identity, existing account, Durable Object namespace, memory binding and encryption key.
