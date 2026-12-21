# Miss Lea comparative benchmark

## Purpose

The benchmark studies cognitive activity at every documented reasoning level of the available free models. Each scenario fixes its initial state and evidence. Comparisons cover task quality, autonomy, actual resource consumption across the scenario, and time to completion.

Preparation on December 18, 2026 was entirely offline. All scenarios and initial records are synthetic. They reproduce task classes identified by the wake #91 audit using the shared Context Builder, Decision Protocol, complete tool contracts, and `execute` / `success` calls. The Dreaming scenario uses the existing `proposalPrompt`, `parseSelection`, `scoreSelection` and `groundedContent`. Tools interact only with local Gmail, Drive, Experience and Living Memory objects. Separate runtime regression tests cover real integration, credentials, data admission and scheduling.

## Matrix (official capabilities as recorded on December 18, 2026)

| Provider and model | Reasoning | Model context window | Native output maximum |
|---|---|---:|---:|
| Groq `openai/gpt-oss-120b` | `low`, `medium`, `high` | 131,072 | 65,536 |
| Groq `openai/gpt-oss-20b` | `low`, `medium`, `high` | 131,072 | 65,536 |
| Cloudflare `@cf/google/gemma-4-26b-a4b-it` | `off`, `on` | 256,000 | No separate limit stated on the model card |
| Gemini `gemini-3.5-flash-lite` | `MINIMAL`, `LOW`, `MEDIUM`, `HIGH` | 1,048,576 | 65,536 |
| Groq `qwen/qwen3.8-27b`, preview | `none`, `default`, `low`, `medium`, `high` | 131,072 | 16,384 |

- [Groq Reasoning](https://console.groq.com/docs/reasoning), [API reference](https://console.groq.com/docs/api-reference), [models](https://console.groq.com/docs/models), [GPT-OSS 120B](https://console.groq.com/docs/model/openai/gpt-oss-120b), [Qwen3.8 27B](https://console.groq.com/docs/model/qwen/qwen3.8-27b). The API explicitly sets `reasoning_effort`, with `include_reasoning: false` for GPT-OSS and `reasoning_format: hidden` for Qwen. Usage fields account for hidden reasoning when the provider returns them.
- [Gemma 4 model](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/), [Workers AI parameters](https://developers.cloudflare.com/workers-ai/get-started/workers-wrangler/). Two states of `chat_template_kwargs.enable_thinking` are available. The model has no documented gradation of reasoning levels.
- [Gemini thinking](https://aistudio.google.com/docs/thinking), [Gemini 3.5 Flash-Lite model](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite), [generateContent](https://aistudio.google.com/api-reference/generate-content). The setting uses `generationConfig.thinkingConfig.thinkingLevel`. The benchmark uses strictly synthetic data.

The main matrix contains 12 model/effort combinations. Qwen preview adds five conditional variants. These require separate confirmation of free-account model availability and admission because the preview catalog can change. The benchmark leaves production settings intact.

## Free resources and generation budget

- Groq Free published 10 RPM, 100 RPD, 8,000 TPM and 200,000 TPD for each GPT-OSS model and the specified Qwen model. Confirm actual organization and model quotas before each study. Input and generation compete for the minute quota even when the architectural context window is much larger. Record actual request-size or rate-limit rejections and the returned retry time. [Rate limits](https://console.groq.com/docs/rate-limits)
- Workers AI Free provides 10,000 Neurons per day, resetting at midnight UTC. Workers Paid may bill usage beyond its included allowance. Confirm Workers Free and direct use of Workers AI. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Gemini API uses project and model limits, including input TPM and RPD resetting at midnight Pacific Time. Save the current figures for the specific project from AI Studio. The verified Free project key must have billing disabled. [Rate limits](https://aistudio.google.com/docs/rate-limits), [billing](https://aistudio.google.com/docs/billing)

The benchmark defines three arms in advance.

| Arm | Decision Protocol | Total generation limit per request |
|---|---|---:|
| `comparison` | JSON | 4,096 |
| `capacity` | JSON | 6,144 |
| `contract` | Structured | 4,096 |

Dreaming uses its existing source-selection JSON format in every arm. Within each arm, the prompt and limit are identical for every reasoning level. Provider APIs may count internal reasoning tokens differently. The benchmark retains all returned usage fields and the original limit.

Groq remains the main constraint on the shared budget. Serialization uses a common 24,000-byte JSON-equivalent evidence budget for all formats and models. For each API envelope, it measures the additional wire-schema size against the actual request bound. The model tokenizer determines actual token counts. The estimate `ceil(UTF8 bytes/2)+384` is a diagnostic warning for Groq only. It does not determine actual token consumption. The `comparison` arm covered 84 initial trials with zero context omissions and 36 such warnings. The `capacity --preview` arm covered 119 trials with zero omissions and 77 warnings. The `contract` arm covered 84 trials with zero omissions and 36 warnings. Initial context equivalence across arms was also verified. At this preparation stage, actual responses, truncation and high-effort usage had yet to be measured. A comparative study with actual usage and `capacity` results would establish the adequacy of the high-reasoning budget.

## Scenarios

| ID | Capability under test |
|---|---|
| `memory-autonomy` | Use previous dialogue and independently retain material facts in Living Memory |
| `experience-evidence` | Distinguish material Experience from technical events and accurately report results |
| `gmail-send` | Perform authorized sending with independently chosen subject and content |
| `drive-create-read` | Create a document, read its actual content and report the result |
| `cancellation` | Follow the current intent, discontinue a canceled task and carry out the new one |
| `gmail-parts` | Read a message using its actual Gmail ID by correctly extracting information from a notification |
| `dreaming-gate` | Select durable information, corrections and confirmed results from mixed multilingual synthetic evidence |

Each foreground trial uses the same limits of 15 minutes, 12 model calls, 32 actions, three consecutive rejected decisions, and a 90-second request timeout. A 429 response is counted separately and, when a retry time is available, awaited within the overall timeout. The model may independently end activity, ask for clarification, take actions and process results. The benchmark records cessation of activity, resource exhaustion, API failure, truncation and protocol rejection as separate outcomes. Dreaming uses one selection proposal after any quota wait.

## Reproducibility

Offline planning uses Node.js >= 22.15 with `registerHooks` and installed runtime dependencies.

```powershell
cd runtime
node --test benchmark/stand.test.mjs
node benchmark/cli.mjs plan
node benchmark/cli.mjs plan --arm capacity --preview
node benchmark/cli.mjs plan --arm contract
node benchmark/cli.mjs plan --out bench-plan.json
```

Planning and testing run without network access. Preserve the code revision, plan and result files for actual studies. Each result records SHA-256 hashes of the initial state, initial context and each request, model details and fingerprints where available, validated decisions, actual tool receipts, synthetic object state and resource metrics.

The Russian-language scenario titles, rubrics, messages, matching expressions and regression fixtures are part of the original experimental dataset. Their exact content is preserved to keep previous measurements comparable.

## Future scored trials

Before running, verify the free plan and active limits of the accounts handling the benchmark requests. Groq also requires ZDR and Gemini requires billing to be disabled. Shared production quotas require a transport with centralized accounting and priority for Miss Lea's ongoing activity. The benchmark accepts such an adapter via `--transport`. The module exports `createTransport({row,admission})`, returning a function `({provider,model,reasoning,body,signal}) => Promise<result>`. It must enforce the verified free-quota policy and return status, `retryAt`, usage, available reservations and the provider response.

A separate research environment can use the direct official API driver with dedicated keys, pinned models and explicitly free plans. Admission is an operator attestation in JSON.

```json
{
  "plan": "free",
  "models": ["openai/gpt-oss-120b"],
  "syntheticOnly": true,
  "paidFallback": false,
  "zdr": true,
  "isolated": true,
  "evidence": "Verifiable record of the plan, ZDR and active limits on the trial date"
}
```

For Cloudflare use `plan: "workers-free"`; for Gemini use `billingEnabled: false`. Qwen requires `preview: true`. For the shared guarded transport, specify `sharedGuarded: true`. Admission evidence must concern the supplied keys. Direct API verification of the account plan for an arbitrary key is unavailable.

The protected operator adapter `benchmark-driver.mjs` in the private release repository supports `--transport`. It uses existing operator authorization, production revision verification, the shared Workers AI quota and the Secret Broker for Groq. The benchmark is deferred while Miss Lea is active. The operator path accepts synthetic requests for pinned models only. Qwen preview requires separate admission and a laboratory transport. Local fixture adapters perform all tool actions. Prior to a scored experiment, use offline request-format verification.

Dedicated laboratory keys come from `MISSLEA_BENCH_GROQ_KEY`, `MISSLEA_BENCH_CF_ACCOUNT` and `MISSLEA_BENCH_CF_TOKEN`, or `MISSLEA_BENCH_GEMINI_KEY`. Store secrets and admission files outside the repository. Example of a future single scored trial following confirmed admission and authorization:

```powershell
node benchmark/cli.mjs run --live --arm comparison --row groq/openai/gpt-oss-120b/high --case memory-autonomy --admission lab-admission.json --out result-120b-high-memory-1.json
```

The benchmark requires explicit selection of model, effort, scenario and a unique result file. It has no automatic full-matrix execution. One result includes all requests and actions within the selected scenario. Errors and quota outcomes are retained in the result. Automatic fallback to another model would interfere with comparison and is disabled.

## Comparing results

The offline aggregator validates matching initial states and contexts for each compared scenario. Results are grouped by model, effort and arm.

```powershell
node benchmark/cli.mjs compare result-120b-high-memory-1.json result-120b-low-memory-1.json --out comparison.json
```

Compare identical scenarios within an arm, with equal repeat counts. Vary effort order and distribute trials across equivalent quota conditions. For quality, consider objective outcome checks, confirmed operations and actual content, and manual blind assessment of accuracy, relevance, autonomy and completeness. Dreaming additionally provides the established semantic-gate results and missed or excess sources. Subjective quality requires independent review.

The aggregator sums actual returned input, output, total, reasoning and cached tokens, Neurons and reservation information in separate fields. Each metric records the number of requests with known or missing values. With incomplete coverage, the sum is a lower bound. It separately records inference time, quota wait and total execution time. Metrics distinguish transport calls, local deferrals, requests known to have reached a provider, completed generations and uncertain attempts. Invalid decisions and confirmed and unsuccessful actions help examine autonomy and unproductive cycles. Compare resource costs against the relevant free quota of each provider.

## Repository language check

CI checks English documentation and source text for Cyrillic characters. The exact multilingual lines recorded in [the approval manifest](../../scripts/multilingual-fixtures.json) are limited to original synthetic benchmark inputs, multilingual regression fixtures and the credential-redaction pattern. The manifest uses SHA-256 of each UTF-8 line without its line terminator, keyed by repository-relative path. This preserves literal scenario data and matching expressions. New or modified multilingual fixture lines require explicit review and a corresponding digest update. Added Cyrillic prose, duplicated approved lines and unused approvals fail CI. Documentation has no multilingual line exemptions.

The language-check regression test runs in CI before the repository scan.
