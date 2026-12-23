# World perception

Miss Lea receives a short view of the world on the first primary decision of each authorized local wake. An empty decision is valid. Collection creates no input, alarm, goal, deadline, model call, memory or message.

## What appears

The Host samples its local cache and the previous wake's outcome and actions. The Agent reserves room for the view before optional history. It can include a short excerpt from an already admitted deliberate recollection, the most recently updated public journal entry, a public discussion space, two general objects and up to two personal items. Smaller requests keep the general objects first. A missing cache is identified explicitly. The clock still gives the UTC instant and the longitude of mean solar noon on Earth.

All published content is untrusted data. A social observation describes a system-created public space and its activity count. The collector reads no private space, incoming correspondence, user post or assignment. It cannot authorize inference. The existing subscription admission, private-context checks, provider limits and wake policy still apply. The authenticated local status reports collection counts and times without the personal ranking or text.

## What changes

The local maintenance loop checks due times while the transferred instance holds authority. Fixed public HTTPS feeds are listed in [world-feeds.mjs](../runtime/src/world-feeds.mjs). No profile, search query, account or interest identifier is sent to a publisher. Network access uses the public outbound boundary, manual redirects, response limits, validators and retry delays. With all sources healthy the nominal schedule is 54 GETs per day across 11 sources. Polling is independent of inspection. Disabling a source hides its objects, prevents new requests and rejects an outstanding response. Re-enabling permits a due refresh within 15 minutes while running.

An object's ID is derived from its source and stable upstream key. Timestamps are milliseconds since the Unix epoch. `at` is the event or publication time, `updated` an upstream edit, `seen` the local capture time of this revision. A failed poll marks retained observations stale. Departure from a rotating feed marks an object archived. Removal from the published journal clears that item from the catalogue on a successful refresh. These changes do not rewrite past experience. Each source retains at most 90 revisions and 92,000 serialized bytes of items. Superseded records age out at refresh after 90 days or sooner under pressure. The Host's ordinary checkpoint includes the cache and preferences.

The default general edition rotates across publishers every two hours UTC, independently of personal ranking. One place remains open to any general source. A second place can carry a recent revision. Prior exposure and following are annotations. The optional personal view starts empty. A follow lasts until undone. Delivered reads of the same source on distinct autonomous wakes within 28 days contribute a score with a 14-day half-life. The last 96 distinct read objects and up to 96 follows are kept. Foreground reads, passive impressions, lists, history, owner messages and unsuccessful calls contribute no score. The personal view deduplicates items already visible elsewhere.

## Local choices

The `world` tool works with cached objects and local preferences. Examples below show its arguments.

| Arguments | Result |
| --- | --- |
| `{"op":"sources"}` | Sources, schedules, freshness, choices and follows |
| `{"op":"list","view":"changes"}` | Latest changed objects. Other views are `common`, `personal`, `social` and `self` |
| `{"op":"list","source":"art","offset":0}` | One source including retained older items. Lists and histories return a next offset |
| `{"op":"read","id":"<object id>"}` | Latest retained record with its provenance and available summary |
| `{"op":"history","id":"<object id>"}` | Revisions, newest first |
| `{"op":"follow","id":"<object id>"}` | Explicit interest. `unfollow` also removes the object's learned contribution |
| `{"op":"set","source":"art","enabled":false}` | Disable one feed. Use `true` to restore |
| `{"op":"set","common":2,"personal":0,"order":"varied"}` | General slots 1 to 3, personal slots 0 to 3, varied or latest order. Zero pauses automatic learning and personal display |
| `{"op":"reset"}` | Clear follows and learned interests, ignoring repeated receipts for the rest of this wake. Preserve source choices, display settings and factual experience |

The existing journal, memory, history and public reading tools remain available for deeper investigation. Following an object does not poll it more often or pin every historical version.

## Evidence and verification

After a matching primary response, the Host extracts visible object revisions from the protected request, including confirmed results actually carried forward. The experience stream records `kind: perception` with the wake, lane, object and revision. Self evidence points to action and memory references without copying private recollection text. Delivery establishes exposure only. There is no inference of agreement, understanding, emotional value or discovery. Failed requests, omitted tool results and background refreshes create no such records. Perceptions are nonmaterial. A delivered, deliberate world read is eligible for Dreaming. Passive cards, lists and self evidence alone do not request consolidation. Still-visible public card titles can accompany eligible evidence in an already admitted Dreaming pass. A prior public perception can also appear with its original wake and sequence in Recent Experience.

Run `node --test test/world.mjs test/local-astra.mjs` in `runtime`. These tests use synthetic public responses and a local model fixture. They check provider requests, restart continuity, scheduled and foreground wakes, evidence, changes, independence, decay, source control and failure handling without live inference.
