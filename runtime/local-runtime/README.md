# Owner-local runtime

This runner hosts the existing Miss Lea Host and replaceable Agent in Workerd on an owner-controlled Windows installation. The existing remote vault retains provider credentials, browser custody, tool grants and free inference services. The Cloudflare Host holds the ingress queue and generation lease after the transfer. Canonical decision state, SQLite storage, memory, Dreaming and alarms reside in the local Host. The SIWC component is optional and its credentials remain in its Windows profile.

See the [portable living state contract](../../docs/portable-runtime.md) for the transfer protocol and [subscription cognition](../../docs/subscription-cognition.md) for provider admission.

## Runtime storage and launch

Use Node.js 24 and the pinned `runtime/package-lock.json`. Run `npm ci` in `runtime`. The default owner-local directory is `%LOCALAPPDATA%\MissLeaLocal`. It contains:

- `release/host.mjs` and `release/initial-agent.mjs`, pinned by SHA-256.
- `release/agent-revisions/`, containing the version history, digests and current/previous revision pointer.
- `state/`, the Miniflare persistent Durable Object and D1 databases.
- `migration.json`, the authenticated generation and import receipt metadata.
- `host.dpapi` or `host.machine.dpapi`, the protected Host bindings and bridge grant.

The Workerd listener binds to loopback, normally port 8765. The CLI's separate management pipe is authenticated by the private Host token. The Agent's outgoing network service allows public network destinations. Host bindings and remote bridge credentials are held by the trusted local runtime, outside the Agent. The bridge has an operation-specific protocol and rejects obsolete generation credentials.

Use the actual pinned release bundles obtained by the owner from the deployed source. For an isolated fixture, `prepare` can bundle the checkout directly.

```powershell
node local-runtime/cli.mjs prepare C:\path\to\instance
node local-runtime/cli.mjs install-release C:\path\to\instance C:\path\to\host.mjs C:\path\to\agent.mjs
node local-runtime/cli.mjs run C:\path\to\instance
node local-runtime/cli.mjs status C:\path\to\instance
```

`prepare` and `install-release` create new files exclusively and return both digests. The `seal` operation reads the exact settings JSON from standard input. Its fields are `version:1`, `hostSha256`, `agentSha256`, `memoryId`, `bridgeUrl`, `bridgeToken`, `bindings` and optional `port`. `bindings` holds the original protected Host credentials, identity and provider settings. The bridge token is supplied as the separate `bridgeToken` field. `GROQ_MODELS` can be a JSON string or array. Supply settings through trusted owner-side code or a private pipeline and avoid writing them into a shell argument or log.

For startup under the current Windows identity, use `seal <instance> --machine` with a directory ACL protected against inheritance and granting access only to the owner's SID and SYSTEM. The machine profile verifier checks the ACL of each credential file and its root. Keep the existing SIWC registration and host ID when converting its custody using `profile-machine`. Run this conversion interactively under the same owner identity once, after securing `%LOCALAPPDATA%\MissLeaAstra` with that ACL. A successful conversion stores the existing registration in `profile.machine.dpapi` under the same exclusive named-pipe lock. Current-user DPAPI remains the default for interactive usage.

The owner may configure Windows Task Scheduler to run the pinned executable with the `run <instance>` command at startup under the same identity, with restart on failure. Startup verifies the cloud generation lease before opening activated persistent state. Connectivity to the existing remote services is needed for startup verification and remote operations. Loss of SIWC leaves the free model routes available. An authenticated generation mismatch fences the old runtime and terminates the launcher.

## Import, checkpoint and transfer

`import <instance>` reads a decrypted owner-only checkpoint from standard input with the versioned logical Host `snapshot`, its `d1SQL`, and optional stable `authorityId` and target `generation`. The destination must be empty and runs frozen until the source authority commits the transfer. The unactivated state is visible through `status`. The `activate` command verifies the exact current lease and proof from the bridge before rearming the native alarms.

```powershell
node local-runtime/cli.mjs activate C:\path\to\instance
node local-runtime/cli.mjs checkpoint C:\path\to\instance C:\path\to\recipient.txt C:\path\to\checkpoint.enc
node local-runtime/cli.mjs handoff C:\path\to\instance C:\path\to\recipient.txt C:\path\to\handoff.enc
```

The recipient file contains the base64url-encoded owner recovery public key. Checkpoints include the logical objects, original clock, D1 memory, current code and revision history, protected Host settings and stable authority. The ordinary checkpoint briefly freezes the Host and thaws it after capture. A handoff writes an encrypted candidate before committing the frozen source, then records the signed source receipt in the encrypted output. The old runtime stays fenced. The destination must import the checkpoint and obtain the new generation through the separate owner control procedure. A recovery from an ordinary checkpoint also requires owner confirmation that the predecessor has been fenced or is unavailable and rotates the generation. The old generation cannot use the remote execution bridge.

The `restore-release <instance> --machine` command accepts a decrypted checkpoint on standard input and prepares a fresh instance with its exact code revision history and protected settings. It does not import or activate the state. The independent recovery private key is held outside this local runtime; the Agent has no access to it.

## Local implementation changes

Miss Lea's own `worker source`, `active`, `versions`, `compatible`, `deploy`, and `restore` operations apply to the continuing local Agent. `patch` uses this same source and version path. The Agent can publish a replacement ES module with the existing isolated bindings. A candidate is validated in a separate Workerd process with network access disabled; its digest and previous version are retained. The next safe idle boundary loads the committed version. A failed runtime launch restores a prior usable version. The owner can also select the preceding revision using `rollback-agent <instance>`. Named remote Worker resources remain under their existing broker grants. The retired Cloudflare Host cannot be restored by a local agent tool that would create a second active instance.

Run `node --test test/local-runtime.mjs` for offline regression checks including persistence, D1 transfer, generation rotation, previous-source fencing, free provider RPC and code restoration.
