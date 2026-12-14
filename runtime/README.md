# Cloudflare runtime

The deployed host is built from [free_host.mjs](src/free_host.mjs). [agent.mjs](src/agent.mjs) is the replaceable starting implementation. Run `node --test test/free.workerd.mjs test/trace.mjs` after npm ci in the runtime directory to exercise host state, delivery, help tickets and listening without using provider credentials.

See [the current operating contract](../docs/free-runtime.md), [verification](../docs/first-demo-status.md) and [recovery](../docs/first-demo-runbook.md). The seed is for a new deployment only. Never initialize over the live state.

The other Worker targets and older deployment instructions are [separate historical experiments](https://github.com/misslea931/missLea/blob/2e83e62f4444b10b2df64281847191f3b511fc49/labs/cloudflare_agent/README.md). Their D1 tables, endpoints, caps and diagnostic states do not describe the current agent.
