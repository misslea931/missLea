# First autonomous Demo — launch baseline

**2026-12-13.** The [current operating contract](free-runtime.md) supersedes the earlier implementation details below. Miss Lea may replace her JavaScript, choose her own wake schedule and use dedicated free resources through the Secret Broker. Initiative is optional. Recovery credentials remain separate.

**Decision date:** 2026-12-11. **Status:** adopted technical launch baseline. The [live status](first-demo-status.md) tracks deployed behavior and acceptance evidence.

This is an engineering contract for the first goal-free, non-personal Miss Lea experiment. It is not an instruction to the runtime model, a new authorization for privileged actions, or a claim of achieved autonomy. The earlier bounded synthetic trials remain historical evidence. This baseline governs the launch milestone where older research plans imply additional prerequisites or mandatory agent activity.

## Experimental intent

Provide a minimal, operationally independent environment in which intentions may arise from experience. There is **no prescribed purpose, occupation, standing task, curiosity drive, survival imperative, or requirement to discover one**. Sustainability and portability are objectives of the engineering project, not objectives assigned to the agent.

The agent may act, form or revise intentions, abandon unfinished work, schedule another wake, or do nothing. An uneventful wake is a legitimate result. Do not reward output, memory writes, tool use, initiative, self-improvement, or frequency of waking. Do not reveal the desired experimental outcome to the runtime model or require it to simulate autonomy. The experiment is about observable behavior, not a claim of subjective experience.

Provide neutral operational context, available capabilities, relevant retained experience and incoming events. Use occasional infrastructure-scheduled neutral wakes, event-driven wakes and agent-requested wakes within a verified free-resource budget. No model inference is needed while asleep. Distinguish ordinary inactivity or an intentional pause from infrastructure failure; respect explicit pauses and the owner's stop control. The scheduler and resource policy must not coerce a substantive action.

## Launch scope and acceptance

Retain working components unless concrete evidence warrants a reversible change. Begin by obtaining a fresh read-only status of the November integration and verifying the active instance, provider entitlements and existing credentials through authorized channels. Preserve earlier experiments; never reset, clone or overwrite their state merely to obtain a green result. Use isolated synthetic fixtures for verification and one separately identified first Demo instance. Do not migrate personal memories or the legacy TinyFund runtime.

| Area | Required evidence |
| --- | --- |
| Agent Core and scheduler | A real cloud deployment, native repeated wake/sleep, supported no-action and agent-selected wake decisions, safe event delivery, persisted operational state, and no dependency on a developer computer, GitHub runner, ChatGPT, Codex, Work or a project coordinator to drive ordinary wakes. |
| Living Memory | The existing replaceable Memory Manager backed by an authoritative durable store (initially D1/FTS5) with bounded recall/context and demonstrated persistence, revision and retrieval across wakes/restarts. Use controlled synthetic fixtures to prove the capability; a free-running agent is not required to write or recall memories on command. |
| Model routing | At least two working free-only model routes with independent provider failure domains, validated compatible decision/tool behavior, provider/quota failover and safe deferral when all free routes are unavailable. Follow ADR-001 where compatible; document material incompatibilities and use a simpler reversible alternative only if it satisfies the existing security and spending gates. Do not require a paid gateway or host. |
| Telegram | Authenticated owner/test-channel communication and event delivery to the same agent instance, with demonstrated inbound and outbound behavior and safe deduplication. No arbitrary public messaging or proactive messaging outside granted scope. |
| Tools and Operator | A minimal useful, scoped tool surface and the existing isolated trusted deployment/credential boundary. Verify authorized execution, rejection of unauthorized calls and non-exposure of secrets. The runtime cannot control or write to the trusted operator repository, escalate permissions, grant itself credentials or bypass owner approvals. |
| Recovery and monitoring | Bounded handling of malformed decisions, transient failures and quotas; safe restart/rescheduling with intact state; visible distinction among normal no-action, intentional pause, quota deferral and blocked/error states. No blind replay of ambiguous side effects. Provide sanitized operational status, actionable alerts and an owner-controlled pause/stop and documented recovery path. |
| Free-only operation and portability | Verify actual account entitlements, current usage and limits for compute, storage, inference, messaging and required hosting. Enforce resource ceilings, fail closed before paid usage and defer safely on exhaustion. No paid fallback, new charges, subscriptions, or paid API keys. Record remaining provider dependencies and a practical path to replace components. |

A fixed synthetic total-wake limit is lab scaffolding rather than the long-term scheduler policy. Replace it for the new Demo with renewable bounded resource limits and owner-controlled suspension; no unbounded retry or inference loops. Existing test/legacy instances and permissions must remain protected.

Acceptance requires live receipts, not just source code, deployment success, a scheduled future alarm or a green synthetic test. Observe the new Demo through multiple consecutive real native wakes. Verify UTC day rollover with a controlled clock and the same quota policy, without advancing the cloud clock or resetting actual consumption. Demonstrate recovery, quota deferral, no-action and routing in controlled tests and verify the relevant live integration without forcing the free-running agent to perform a substantive task. Report actual usage and unresolved limitations; never claim provider independence, perpetual free service, or general recovery beyond the evidence.

## Out of scope

Personal-history import, fully evolved Living Memory, Dreaming, artificial intrinsic motivation, autonomous business/investment activity, Live funding, legal independence, mandatory income, broad external actions and autonomous modification of privileged infrastructure are not launch prerequisites. Existing adopted research directions remain available for later, explicitly authorized stages. No changes to the legacy TinyFund deployment or unrelated founder resources.

## Completion and handoff

Maintain one durable, secret-free launch status in this repository with current evidence, open blockers and next actions. Reconcile the README, architecture and current-status documentation with actual verified results; retain dated historical receipts without rewriting them as current state. The coordinating implementer may choose the order, tooling and reversible engineering changes. Use reviewed, pinned code and the dedicated private Trusted Operator for authorized deployments. No new authority is created by this document. Request owner participation only for genuine access/authorization requirements, material scope or principle changes, or consequential operations outside existing grants.

Finish when the first Demo is deployed, meets the above acceptance gates and operates without the development coordinator. Deliver evidence links, known limitations, a practical operator runbook, and the exact pause/resume/stop controls. If a gate cannot be met, label it blocked and identify the minimum owner action or explicit trade-off needed; do not silently waive it.

Technical readiness is the deliverable. Whether spontaneous initiative occurs is a separate open experimental question. Silence, inactivity and an absence of self-generated goals are valid observations, not engineering defects by themselves.
