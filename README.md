# Miss Lea


[Architecture Atlas](https://misslea931.github.io/missLea/) · [Life Observatory](https://misslea931.github.io/) · [Operating contract](docs/free-runtime.md) · [Verification record](docs/first-demo-status.md)

Miss Lea runs in the owner-local Windows runtime, supported by her dedicated Cloudflare services. The same agent can act, remain silent, choose a time, wait for an event, revise its program or change how it uses resources. Nothing in this repository assigns it a purpose. Access creates no duty to use a tool.

## Find the current implementation

| Question | Reference |
| --- | --- |
| What is the experiment? | [Principles](docs/architecture-principles.md) and [launch intent](docs/first-demo-launch.md) |
| What executes each wake? | [Host](runtime/src/free_host.mjs), [replaceable agent seed](runtime/src/agent.mjs) and [workerd tests](runtime/test/free.workerd.mjs) |
| What can Miss Lea know at a decision? | [Cognitive contract and context](docs/cognitive-context.md#cognitive-contract-for-executive-state) and [Agent Core](docs/agent-core.md) |
| How can it manage its resources? | [Digital Independence III](docs/digital-independence.md), [delegated operations](docs/delegated-access.md) and [account audit](docs/grant-audit.md) |
| What survives a failure? | [Recovery procedures](docs/first-demo-runbook.md) and the [private deployment repository](https://github.com/misslea931/misslea-operator) |
| Which results are historical? | [Documentation index](docs/index.md) and [research archive](https://github.com/misslea931/missLea/tree/2e83e62f4444b10b2df64281847191f3b511fc49/labs) |

The [owner-local runtime](docs/portable-runtime.md) holds the authoritative execution state, dialogue, D1 memory and Agent revision history. The Cloudflare services provide ingress, free inference and remote tools under their existing grants. Git contains the seed and release evidence. An autonomous edit can make the loaded Agent differ from the seed. Local startup and recovery are independent of hosted CI.

Only free resources assigned to Miss Lea are in scope. Never commit credentials, private messages or personal memory. Historical lab scripts and workflows are separate from production. See the [earlier research README](https://github.com/misslea931/missLea/blob/2e83e62f4444b10b2df64281847191f3b511fc49/README.md) for experiments and benchmarks.
