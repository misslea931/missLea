# Cloudflare first

The running agent uses the dedicated D1 store for Living Memory and the existing Durable Object for dialogue, wake history and the alarm. [Schema](../runtime/migrations/0001_living_memory.sql) and [operating contract](free-runtime.md) describe the two stores. A code release retains both identities. Do not initialize a replacement database over live data.

The [memory concept](memory-concept.md) describes optional research directions. The retired synthetic D1 database and laboratory Workers were removed after confirming their IDs and dependencies. Current recovery options are documented in the [runbook](first-demo-runbook.md). A checkpoint for handles and cookies does not replicate memory or dialogue.
