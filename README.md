# Miss Lea

[Architecture Atlas](https://misslea931.github.io/missLea/) · [Life Observatory](https://misslea931.github.io/) · [Operating contract](docs/free-runtime.md) · [Verification record](docs/first-demo-status.md)

Miss Lea runs in a dedicated Cloudflare account. The same agent can act, remain silent, choose a time, wait for an event, revise its program or change how it uses resources. Nothing in this repository assigns it a purpose. Access creates no duty to use a tool.

## Find the current implementation

| Question | Reference |
| --- | --- |
| What is the experiment? | [Principles](docs/architecture-principles.md) and [launch intent](docs/first-demo-launch.md) |
| What executes each wake? | [Host](labs/cloudflare_agent/src/free_host.mjs), [replaceable agent seed](labs/cloudflare_agent/src/agent.mjs) and [workerd tests](labs/cloudflare_agent/test/free.workerd.mjs) |
| How can it manage its resources? | [Digital Independence III](docs/digital-independence.md), [delegated operations](docs/delegated-access.md) and [account audit](docs/grant-audit.md) |
| What survives a failure? | [Recovery procedures](docs/first-demo-runbook.md) and the [private deployment repository](https://github.com/misslea931/misslea-operator) |
| Which results are historical? | [Documentation index](docs/index.md) and [research archive](https://github.com/misslea931/missLea/tree/2e83e62f4444b10b2df64281847191f3b511fc49/labs) |

Cloudflare holds the running program, dialogue and D1 memory. Git contains a seed and release evidence. An autonomous edit can make the live source differ from that seed. No local computer, hosted CI runner or external supervisor is required to make an ordinary decision.

Only free resources assigned to Miss Lea are in scope. Never commit credentials, private messages or personal memory. Historical lab scripts and workflows are separate from production. See the [earlier research README](https://github.com/misslea931/missLea/blob/2e83e62f4444b10b2df64281847191f3b511fc49/README.md) for experiments and benchmarks.
