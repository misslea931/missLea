# Infrastructure and authority

14 December 2026, Kyiv. [Live verification](first-demo-status.md) and [grants and remaining gaps](delegated-access.md) distinguish cloud evidence from tests.

| Account | Current inventory | Verification boundary |
| --- | --- | --- |
| Cloudflare | Four Workers, two Durable Object namespaces, one D1 database. No KV namespaces, queues or custom Worker domains were returned. | Workers and data tokens are separate. R2, Pages and Vectorize returned HTTP 403. These results cannot establish an empty account in those products. |
| GitHub | Public source, public organization site and private deployment repository. The public source runs runtime CI and Atlas publication. The private repository contains the active vault, browser, adapters and release workflow. | App installation and renewable user token cover both public repositories. Organization-level Actions secret inventory was denied. Web access has a separate lifetime. |
| Google | Dedicated Personal mode clients for Drive and Gmail. The current Gmail consent includes settings. The previous Actions copy was removed without revoking the live Google project. Gemini remains a model route. | Drive listed zero live files after cleanup. API grants do not inventory Google Cloud projects or account-level credentials. |
| Backblaze | The active dedicated bucket retains its original name and data grant. No file versions remained at verification. | The bucket key cannot audit or revoke all account keys. |
| Infisical EU | Dedicated runtime project and project-managed machine identity. On 18 December, live enrollment and remote create/list/update/recover/delete succeeded. | The owner recovery projects remain separate. [Verification](https://github.com/misslea931/misslea-operator/actions/runs/50322996360). |
| Communication and services | Bot API and webhook, Gmail observer, Workers AI, Gemini, Browser Run and the Ackuna account continue to serve the active instance. | The telephone and user Telegram account are deferred. |

## Removal evidence

The [initial inventory](https://github.com/misslea931/misslea-operator/actions/runs/49191655531) and [retirement](https://github.com/misslea931/misslea-operator/actions/runs/49191832115) matched deployed revisions and storage identities. The [subsequent inventory](https://github.com/misslea931/misslea-operator/actions/runs/49192494564) verified that only the active services and original database remained in the visible inventory.

- Removed four synthetic agent and memory Workers, the manual compute Worker identified by its lab health response, the retired Operator, compiler and wake program. Removed their four obsolete object namespaces and separate synthetic D1 database. The live alarm, counters and database binding did not change.
- Removed three synthetic Drive archives and 17 B2 versions from the verified November runs. Retained the live storage grants.
- Removed three lab environments, five test secret slots, one superseded private Gmail slot and 308 synthetic CI artifacts. The [pre-cleanup tree](https://github.com/misslea931/missLea/tree/609a304b0343563289652c9bcab8e353a6ccff32) preserves historical evidence. Removing a stored credential copy does not revoke a provider grant.
- The broker no longer reserves retired Worker names or filters a historical database. Protected service code and credentials remain separate because exposing those bindings would allow plaintext disclosure.
