# Decision routing and live acceptance

Production observation through wake 271 on 27 December 2026, Kyiv time. This note supplements the release specification.

## Selection

The deployed Agent's readModelRoutes reads the owner-side models configuration. In subscription-only mode it retains supported route shapes with a subscription provider, explicit model and fixed reasoning effort. It preserves their order. A missing, unreadable or entirely invalid list yields the built-in decision route gpt-6.3-astra at low effort. An explicit unsupported model/effort response for all configured candidates can also append the default. Exhaustion, admission checks, request budgets, provider delays and format repair are distinct branches. A malformed response can prompt another attempt on the same route. There is no general rule to replace every failed attempt with Astra.

The Agent may inspect the existing catalog. Its model select operation validates a model and effort against that catalog and stores a one-entry list. The configuration interface can also store ordered alternatives and a dreaming preference. A confirmed change includes readback and applies at the next decision. Reset removes the list. During voluntary reflection a route marked dreaming is preferred when available. Model consultation is separate from changing the primary route.

Subscription-only is a routing namespace on this installation. The existing OpenAI adapter exposes openai-api/gpt-6-luna through the same provider label as SIWC. That route uses API credits. An enabled subscription binding alone cannot establish the billing source. The migration kept the profile, model configuration and autonomy intact. The optional API profile is kept outside the portable checkpoint. Reattach it through existing owner custody when recovering to a new device.

## Confirmed observations

- On 26 December at 04:45:53, wake 258, the execution ledger recorded the Agent selecting openai-api/gpt-6-luna at low effort. The selection event confirms storage. A read-only check after wake 271 found that single entry without a dreaming preference.
- A real owner input arrived before the earlier scheduled alarm. The primary adapter rejected two results at wake 270 with decision_output_json. This 422 was local parsing feedback. The original provider response status cannot be inferred from that code.
- At wake 271 the Host confirmed two primary contexts. Both included the previous 113-character closing note in full. There was no additional associative card in the first confirmed context. The first proposed reply failed validation because of an unknown field. A subsequent valid decision issued one confirmed Telegram reply. All four calls followed the pre-existing API route. Their exact monetary cost was not determined.
- Both wakes closed, with no explicit remember, no change of the note, and no voluntary Dreaming required. Archive intake reached event 19,120 with no pending deliveries. The archive contained 16,081 editions, 99,951 stream rows and 8,650 routes.
- An authenticated checkpoint taken after this exchange was restored with no outbound calls, maintenance or activation. The four objects and D1 matched. All initial edition, stream, route, citation and import receipt rows were checked as unchanged prefixes. The previous and current Agent revisions were each loaded in turn and the Archive returned both new dialogue texts exactly after each restart. No live rollback or duplicate delivery occurred.

The model-format failures are a remaining reliability and possible cost concern. Both categories existed before this deployment. These observations cannot isolate a prompt effect. Preserve strict validation. Test any future change in the model envelope or repair strategy with an offline suite before modifying the decision contract.
