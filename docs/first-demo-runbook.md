# Miss Lea recovery and Secret Broker

Routine operation uses the live agent and broker. For optional diagnostics or repair from outside a failed instance, use the [private control workflow](https://github.com/misslea931/misslea-operator/actions/workflows/control.yml) on main. Run one action at a time. See the [operating contract](free-runtime.md). Never supply chat text or credentials in a dispatch.

## Self-service

Miss Lea can inspect worker active and versions, restore deployed revisions, or redeploy agent and broker logic from source. For the host and vault, compare bindings with compatible before restore. For lost handles follow the [B2 recovery sequence](digital-independence.md#resource-management). Use a D1 bookmark only for an intentional database rollback. Versions and backups have separate retention. The agent may choose to keep no backups.

## Maintenance actions

| Action | Use |
| --- | --- |
| estate | Inspect Workers, namespaces, databases, storage counts and unavailable product APIs. No file contents or chat data are returned. |
| machine-check | Exercise a disposable remote encrypted handle in Infisical when enrolled, including recovery after local deletion. |
| access-review / contract | Check effective deployment identities and binding compatibility without returning secret data. |
| self-check | Create isolated candidate keys, export and recover one from B2, roll back a temporary Worker and check cleanup. |
| management | Read a D1 bookmark and verify agent and broker logic version history. |
| memory-deploy | Apply pinned additive memory migrations and verify host, private agent and alarm continuity. |
| memory-evaluate | Run the synthetic model gate during a free window and read its aggregate results. |
| memory-start | Index prior dialogue receipts once and start the independent memory alarm. |
| memory-status | Read the memory counts, current checkpoint and foreground alarm receipt. |
| mail-status | Observe the separate email clock. |
| user-retire | After successful renewal and removal of the temporary enrollment secret from Actions, confirm its removal from the current broker and test the stored grant again. |
| user-check | Renew the GitHub App user authorization and verify the dedicated identity and both repositories. This rotates the grant and does not open a browser. |
| status | Inspect mode, source, wake count, queue and physical alarm. Compare physicalAlarm with expectedPhysicalAlarm, including earlier routing retries. Listening and agent pause retain nextAt. Silence is valid. Operator pause, stop and a frozen transfer can disarm the clock. |
| digital | Check event routing, credential rotation, Gmail draft lifecycle and browser input, handoff, return and closure. Uses real free capacity. See [human handoff](digital-independence.md). |
| providers | Check bot, private owner, webhook, D1, broker and agent RPC. This does not ask a model to respond. |
| pause / resume | Pause scheduling without discarding waiting events. Resume an operational pause only when appropriate. Respect agent_pause. |
| repository | Create a unique temporary branch at the existing main commit, read it back, verify the SHA, delete it and verify absence. |
| survey / resources | Check account metadata or create, inspect and remove unique storage test objects. In B2 retain the returned version ID for deletion when listing is unavailable. |
| audit / acceptance | Exercise temporary GitHub grants or an isolated Worker, handle lifecycle and storage authorization. These consume real provider capacity. |
| expedite / transport | Technical checks only. Advance an eligible idle alarm or send a one-time labeled Telegram delivery check after real owner input. Neither prescribes an agent action. |
| broker / seed / integrate | Release the private credential service, initialize an absent agent, or upgrade a pinned host after continuity checks. Never reseed a live agent. |
| upgrade | Compare the live agent source digest before writing and after publication. A mismatch with the pinned predecessor stops an administrative overwrite of autonomous changes. |
| rollback | Re-select the pinned preceding host version on a healthy active clock. This does not restore agent code. |

When the agent cannot run its own recovery code, the dedicated Cloudflare deployment history remains available for manual recovery. If the host is unreachable or paused, recover its version directly in Cloudflare. Keep the original Durable Object namespace, D1, identity, bot and encryption key. Check authenticated status after propagation before repeating any write. Verify the services before resuming. Code rollback does not undo external writes or repair data. If a grant is compromised, invalidate it at the provider, rotate its private binding and confirm the old grant fails.

[Archived launch instructions](https://github.com/misslea931/missLea/blob/2e83e62f4444b10b2df64281847191f3b511fc49/docs/first-demo-runbook.md) describe a retired build.
