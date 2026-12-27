# OpenAI API catalog

Checked on 27 December 2026 using the local project. The project key returned HTTP 403 for the model list (missing api.model.read). The catalog is based on the [published model directory](https://developers.openai.com/api/docs/models/all), [retirement dates](https://developers.openai.com/api/docs/deprecations) and direct Responses API calls with synthetic text. It covers the verified text routes. It cannot establish the full project inventory.

Use `model` with `provider: "subscription"` and `model: "list"`. The result includes the available efforts, input limits and `openaiApi.prices`. The table links to the current model pages and the [pricing page](https://developers.openai.com/api/docs/pricing) lists the current rates. Each API identifier uses the prefix `openai-api/`, including dated snapshots. API calls use credits. The default remains SIWC `gpt-6.3-astra` at `low`.

For a consultation, supply a model, effort and question or permitted evidence. For a primary decision, use `op: "select"` with a model and effort and set `again: true` on the decision. The selection applies to one next decision in this wake. The adapter requests JSON for primary decisions and permits plain text for consultations. The existing execution deadlines apply, including to Pro calls.

Standard USD per million text tokens. Output includes reasoning. A dash means no cached input discount. Snapshots inherit the family rates. Over 272k input: GPT-6, GPT-5.6, GPT-5.5 (base), GPT-5.4 and 5.4 Pro charge 2x input/cache and 1.5x output for the whole request.

| Model | Effort | Max input | Max output | Input | Cached input | Output | Snapshots |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |

| [gpt-6.3-astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) | low, medium, high, xhigh, max | 922000 | 128000 | 8 | 0.4 | 40 | – |
| [gpt-6.2-astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra) | low, medium, high, xhigh, max | 922000 | 128000 | 8 | 0.4 | 40 | – |
| [gpt-6.2-sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) | low, medium, high, xhigh, max | 922000 | 128000 | 2 | 0.1 | 10 | – |
| [gpt-6.1-sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol) | low, medium, high, xhigh, max | 922000 | 128000 | 2 | 0.1 | 10 | – |
| [gpt-6.1-terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) | none, low, medium, high, xhigh, max | 922000 | 128000 | 1 | 0.05 | 5 | – |
| [gpt-6-astra](https://developers.openai.com/api/docs/models/gpt-6-astra) | low, medium, high, xhigh, max | 922000 | 128000 | 10 | 1 | 50 | – |
| [gpt-6-sol](https://developers.openai.com/api/docs/models/gpt-6-sol) | none, low, medium, high, xhigh, max | 922000 | 128000 | 2 | 0.2 | 10 | – |
| [gpt-6-luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | none, low, medium, high, xhigh, max | 922000 | 128000 | 0.1 | 0.01 | 0.5 | – |
| [gpt-5.6-sol](https://developers.openai.com/api/docs/models/gpt-5.6-sol) | none, low, medium, high, xhigh, max | 922000 | 128000 | 5 | 0.5 | 30 | – |
| [gpt-5.6-terra](https://developers.openai.com/api/docs/models/gpt-5.6-terra) | none, low, medium, high, xhigh, max | 922000 | 128000 | 2 | 0.2 | 12 | – |
| [gpt-5.6-luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna) | none, low, medium, high, xhigh, max | 922000 | 128000 | 0.2 | 0.02 | 1.2 | – |
| [gpt-5.5](https://developers.openai.com/api/docs/models/gpt-5.5) | none, low, medium, high, xhigh | 922000 | 128000 | 5 | 0.5 | 30 | gpt-5.5-2026-04-23 |
| [gpt-5.5-pro](https://developers.openai.com/api/docs/models/gpt-5.5-pro) | medium, high, xhigh | 922000 | 128000 | 30 | – | 180 | gpt-5.5-pro-2026-04-23 |
| [gpt-5.4](https://developers.openai.com/api/docs/models/gpt-5.4) | none, low, medium, high, xhigh | 922000 | 128000 | 2.5 | 0.25 | 15 | gpt-5.4-2026-03-05 |
| [gpt-5.4-pro](https://developers.openai.com/api/docs/models/gpt-5.4-pro) | medium, high, xhigh | 922000 | 128000 | 30 | – | 180 | gpt-5.4-pro-2026-03-05 |
| [gpt-5.4-mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) | none, low, medium, high, xhigh | 272000 | 128000 | 0.75 | 0.075 | 4.5 | gpt-5.4-mini-2026-03-17 |
| [gpt-5.4-nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano) | none, low, medium, high, xhigh | 272000 | 128000 | 0.2 | 0.02 | 1.25 | gpt-5.4-nano-2026-03-17 |
| [gpt-5.3-codex](https://developers.openai.com/api/docs/models/gpt-5.3-codex) | low, medium, high, xhigh | 272000 | 128000 | 1.75 | 0.175 | 14 | – |
| [gpt-5.2](https://developers.openai.com/api/docs/models/gpt-5.2) | none, low, medium, high, xhigh | 272000 | 128000 | 1.75 | 0.175 | 14 | gpt-5.2-2025-12-11 |
| [gpt-5.2-pro](https://developers.openai.com/api/docs/models/gpt-5.2-pro) | medium, high, xhigh | 272000 | 128000 | 21 | – | 168 | gpt-5.2-pro-2025-12-11 |
| [gpt-5.1](https://developers.openai.com/api/docs/models/gpt-5.1) | none, low, medium, high | 272000 | 128000 | 1.25 | 0.125 | 10 | gpt-5.1-2025-11-13 |
| [chat-latest](https://developers.openai.com/api/docs/models/chat-latest) | medium | 272000 | 128000 | 5 | 0.5 | 30 | – |
| [gpt-4.1](https://developers.openai.com/api/docs/models/gpt-4.1) | none | 1014808 | 32768 | 2 | 0.5 | 8 | gpt-4.1-2025-04-14 |
| [gpt-4.1-mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini) | none | 1014808 | 32768 | 0.4 | 0.1 | 1.6 | gpt-4.1-mini-2025-04-14 |
| [gpt-4o](https://developers.openai.com/api/docs/models/gpt-4o) | none | 111616 | 16384 | 2.5 | 1.25 | 10 | gpt-4o-2024-08-06, gpt-4o-2024-11-20 |
| [gpt-4o-mini](https://developers.openai.com/api/docs/models/gpt-4o-mini) | none | 111616 | 16384 | 0.15 | 0.075 | 0.6 | gpt-4o-mini-2024-07-18 |

GPT-4: none omits reasoning. GPT-4 entries retire Jan 14 2027, GPT-5.1, GPT-5.3 Codex and GPT-5.4 nano Apr 1 2027. The adapter omits the reasoning parameter on GPT-4. The other routes pass the selected effort explicitly. Persistent reasoning has a different execution protocol from fixed effort.
