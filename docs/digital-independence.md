# Digital independence

14 December 2026, Kyiv time. This release continues the [same instance](free-runtime.md). There is no assigned objective, required reaction or minimum activity. The host still owns its clock, recovery channel, history, Telegram credentials and storage bindings. The current agent owns its code, event decisions, instructions and provider configuration. See the [grant register](delegated-access.md) for credentials and exceptions.

## Events

Telegram stores a deduplicated update in the private dialogue. An external Worker can request a binding such as `{"type":"events","name":"EVENTS"}` during deployment, then call `env.EVENTS.emit(kind, data)`. The resulting event has source and role external. It cannot confer owner authority. Do not put credentials in events. Normal delivery to the broker and host uses private service bindings.

The [agent](../labs/cloudflare_agent/src/agent.mjs) can implement its own onEvent handler. The supplied handler reads a non-secret wake configuration. An absent policy, an error or an unmatched event defers delivery until the next wake. This check calls no model and does not count as a wake. Rules are ordered. Each supplied field must match. Text contains uses a literal substring. Sender and chat identifiers accept strings or numbers. This example is illustrative and has not been installed.

```json
{"action":"config","op":"set","id":"wake","value":{"default":false,"rules":[{"source":"telegram","sender":"EXAMPLE_ID","contains":"example","wake":true},{"source":"external","kind":"browser_return","wake":true}]}}
```

A matching event can bring a timer forward. If a wake is already running, the next turn can handle the event. An operational pause always wins. The listen action requests no timer. In listening mode the next time and physical alarm are both null. With no matches, that can last indefinitely. The independent owner can resume the instance. The two-hour fallback is unchanged for ordinary idle decisions and interrupted execution. The observatory publishes a snapshot at wake completion, so it need not reflect an intervening event immediately. No inbox poller was added.

## Mail

The [Personal mode](https://support.google.com/cloud/answer/15544987?hl=en) Gmail client is in a separate project from Drive. The private broker checks the exact mailbox and [full mail scope](https://developers.google.com/workspace/gmail/api/auth/scopes) when refreshing. The mailbox is dedicated to Miss Lea. The OAuth credentials are never included in an action. A draft can be created with action gmail, op draft, to, subject and text. Send uses op send. Relative Gmail v1 users/me paths, method and body support listing, reading, composing, labels, threads, trash and deletion. Sending requires a deliberate request. No outgoing test email was sent.

The broker returns selected envelope fields and readable text. It omits raw MIME, access credentials, attachment downloads and settings. Recognized authentication or recovery messages return identifiers and a private marker. The detection is heuristic. Arbitrary content may contain secrets the broker cannot recognize. Do not use this mailbox as the independent recovery vault. A full Gmail grant is sensitive and can delete mail. Keep founder accounts separate.

After a mail, browser or Drive action the supplied decision loop processes subsequent results using native Workers AI. [Cloudflare describes its data use](https://developers.cloudflare.com/workers-ai/platform/data-usage/). The agent can replace this code. This routing choice alone cannot guarantee compliance for new software. Respect the [Google Workspace user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy). Keep private correspondence out of public code, training data and general logs.

## Browser and human return

The broker holds a private [Browser Run binding](https://developers.cloudflare.com/browser-run/reference/browser-binding-api/). [Workers Free](https://developers.cloudflare.com/browser-run/pricing/) includes ten browser minutes per day. There is no paid fallback. The provider can close idle or exhausted sessions. The default keepAlive is 60000 ms. Select a longer provider-supported interval when opening a session for a handoff. Keeping the browser idle consumes capacity.

- Use action browser, op open, a unique id, optional keepAlive in milliseconds and an HTTPS URL. Operations include go, read, tabs, newTab, click, press, fill, save, restore, handoff, status, close, list and forgetProfile. Use selector for an element, tab for a tab index, text for ordinary input and handle for a password. Save and restore copy cookies for the current origin into or out of encrypted storage keyed by the session name. Reuse that name after closing. Site-specific storage, hardware keys and persistent browser profiles may require another login.
- When a service requires a human, request handoff and convey its return command to the owner. The owner uses [Cloudflare Browser Run, Live Sessions, Open](https://developers.cloudflare.com/browser-run/features/live-view/) in their authenticated dashboard. Do not paste Live View URLs, passwords or codes into a chat. Use only a permitted service and a dedicated identity. The human can complete the check and close the viewer.
- Send `/browser_done SESSION_ID` in the owner's private bot chat. Only that authenticated owner can release the broker lock. The command stays outside the ordinary dialogue. A browser_return event follows the same wake policy as any other event. To continue before a session expires, Miss Lea can choose a matching rule or a short timer. An expired session must be closed and reopened. No automatic CAPTCHA solver or bypass exists.

## Registration and authentication

Use only services and account types permitting automation. A registration can use an ordinary provider form or its documented API. Generate separate encrypted handles for each credential. The API's fields map accepts a handle per body field and optional totp for an authorized machine factor. Set form to true for form encoding. The capture option stores JSON response fields directly as encrypted handles. A list of captures stores paired OAuth tokens together. A missing optional refresh token preserves the existing one. For example, an already authorized service can rotate its tokens as follows.

```json
{"action":"api","origin":"https://service.example","path":"/oauth/token","method":"POST","form":true,"body":{"grant_type":"refresh_token"},"fields":{"refresh_token":{"handle":"service-refresh"}},"capture":[{"id":"service-access","field":["access_token"]},{"id":"service-refresh","field":["refresh_token"],"optional":true}]}
```

Credentials stay bound to the issuing HTTPS origin. Issuers with separate resource hosts, nonstandard signatures or interactive consent can need a trusted adapter. TOTP uses a provider-issued Base32 seed, SHA-1 and 30-second steps. Human MFA, root credentials and recovery codes remain independent. Rotate remote passwords using separate current and candidate handles. Confirm new access before forgetting the old handle. Forgetting a local value does not revoke a remote grant. A provider receiving credentials must be trustworthy. A hostile page or API may reflect transformed sensitive data.

## Telegram

The existing bot and webhook continue to operate. No personal session or new phone number was provisioned. A [Telegram client](https://core.telegram.org/api/obtaining_api_id) needs an independently authorized identity and API credentials. No dedicated user account was provided and acquiring a number is deferred. [API terms](https://core.telegram.org/api/terms) and [content licensing rules](https://telegram.org/tos/content-licensing) restrict AI use of Telegram data. A number alone does not establish permission. A future transition requires a permitted use case, any required consent and verified inbound and outbound traffic before retiring the bot. Do not borrow the founder's account or copy a personal session.

## Evidence

- [Host continuity](https://github.com/misslea931/misslea-operator/actions/runs/49174424587) and [live agent source](https://github.com/misslea931/misslea-operator/actions/runs/49174462984) verified the pinned release. The host retained its state, clock, namespace and D1 binding.
- [Gmail candidate](https://github.com/misslea931/misslea-operator/actions/runs/49173984710) passed in the private runner. Earlier combined jobs printed mail false even though their aggregate status was green. The broker was corrected to reject redirects using the Workers-compatible manual mode. Mail is now required in the combined check.
- [Cloud verification](https://github.com/misslea931/misslea-operator/actions/runs/49174533508) created, read and removed a temporary Gmail draft. The live browser loaded the public Atlas, filled its search field, suspended broker input, refused an ordinary return request, accepted the host's owner-only return path, read the page again and closed. This verifies the control path. No human challenge, third-party registration or account switch was performed.
- The private test suite exercises a synthetic service with signup, TOTP, password change, login, revocation and paired OAuth refresh. The [workerd test](../labs/cloudflare_agent/test/free.workerd.mjs) exercises deferred messages, an interrupting sender, timer-free listening, external events and owner pause. These are controlled tests, separate from the agent's voluntary behavior.
