# Agent Core

The host owns the input ledger, alarm, and execution receipts. Miss Lea owns her decisions, tools, model routing, event rules, and timing. The opening instruction about identity and goals is the original text. The core uses the existing Cloudflare Free workers, SQLite Durable Object, broker, and D1 memory.

## Decision transport

The executor validates one ordered decision envelope before it starts a tool. A provider with native function calling receives a side-effect-free `submit_decision` function. Its arguments describe the ordered tools and timing controls, including an empty plan or a request to decide again. The same executor can accept a provider-constrained structured output. An unfamiliar route retains a strictly validated JSON compatibility path. The current tool catalog supplies the supported action names and accepted arguments. Provider validation guides generation. Local Zod and the existing action validators enforce the executable contract and operation-specific rules. [Workers AI function calling](https://developers.cloudflare.com/workers-ai/features/function-calling/) · [Gemini function calling](https://aistudio.google.com/docs/function-calling) · [Gemini structured outputs](https://aistudio.google.com/docs/structured-output) · [Zod JSON Schema](https://zod.dev/json-schema)

The provider transports leave dispatch with the actor. For this runtime, adding SDK-managed execution would duplicate the actor's receipt and interruption handling. The existing Workers AI binding and Gemini REST client provide the needed wire formats. The AI SDK documents the same function and argument contract for runtimes that use its provider and execution abstractions. [AI SDK tool calling](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling)

The production canary uses synthetic decisions to measure the available native and structured modes. The results are capability hints for known default routes. A malformed response can receive bounded correction or a supported fallback before dispatch. The correction carries a validation reason and the current context. An exhausted format attempt is recorded as a technical decision failure. A valid quiet plan records a choice to take no action. Repeating the loop through `again` keeps the current work and receipts in view.

## Input and execution lifecycle

A verified input gets a stable identity. Delivery into a wake separates newly admitted input from unresolved work carried forward. The host can abandon an interrupted claim and safely make the unresolved input available to a later decision. Miss Lea can explicitly resolve or defer an input. An acknowledged quiet choice applies to the inputs the decision actually saw. A reactive answer uses a current eligible claim linked to its input.

The host records a validated intention before dispatch. The action receipt describes the confirmation, definite failure, or uncertainty seen at the execution boundary. An interruption after dispatch preserves uncertainty, because a remote service can take effect before the acknowledgement is stored. The next decision sees the unresolved input and recent execution receipts. Recovered work is evidence for a new decision. Previously dispatched actions have no automatic replay path.

Recovery of historical inputs is scoped to the audited failed wake and its original open claims. The commissioning check verifies the trace and the original receipts before making selected input reachable again. The recovery operation imports input references into the lifecycle ledger and leaves any original dialogue and experience intact.

## Wake policy

Authenticated private owner Telegram input uses prompt reactive wake scheduling when there is no explicit policy. A short anchored coalescing window can gather nearby inputs. Miss Lea can explicitly opt in or defer through the existing first-match `wake` rules and can replace her event hook. A failed routing evaluation is recorded as a technical outcome and the input remains available. A physical alarm provides its recorded trigger independently of the kinds of input in the batch.

An incoming event during a foreground wake can request another wake according to the policy. A deliberate sleep, wait, pause or quiet choice remains available. Technical retries can keep unresolved work eligible without creating new incoming messages. Dreaming uses its independent alarm and checks foreground admission and the current generation before committing.

## Audit and release

Runtime Trace records the provider format, validation result, bounded recovery attempt, actual wake trigger, current input disposition, and confirmed or uncertain receipts. Public Observatory reports aggregate routing and wake outcomes. Private bodies, event identifiers, and credentials stay outside the public file.

The private release checks the active Agent digest and confirms namespace, data, alarm and counter continuity. Run the synthetic provider check before deploying the new Agent. The protected wake preview evaluates the actual deployed policy with a synthetic input and leaves the queue and alarm intact. A natural wake verifies the complete foreground path. See the [runtime test suite](../runtime/README.md) for action validation, interruption, wake policy and storage checks.
