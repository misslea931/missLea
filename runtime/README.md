# Miss Lea runtime

The continuing agent now runs in the [owner-local Windows runtime](local-runtime/README.md). The same Host and Agent sources support the previous Cloudflare placement and the portable state protocol.

The host is built from [free_host.mjs](src/free_host.mjs). [agent.mjs](src/agent.mjs) is the replaceable agent implementation. Run `npm test` after `npm ci` in the runtime directory to exercise host state, delivery, context, memory and the independent Dreaming alarm without provider credentials. See the [memory operating contract](../docs/memory-runtime.md) for deployment and verification.

See the [Agent Core operating contract](../docs/agent-core.md) for provider transports, durable action receipts and reactive wake policy.

See the [cognitive context contract](../docs/cognitive-context.md) for the observation source, packing, provider admission and retained evidence.

See [the current operating contract](../docs/free-runtime.md), [verification](../docs/first-demo-status.md) and [recovery](../docs/first-demo-runbook.md). The seed is for a new deployment only. Never initialize over the live state.

The other Worker targets and older deployment instructions are [separate historical experiments](https://github.com/misslea931/missLea/blob/2e83e62f4444b10b2df64281847191f3b511fc49/labs/cloudflare_agent/README.md). Their D1 tables, endpoints, caps and diagnostic states do not describe the current agent.
