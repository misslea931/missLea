# Portable living state

The continuing instance uses one authoritative execution state. An execution environment owns that state for the duration of its lease. The environment can change without reenrollment, initialization, resetting memory, or assigning new goals to Miss Lea.

## Architecture

| Principle | Implementation |
| --- | --- |
| Single Active Instance | Quiesce the current execution and fence its scheduled and reactive work before activating a destination. |
| Single Authoritative State | Preserve the foreground input ledger, action receipts, memory database, Dreaming checkpoint, mail cursor, private trace retention, and original logical clock. The current environment owns writes. |
| Portable Living State | Transfer a versioned checkpoint containing the authoritative records and reproducible code references. Preserve pending, held and uncertain work and replay protection. |
| Reproducible Deployment | Pin the host and agent source, dependency lockfile, bindings and database schema. Independently validate a destination before importing real state. |
| Independent Recovery | Encrypt checkpoints to an owner recovery key independently held outside the agent and the active machine. Keep recovery access and service credentials separate. |

The owner may move the instance to a compatible environment. Any self-directed change of the agent's implementation must travel with the next checkpoint. The basal instruction remains the same. Optional cognitive resources are admitted by the actual execution environment, the owner grant, data provenance and provider entitlement.

The Windows runtime can use the existing Cloudflare estate for remote tools, protected credential custody, browser operation and free inference. These services execute tool requests and maintain service-specific data. The Windows host owns ordinary decisions, memory, Dreaming and alarms. Keeping the existing isolated Secret Broker avoids duplicating renewable provider credentials or browser profiles. The separate cloud ingress can retain events while the authoritative runtime is unavailable.

## Transfer procedure

1. Prepare and independently test a destination with the pinned runtime and synthetic data.
2. Obtain the source's actual deployed code identity and a current operational status. Preserve existing independent recovery access.
3. Fence the source without discarding its current state or pending intentions. Capture a consistent database export and logical object snapshots, including the original physical alarm values, queue and execution receipts.
4. Seal the checkpoint to the owner's recovery key before exporting it from the trusted operator. Transfer only the encrypted artifact. Verify authenticity, schema, state identity and structural counts locally. Store the destination's protected host credentials separately. Never include a ChatGPT OAuth profile in a portable checkpoint.
5. Import into the prepared destination while its execution is fenced. Verify all transferred tables, object state, free-model transport, tools, restoration and ingress. Record the change of authority as part of the transfer. Activate the destination only after the old environment is fenced.
6. Observe the continuing instance and verify ordinary free inference and an eligible subscription decision, whenever the agent chooses one. Retain the old deployment and encrypted checkpoint for independent recovery. A subsequent transfer must capture the latest authoritative state, including any code revisions and ingress received after the initial transfer.

An uncertain external action remains uncertain. A transfer never resubmits an action solely because its response is unavailable. The owner can recover a failed import from the original fenced source before committing the change of authority.

## Subscription resources

The existing named, owner-controlled Windows SIWC registration supports a local open-source application. It must keep its OAuth credentials within the local Windows profile. The agent may choose an available model and reasoning effort when its request is for the authenticated owner or an expressly authorized local background process. The subscription route excludes other-user activity and unauthorized data, including restricted derivatives. All ordinary memory remains available to eligible free routes. An owner-selected input or a verified public source can be examined separately when the full accumulated context cannot be admitted.

The owner can revoke plan access through ChatGPT. A positive app cap below 100% prevents credit consumption. A quota error, sign-out or unavailable Windows SIWC component leaves ordinary free cognition available. See [subscription cognition](subscription-cognition.md) and [the SIWC terms](https://openai.com/policies/sign-in-with-chatgpt-terms/).

## Windows custody and unattended operation

The Windows owner account runs the local process. The private runtime root and OAuth profile directories have protected filesystem access rules granting access only to that account and Local System. DPAPI machine protection permits the owner's noninteractive scheduled task to decrypt the files. A process using the ordinary local profile and the unattended runtime use the same registration, host identifier and exclusive profile lock. The conversion retains the existing OAuth session in one protected file.

On 20 December, the noninteractive Windows task authenticated to the existing SIWC profile and successfully read the account catalogue of nine models. The account showed the Miss Lea application limit at 80%, credit use disabled, automatic credit purchases disabled and zero credits. The catalogue check consumed no generation allowance. The independently copied Node.js 24.24.0 executable matched the installed binary and its Authenticode signature was valid.

## Verification

This design records the intended contract. The production transfer evidence, exact command examples and recovery test results are recorded as the implementation is commissioned.
