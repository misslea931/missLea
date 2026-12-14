# Documentation map

14 December 2026. Start with the [operating contract](free-runtime.md). If a historical account conflicts with current behavior, use the deployed code, actual provider grants and dated [production evidence](first-demo-status.md).

| Subject | Current references |
| --- | --- |
| Experiment | [Principles](architecture-principles.md) and [launch intent](first-demo-launch.md) |
| Agent and scheduling | [Runtime](free-runtime.md), [host](../labs/cloudflare_agent/src/free_host.mjs), [agent seed](../labs/cloudflare_agent/src/agent.mjs) |
| Access | [Digital Independence III](digital-independence.md), [interface and exceptions](delegated-access.md), [grant audit](grant-audit.md) |
| Recovery | [Runbook](first-demo-runbook.md), [private deployment](https://github.com/misslea931/misslea-operator), [retired Operator](operator-v2.md) |
| Public surfaces | [Atlas](../site/README.md), [Observatory](../site/observatory/README.md) |
| Design | [Memory concept](memory-concept.md) and [roadmap](memory-cloudflare-roadmap.md) |

## Research archive

[Evaluation methods](evaluation-policy.md) apply to comparative research. Router comparisons, candidate selections, test limits, lab account names and trial workflows describe specific trials. They have no authority over the running agent. The original decisions remain available in [Git history](https://github.com/misslea931/missLea/tree/2e83e62f4444b10b2df64281847191f3b511fc49/docs).

The following records are historical or experimental. The Cloudflare production entry points are listed above.

- [Evaluation policy — requirements before tests](evaluation-policy.md)
- [ADR-001 — LLM Router for Miss Lea Demo](router-decision-record.md)
- [LLM Router Lab — Fair Comparison Protocol (v1)](router-fair-comparison.md)
- [Fair Comparison — first observed run, 2026-11-13](router-fair-results-2026-11-13.md)
- [LLM gateway security advisory review — 2026-11-13](router-security-advisories.md)
- [Router Lab — symmetric security checks](router-security-comparison.md)
- [Security comparison — 19 symmetric research probes (2026-11-13)](router-security-results-2026-11-13.md)
- [Agent Core — portable synthetic lifecycle and integrated Cloudflare runtime](../labs/agent_core/README.md)
- [Agent + Memory + Sleep Lab — free hybrid prototype](../labs/agent_sleep/README.md)
- [Synthetic Agent Core — first Cloudflare live verification (17 November 2026)](../labs/cloudflare_agent/AGENT_CORE_LIVE_2026-11-17.md)
- [Autonomous Cloudflare lab operations — one-time bootstrap](../labs/cloudflare_agent/AUTONOMY.md)
- [Synthetic Agent Core + Unified Living Memory (D1) integration](../labs/cloudflare_agent/CORE_MEMORY_INTEGRATION.md)
- [Compute Lab — disposable remote execution](../labs/compute/README.md)
- [Identity & Capability Hub — Lab 1](../labs/identity/README.md)
- [Cloudflare service identity — first provider study](../labs/identity/cloudflare-study.md)
- [D1 Living Memory — Cloudflare live acceptance (17 November 2026)](../labs/living_memory/D1_LIVE_STATUS_2026-11-17.md)
- [Unified Living Memory — Cloudflare D1 Phase 1](../labs/living_memory/README.md)
- [LLM Router Lab](../labs/llm_router/README.md)
- [LLM Router Lab — synthetic selection protocol](../labs/llm_router/docs/router-experiments.md)
- [LLM Router Lab — first observed results (2026-11-13)](../labs/llm_router/docs/router-first-results.md)
- [LLM Router Lab — four candidate comparison](../labs/llm_router/docs/router-four-candidate-results.md)
- [Memory Lab](../labs/memory/README.md)
- [Memory candidates — research inventory, not rankings](../labs/memory/docs/candidates.md)
- [Memory Lab — evaluation methodology (aligned to Unified Living Memory)](../labs/memory/docs/memory-experiments.md)
- [Miss Lea Operator Control Plane — V1](../labs/operator_control/README.md)
- [Security Lab — sustainability, secrets, and trusted execution](../labs/security/README.md)
- [SEC-001 — Choosing secret custody for a sustainable Miss Lea (PROPOSED)](../labs/security/selection-criteria.md)
- [SEC-001 — First isolated vendor evidence](../labs/security/trials/README.md)
- [SEC-001 — First executable provider findings (2026-11-15)](../labs/security/trials/results-2026-11-15.md)
- [Storage Lab — recoverable operational state and evidence (historical experiments)](../labs/storage/README.md)
- [STO-002 — Five-way backup engine comparison (prospective protocol)](../labs/storage/backup-comparison-protocol.md)
- [STO-002 — Five backup engines: comparative results (2026-11-15)](../labs/storage/backup-comparison-results-2026-11-15.md)
- [STO-003 — Restricted remote backends and clean-host recovery](../labs/storage/remote-recovery-protocol.md)
- [STO-003 — Restricted remote services and clean-runner recovery: results](../labs/storage/remote-recovery-results-2026-11-15.md)
- [STO-001 — First real encrypted-backup findings (2026-11-15)](../labs/storage/restic-results-2026-11-15.md)
- [STO-001 — Restic encrypted recovery, first real CLI trial](../labs/storage/restic-trial.md)
- [Storage selection criteria — separate personal memory from durable records](../labs/storage/selection-criteria.md)
- [STO-004 — First real Backblaze B2 provider test: verified success](../labs/storage/sto004-b2-results-2026-11-15.md)
- [STO-004 — Real Backblaze B2 connection, one-time trial (SETUP REQUIRED)](../labs/storage/sto004-b2-setup.md)
- [STO-005 — Verified Google Drive second-provider encrypted recovery](../labs/storage/sto005-drive-results-2026-11-15.md)
- [STO-005 — Second real provider: Google Drive (browser-only bootstrap)](../labs/storage/sto005-drive-setup.md)
- [STO-006 — Identical backup generation, two real storage providers](../labs/storage/sto006-dual-provider-protocol.md)
- [STO-006 — Verified identical encrypted generation in Backblaze B2 and Google Drive](../labs/storage/sto006-dual-provider-results-2026-11-16.md)
