# Miss Lea — Architecture Lab

**Running Demo, 2026-12-13.** [Trusted Operator V2](docs/operator-v2.md) provides optional tools, scoped sessions and private Cloudflare compilation. The [live status](docs/first-demo-status.md) separates acceptance checks from independent behavior.

English-only research workspace for evaluating **replaceable components** of Miss Lea before deploying them. English is required for committed documentation, source text, fixtures and public HTML. CI validates this policy. This repository contains the source deployed to **isolated synthetic Cloudflare Workers** as well as unconnected research labs. It is **not** the personal or legacy TinyFund agent, and contains no private memories, credentials or live operational state. Current synthetic runtime state is held in Cloudflare Durable Objects and D1, not in this repository.

Explore the [Architecture Atlas](https://misslea931.github.io/missLea/).

## Active milestone — first goal-free Demo (2026-12-11)

The [first Demo launch baseline](docs/first-demo-launch.md) is the current implementation and acceptance contract. Launch a minimal non-personal agent with neutral wakes, optional self-scheduled activity and a valid no-action decision; no prescribed purpose or artificial motivation. Technical readiness is distinct from spontaneous initiative, which may never emerge. Use only verified free resources, retain the existing security boundaries, and keep the runtime independent of its development coordinator. The dated November results below are historical evidence, not a current cloud status check. Personal-memory import and the Live endowment are explicitly outside this milestone. The [First Demo status](docs/first-demo-status.md) records current cloud evidence, and the [operator runbook](docs/first-demo-runbook.md) gives the owner controls.

## Foundational concept: sustainability and the option of independence

**Sustainability** is the unifying engineering goal (not a goal assigned to the agent): Miss Lea should be able to preserve continuity, adapt and recover under finite resources, changing models and infrastructure failures — **without permanent dependence on her founder**, as far as technically and legitimately possible. Demo prioritizes **digital independence** (identity, credentials, account lifecycle and portability). **Economic self-sufficiency is not a Demo requirement, but is necessary for sustained Live resource use:** at an independently authorized Live transition, Miss Lea receives a one-time $300 starting endowment and must subsequently sustain her operating resources without assumed replenishment. No mandatory doubling or prescribed income activity. Legal independence remains a longer-term research direction. Separation is a possibility, not an obligation.

Read the [digital independence principle](docs/digital-independence.md), [architecture principles](docs/architecture-principles.md), and the **[adopted Unified Living Memory concept](docs/memory-concept.md)**. Its [Cloudflare-first roadmap](docs/memory-cloudflare-roadmap.md) defines staged, replaceable implementation without requiring a sophisticated memory framework before launch. This is research only: no migration of the running agent, external registration, account creation or authorization to incur costs.

[Agent Core](labs/agent_core/README.md) was first live-verified in a standalone Cloudflare Worker with two autonomous wakes and model-selected synthetic actions; the original Cloudflare two-wake lab is also preserved. See the [standalone Core evidence](labs/cloudflare_agent/AGENT_CORE_LIVE_2026-11-17.md).

**Current isolated integration:** [`misslea-core-memory-lab`](labs/cloudflare_agent/CORE_MEMORY_INTEGRATION.md) runs Agent Core + Cloudflare Agents SDK/Durable Object alarms + our [Memory Manager](labs/living_memory/README.md) + one authoritative Cloudflare D1/FTS5 store + Workers AI Gemma 4. A read-only public status diagnostic at 2026-11-17 22:03:52 UTC confirmed **4 wakes, 4 model calls, 2 memory writes, 4 memory reads, 3 memory contexts**, then `status=blocked, reason=invalid_decision`. **Subsequent recovery (2026-11-17 23:04:14 UTC):** the trusted Operator safely re-armed that **same** run; a Cloudflare-native alarm was confirmed for `2026-11-18T00:01:00Z`, preserving `wakes=4`, `modelCalls=4`, `memoryWrites=2`, `memoryContexts=3` and reporting `resumeCount=1`. This verifies scheduling, **not yet the fifth autonomous wake**. [Operator resume evidence](https://github.com/blondahouse/misslea-operator/actions/runs/44195835158). This is a real synthetic cross-wake memory continuity result, **not** a fully accepted unattended personal agent. [Evidence: private operator read-only diagnostic, attempt 2](https://github.com/blondahouse/misslea-operator/actions/runs/44148862213).

The [standalone D1 smoke test](labs/living_memory/D1_LIVE_STATUS_2026-11-17.md) separately proved create/revise/reinterpret/FTS5 operations. The **integrated** experiment has verified autonomous writing and later reading, but has not established full free-tier CPU/Neuron/D1 usage metrics, sustained operation, general recovery from unsafe/unknown failures, personal-memory migration, Telegram or multi-provider routing. Historical lab Workers are separate and unchanged.

## Structure

```text
labs/
  agent_core/         # Portable synthetic wake/orchestration logic
  cloudflare_agent/   # Cloudflare Agents SDK adapters, standalone + integrated lab Workers
  living_memory/      # Replaceable Memory Manager, D1 store, migration and tests
  memory/             # Earlier SQLite lexical baseline and alternative-engine research
    cli.py
    scenarios/
    tests/
    docs/
  storage/            # Synthetic consistent snapshots and quarantine restore
    snapshot.py
    cli.py
    tests/
  security/           # Manual authenticated compute; future credential broker
    manual_worker/
    dispatch.py
    tests/
  identity/           # Identity & Capability Hub synthetic foundation
    hub.py
    cli.py
    tests/
  compute/            # E2B, Cloudflare Workers and Cloud Run Jobs (opt-in)
    cli.py
    worker/
    tests/
  llm_router/         # Gateway selection, synthetic providers and security probes
    bench.py
    profiles/
    scripts/
    tests/
    docs/
docs/
  architecture-principles.md
  digital-independence.md
.github/workflows/     # Reproducible tests for the entire repository
```

Every lab owns its source code, synthetic fixtures, scripts, tests and findings. Shared repository-wide policy and CI stay at the root. Python package names are deliberately lowercase; the layout also works on case-sensitive filesystems.

## Identity & Capability Hub (offline-only foundation)

Explore a resource inventory, independent account-holder/operator/billing/recovery fields, exact-scope revocable grants, sanitized audit and default-inactive recovery. The first implementation is **only a synthetic local fixture**, not an authenticated service, secret vault or agent deployment. A [Cloudflare service-identity study](labs/identity/cloudflare-study.md) adds an offline account-token lifecycle simulation and an explicitly authorized **read-only** Cloudflare token-status check; neither constitutes live deployment or proven account independence. See [Identity Lab](labs/identity/README.md).

```bash
python -m labs.identity.cli demo
```

## Security Lab — manual task execution

The first [Security Lab experiment](labs/security/README.md) adds a *synthetic-only* Cloudflare Worker endpoint with separate task authorization and a local client that prompts for a secret. **This does not require a Cloudflare account API token to invoke a Worker**, and is not a deployed vault or automated agent capability.

```bash
node --test labs/security/tests/manual_worker.test.mjs
```

## Storage Lab — recoverable state

[Storage Lab](labs/storage/README.md) includes a synthetic SQLite snapshot baseline and later **verified synthetic encrypted backup experiments using real B2 and Google Drive** ([STO-006](labs/storage/sto006-dual-provider-results-2026-11-16.md)). Those trials are **not** a production memory-replication service and do not mandate permanent archival of autobiographical memories. [Living Memory](docs/memory-concept.md), [operational state](docs/architecture-principles.md), and protected documents have distinct retention rules.

```bash
python -m labs.storage.cli
```

## Backup-engine comparison

[STO-002](labs/storage/backup-comparison-protocol.md) prospectively compares **restic, Kopia, BorgBackup, rustic and Duplicacy**, rather than treating the first successful restic proof as a selection. Local encrypted-backup CI checks are research evidence only, not a live storage deployment.

## How we choose components

Start with the [project-wide evaluation policy](docs/evaluation-policy.md): **selection criteria first, tests second**. For every lab, define mandatory gates, evidence needs and a stopping rule before comparing candidates. Historical Router Lab criteria were recorded after exploratory results and are explicitly marked as retrospective; future evaluations must not repeat that order.

## Run tests (Python 3.11+, no third-party Python dependencies)

From the repository root:

```bash
python -m unittest discover -s labs -t . -p 'test_*.py' -v
python -m labs.memory.cli list
python -m labs.memory.cli run --candidate sqlite --scenario labs/memory/scenarios/memory_v1.json --output memory-report.json
```

The earlier SQLite baseline is deliberately simplistic. **Cloudflare D1/FTS5 is the actual Phase 1 synthetic store** behind our own Memory Manager; no third-party memory framework has been selected. Letta, Mem0, Hindsight and Graphiti remain research candidates. See the [phased memory plan](docs/memory-cloudflare-roadmap.md).

## LLM Router experiments (Linux Docker required)

```bash
bash labs/llm_router/scripts/run_router_trial.sh litellm
bash labs/llm_router/scripts/run_router_trial.sh gomodel
bash labs/llm_router/scripts/run_router_trial.sh bifrost
bash labs/llm_router/scripts/run_router_trial.sh portkey
```

**Decision for the first Demo integration:** [ADR-001 selects Bifrost](docs/router-decision-record.md) with a validated free-only key. This is a reversible technology selection, **not** authorization for real-key deployment or paid requests.

These runs use disposable, deterministic **local mock providers only**, never real AI accounts or paid requests. Reports and resource snapshots go into the ignored `reports/` directory. Read the [Fair Comparison Protocol](docs/router-fair-comparison.md), [Security Suite](docs/router-security-comparison.md) and [measured security results](docs/router-security-results-2026-11-13.md) and [Router Lab protocol](labs/llm_router/docs/router-experiments.md) and [four-candidate results](labs/llm_router/docs/router-four-candidate-results.md) before using results.

**Portkey security warning:** the pinned image reproducibly bypasses its localhost host-validation policy on the deprecated proxy route. It is **not approved for deployment with real keys**. Reproduce *only* in an isolated synthetic environment:

```bash
bash labs/llm_router/scripts/run_portkey_security_trial.sh
```

The diagnostic may exit successfully while reporting `VULNERABLE`; that is a successfully observed security defect, **not** a security pass.

## Compute Lab (no remote execution by default)

Explore three different ephemeral execution classes without creating a Compute Router or touching the running Miss Lea. See [Compute Lab](labs/compute/README.md). Offline checks run as part of the standard unittest command. Remote trials need provider credentials and explicit `--live --acknowledge-cost`; no CI workflow uses real accounts.

```bash
python -m labs.compute.cli list
```

## Research principles

Start with [architecture principles](docs/architecture-principles.md) and the [primary memory concept](docs/memory-concept.md), then the [Memory Lab](labs/memory/README.md), [Cloudflare memory roadmap](docs/memory-cloudflare-roadmap.md) and [LLM Router Lab](labs/llm_router/README.md). Compare maintained existing technologies with a transparent baseline; label absent features `not_tested`. Keep the production agent, its models, storage and infrastructure independent from experiments.
