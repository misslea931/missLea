export const metadata={
  "version": "4.1",
  "asOf": "2026-12-14",
  "description": "Deployed components, tested capabilities and known gaps as of 14 December 2026.",
  "repo": "misslea931/missLea",
  "operator": "misslea931/misslea-operator"
};

export const categories=[
  {
    "id": "control",
    "title": "IDENTITY & CONTROL",
    "subtitle": "Who is authorized to control dedicated accounts",
    "tone": "#76576c"
  },
  {
    "id": "runtime",
    "title": "AGENT RUNTIME",
    "subtitle": "Durable agent lifecycle on free resources",
    "tone": "#435c6d"
  },
  {
    "id": "compute",
    "title": "INTELLIGENCE & COMPUTE",
    "subtitle": "Models and replaceable compute resources",
    "tone": "#845a26"
  },
  {
    "id": "storage",
    "title": "STORAGE & CONTINUITY",
    "subtitle": "State, storage and recovery",
    "tone": "#486853"
  }
];

export const statuses=[
  {
    "id": "verified",
    "title": "Live verified",
    "short": "Live verified",
    "color": "#4a7859"
  },
  {
    "id": "code",
    "title": "Code / CI",
    "short": "Code / CI",
    "color": "#546d80"
  },
  {
    "id": "lab",
    "title": "Separate evidence",
    "short": "Separate",
    "color": "#a06b2e"
  }
];

export const nodes=[
  {
    "id": "founder",
    "stage": "control",
    "title": "Human assistance",
    "provider": "Owner",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "On demand",
    "detail": "A human can complete required identity checks and manual tasks. Requests wait without opening a browser. Ordinary wakes and deployment decisions need no human approval.",
    "tags": [
      "Human assistance"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "git-private",
    "stage": "control",
    "title": "Private releases",
    "provider": "GitHub Actions",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Optional diagnostics",
    "detail": "The private repository holds release workflows. No CI runner is needed during ordinary wakes. A valid web session with owner privileges can administer the organization.",
    "tags": [
      "Private releases"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "machine",
    "stage": "control",
    "title": "Machine identity",
    "provider": "Infisical EU",
    "owner": "hybrid",
    "status": "code",
    "subtitle": "Encrypted handle storage",
    "detail": "The broker adapter stores encrypted copies in a dedicated project. Synthetic tests passed. A live enrollment check is pending.",
    "tags": ["Universal Auth","Encrypted records"],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/grant-audit.md"
  },
  {
    "id": "infisical-root",
    "stage": "control",
    "title": "Infisical EU",
    "provider": "Infisical",
    "owner": "hybrid",
    "status": "lab",
    "subtitle": "Separate account storage",
    "detail": "The second factor is stored separately from runtime records. No machine binding to the owner recovery projects is configured.",
    "tags": [
      "Infisical EU"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/grant-audit.md"
  },
  {
    "id": "admin-api",
    "stage": "control",
    "title": "Cloudflare services",
    "provider": "Cloudflare API",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Workers, Queues, D1, KV and Workers AI",
    "detail": "Miss Lea can deploy Workers and manage queues, databases and KV namespaces. Separate credentials protect deployment and data access. Tests covered message delivery, SQL, KV readback and model inference. The synthetic database was removed. The active database and its binding were retained.",
    "tags": [
      "Versions",
      "Deploy",
      "Queues"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/grant-audit.md"
  },
  {
    "id": "email",
    "stage": "control",
    "title": "Dedicated email",
    "provider": "Gmail",
    "owner": "external",
    "status": "verified",
    "subtitle": "Dedicated Gmail OAuth",
    "detail": "Gmail has mail and basic settings access. An independent observer queues new events. Cloud tests covered attachments, MIME and a real signup confirmation.",
    "tags": [
      "Consent",
      "Identity"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "browser",
    "stage": "control",
    "title": "Cloud browser",
    "provider": "Cloudflare Browser Run",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Private Chromium and human handoff",
    "detail": "A pending help ticket uses no browser time. The owner completed GitHub sign-in via Live Sessions. A second cloud session confirmed the dedicated account. Reauthentication can require human help.",
    "tags": [
      "Browser Run",
      "Live View",
      "Session"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "registry",
    "stage": "control",
    "title": "Credential handles",
    "provider": "Private SQLite",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Passwords, sessions and OAuth",
    "detail": "Edit provider settings independently. Fill passwords and machine TOTP fields or rotate OAuth tokens without returning their values. Local deletion and remote revocation are separate.",
    "tags": [
      "AES-GCM",
      "HTTPS"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "broker",
    "stage": "control",
    "title": "Credential vault",
    "provider": "Cloudflare",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Isolated secret use",
    "detail": "Credential operations stay in the private vault. Encrypted records can be promoted, backed up and restored. Host and vault rollback compares protected resource bindings.",
    "tags": [
      "Credential vault"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "worker",
    "stage": "runtime",
    "title": "Continuity host",
    "provider": "Cloudflare Workers Free",
    "owner": "external",
    "status": "verified",
    "subtitle": "Same first Demo instance",
    "detail": "The original Durable Object retains the clock, identity and dialogue. A logical wake can continue across resource-bounded segments. Each segment has a private RPC channel and a distinct execution token.",
    "tags": [
      "RPC",
      "Cloudflare"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "agent-sdk",
    "stage": "runtime",
    "title": "Miss Lea",
    "provider": "Cloudflare Worker",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Replaceable decision logic",
    "detail": "No assigned purpose. The agent can act, change code, select models, sleep or do nothing. The running source may diverge from the repository seed.",
    "tags": [
      "Miss Lea"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "alarms",
    "stage": "runtime",
    "title": "Wake policy",
    "provider": "Durable Objects",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Selected events and timers",
    "detail": "Verified private Telegram messages have a short coalescing window by default. Miss Lea can set wake times, choose which events interrupt sleep, or wait without a timer.",
    "tags": [
      "Wake policy"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "state",
    "stage": "runtime",
    "title": "Operational state",
    "provider": "SQLite Durable Object",
    "owner": "external",
    "status": "verified",
    "subtitle": "One continuous history",
    "detail": "The host tracks input, validated intentions, dispatch and receipts. Checkpoints retain work and pending actions through interruptions. Confirmed and uncertain external effects stay visible for review.",
    "tags": [
      "SQLite",
      "Events"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "tools",
    "stage": "runtime",
    "title": "Agent tools",
    "provider": "Mutable JavaScript",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Tools and provider connections",
    "detail": "A shared catalog validates typed tool arguments and supplies standard provider schemas. Miss Lea can extend her tool code, Worker deployments and broker profiles.",
    "tags": [
      "HTTPS",
      "Code",
      "Storage"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "telegram",
    "stage": "runtime",
    "title": "Telegram",
    "provider": "Telegram Bot API",
    "owner": "external",
    "status": "verified",
    "subtitle": "Bot API and webhook events",
    "detail": "The bot can address accessible chats and handle media. The owner role is separate from other Telegram data. A technical receipt verified delivery.",
    "tags": [
      "Webhook",
      "Dialogue"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "quota",
    "stage": "runtime",
    "title": "Free resources",
    "provider": "Provider quotas",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Segment and provider budgets",
    "detail": "Execution checkpoints before reaching segment budgets. Verified reads can be reused briefly, and known free provider limits govern the next available work segment.",
    "tags": [
      "Free plans",
      "Capacity"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "observability",
    "stage": "runtime",
    "title": "Recovery checks",
    "provider": "Private Actions",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Status and service probes",
    "detail": "Authenticated controls verify clock continuity, webhook, vault and D1 without showing chat content. Independent recovery remains available.",
    "tags": [
      "Health",
      "Pause",
      "Resume"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "workers-ai",
    "stage": "compute",
    "title": "Initial LLM",
    "provider": "Workers AI and Gemini",
    "owner": "external",
    "status": "verified",
    "subtitle": "Two free routes",
    "detail": "Cloudflare Gemma and Gemini Flash Lite passed provider probes. Route priority is programmable.",
    "tags": [
      "Inference",
      "Gemma",
      "Neurons"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "llm-router",
    "stage": "compute",
    "title": "Model selection",
    "provider": "Agent JavaScript",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Workers AI and Gemini",
    "detail": "Foreground decision routing uses editable priorities and clients. Dreaming shares the built-in router and checks provider privacy, quality, free capacity and foreground priority before using a route.",
    "tags": [
      "Fallback",
      "JSON"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "memory",
    "stage": "compute",
    "title": "Living Memory",
    "provider": "Cloudflare D1",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Persistent experience",
    "detail": "The same database remains bound across deployment. The model context can be reduced independently of memory storage.",
    "tags": [
      "Continuity",
      "D1"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "memory-manager",
    "stage": "compute",
    "title": "Memory access",
    "provider": "Agent JavaScript",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Direct D1 access",
    "detail": "The seed reads and revises experiences. The agent can run SQL on its own database. Stored experience has no application count cutoff.",
    "tags": [
      "SQL",
      "Revision"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "d1",
    "stage": "storage",
    "title": "Living Memory store",
    "provider": "Cloudflare D1",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Dedicated D1 database",
    "detail": "D1 retained its binding across releases. SQL reads and revisions are available directly. A Time Travel bookmark was obtained. No live memory restore was performed.",
    "tags": [
      "D1",
      "SQL",
      "Time Travel"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "edge",
    "stage": "compute",
    "title": "Worker deployments",
    "provider": "Cloudflare",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Agent-managed releases",
    "detail": "A temporary Worker was published, updated, rolled back and removed without changing the live instance.",
    "tags": [
      "Worker deployments"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "snapshot",
    "stage": "storage",
    "title": "Vault checkpoints",
    "provider": "Vault storage",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Selective backup and merge",
    "detail": "An encrypted checkpoint can include chosen keys, configuration and saved profiles. Import stages a checkpoint separately from an explicit restore.",
    "tags": [
      "Vault checkpoints"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "b2",
    "stage": "storage",
    "title": "B2 storage",
    "provider": "Backblaze B2",
    "owner": "external",
    "status": "verified",
    "subtitle": "Dedicated bucket access",
    "detail": "The replacement grant covers the whole dedicated bucket. A temporary object was uploaded, listed, read back and removed by version ID. Account key management remains separate.",
    "tags": [
      "Storage",
      "Grant"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "drive",
    "stage": "storage",
    "title": "Drive storage",
    "provider": "Google Drive",
    "owner": "external",
    "status": "verified",
    "subtitle": "Dedicated Drive",
    "detail": "Full Drive consent for the dedicated identity. The broker verified OAuth renewal, file creation, rename, readback and deletion. Gmail access stays separate.",
    "tags": [
      "OAuth",
      "Storage"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/grant-audit.md"
  },
  {
    "id": "restore",
    "stage": "storage",
    "title": "Remote recovery",
    "provider": "Backblaze B2",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "B2 round trip",
    "detail": "A disposable encrypted key was recovered after local deletion. The temporary remote version was removed. Decryption still requires the original vault key.",
    "tags": [
      "Remote recovery"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "kv",
    "stage": "storage",
    "title": "Workers KV",
    "provider": "Cloudflare KV",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Dedicated namespaces",
    "detail": "The data grant supports KV operations. There is no dependency on KV for agent identity or wake scheduling.",
    "tags": [
      "Workers KV"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/grant-audit.md"
  },
  {
    "id": "github-app",
    "stage": "control",
    "title": "GitHub App",
    "provider": "GitHub",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Installation and user grants",
    "detail": "The broker issued and revoked installation grants. A separate renewable user grant was checked against the dedicated account and both public repositories. Neither method signs in to the website.",
    "tags": [
      "JWT",
      "GitHub",
      "Installation"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-status.md"
  },
  {
    "id": "github-profile",
    "stage": "control",
    "title": "GitHub profile",
    "provider": "GitHub",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Interactive identity",
    "detail": "The cloud browser restored a profile after manual sign-in. Account permissions can exceed the App grant. Unattended password and TOTP login remains unverified.",
    "tags": [
      "GitHub profile"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "logic",
    "stage": "runtime",
    "title": "Secret Broker logic",
    "provider": "Cloudflare",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Editable private Worker",
    "detail": "Miss Lea can replace broker logic or roll it back using the direct worker interface. Secrets remain behind the vault binding.",
    "tags": [
      "Secret Broker logic"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/delegated-access.md"
  },
  {
    "id": "observer",
    "stage": "runtime",
    "title": "Mail observer",
    "provider": "Cloudflare + Gmail",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Independent alarm",
    "detail": "A separate object queues mail identifiers and sender metadata. The agent can adjust or disable polling and select events without a model call.",
    "tags": [
      "Mail observer"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "ackuna",
    "stage": "compute",
    "title": "External signup",
    "provider": "Ackuna",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Email verification",
    "detail": "A controlled registration confirmed an emailed proof, stored a key privately and authenticated again after redeployment. Miss Lea has no obligation to use this service.",
    "tags": [
      "External signup"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "observatory",
    "stage": "storage",
    "title": "Life Observatory",
    "provider": "GitHub Pages",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Public wake receipts",
    "detail": "Completed wakes are published through the outbox. The public file can lag pending events. The site does not read the private dialogue.",
    "tags": [
      "Life Observatory"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/site/observatory/README.md"
  },
  {
    "id": "profiles",
    "stage": "compute",
    "title": "Provider profiles",
    "provider": "Agent configuration",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Editable API clients",
    "detail": "Reusable profiles select HTTPS providers and encrypted handles. A test account was accessed with its saved profile.",
    "tags": [
      "Provider profiles"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "timing",
    "stage": "compute",
    "title": "Runtime settings",
    "provider": "Agent RPC",
    "owner": "hybrid",
    "status": "code",
    "subtitle": "Change idle and retry delays",
    "detail": "During a wake the agent can inspect the clock and change its schedule defaults. The same interface can reschedule or suspend mail polling. Changes were tested in isolation and the live clock was preserved.",
    "tags": [
      "Runtime settings"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "help",
    "stage": "runtime",
    "title": "Help tickets",
    "provider": "Host SQLite",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Asynchronous owner response",
    "detail": "Pending requests leave the agent free to act or wait. Only the authenticated private owner can return a browser session.",
    "tags": [
      "Help tickets"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "time-travel",
    "stage": "storage",
    "title": "D1 Time Travel",
    "provider": "Cloudflare",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Provider bookmarks",
    "detail": "A live bookmark was checked. Restoring to an earlier time can discard newer memory. A production database rewind was deliberately omitted.",
    "tags": [
      "D1 Time Travel"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/first-demo-runbook.md"
  }
];

export const edges=[
  {
    "from": "git-private",
    "to": "admin-api",
    "label": "executes"
  },
  {
    "from": "admin-api",
    "to": "worker",
    "label": "deployment history"
  },
  {
    "from": "broker",
    "to": "browser",
    "label": "private session"
  },
  {
    "from": "broker",
    "to": "email",
    "label": "Gmail OAuth"
  },
  {
    "from": "registry",
    "to": "broker",
    "label": "handles"
  },
  {
    "from": "broker",
    "to": "admin-api",
    "label": "authorized operations"
  },
  {
    "from": "worker",
    "to": "agent-sdk",
    "label": "starts"
  },
  {
    "from": "agent-sdk",
    "to": "alarms",
    "label": "schedules next wake"
  },
  {
    "from": "alarms",
    "to": "agent-sdk",
    "label": "wakes"
  },
  {
    "from": "agent-sdk",
    "to": "state",
    "label": "reads / writes"
  },
  {
    "from": "agent-sdk",
    "to": "workers-ai",
    "label": "LLM request"
  },
  {
    "from": "workers-ai",
    "to": "agent-sdk",
    "label": "decision"
  },
  {
    "from": "agent-sdk",
    "to": "tools",
    "label": "action"
  },
  {
    "from": "tools",
    "to": "state",
    "label": "event"
  },
  {
    "from": "telegram",
    "to": "worker",
    "label": "private webhook"
  },
  {
    "from": "agent-sdk",
    "to": "quota",
    "label": "provider capacity"
  },
  {
    "from": "worker",
    "to": "observability",
    "label": "metrics"
  },
  {
    "from": "agent-sdk",
    "to": "memory",
    "label": "memory tools (verified)"
  },
  {
    "from": "memory",
    "to": "memory-manager",
    "label": "in-process memory API"
  },
  {
    "from": "memory-manager",
    "to": "d1",
    "label": "indexed read / write"
  },
  {
    "from": "workers-ai",
    "to": "llm-router",
    "label": "replaceable backend"
  },
  {
    "from": "agent-sdk",
    "to": "edge",
    "label": "runs on"
  },
  {
    "from": "agent-sdk",
    "to": "broker",
    "label": "private binding"
  },
  {
    "from": "broker",
    "to": "drive",
    "label": "Drive OAuth"
  },
  {
    "from": "broker",
    "to": "b2",
    "label": "bucket grant"
  },
  {
    "from": "admin-api",
    "to": "agent-sdk",
    "label": "module versions"
  },
  {
    "from": "worker",
    "to": "telegram",
    "label": "owner delivery"
  },
  {
    "from": "founder",
    "to": "help",
    "label": "responds when requested"
  },
  {
    "from": "founder",
    "to": "infisical-root",
    "label": "separate custody"
  },
  {
    "from": "broker",
    "to": "machine",
    "label": "encrypted records"
  },
  {
    "from": "broker",
    "to": "github-app",
    "label": "signs and renews grants"
  },
  {
    "from": "browser",
    "to": "github-profile",
    "label": "interactive sign-in"
  },
  {
    "from": "agent-sdk",
    "to": "logic",
    "label": "private tools"
  },
  {
    "from": "logic",
    "to": "broker",
    "label": "protected operations"
  },
  {
    "from": "broker",
    "to": "snapshot",
    "label": "create or restore"
  },
  {
    "from": "snapshot",
    "to": "b2",
    "label": "encrypted export"
  },
  {
    "from": "b2",
    "to": "restore",
    "label": "authenticated import"
  },
  {
    "from": "restore",
    "to": "snapshot",
    "label": "stage checkpoint"
  },
  {
    "from": "memory-manager",
    "to": "time-travel",
    "label": "optional recovery"
  },
  {
    "from": "time-travel",
    "to": "d1",
    "label": "point-in-time operation"
  },
  {
    "from": "agent-sdk",
    "to": "timing",
    "label": "selects defaults"
  },
  {
    "from": "timing",
    "to": "alarms",
    "label": "idle and retry"
  },
  {
    "from": "timing",
    "to": "observer",
    "label": "poll interval"
  },
  {
    "from": "email",
    "to": "observer",
    "label": "mail history"
  },
  {
    "from": "observer",
    "to": "state",
    "label": "queue metadata"
  },
  {
    "from": "state",
    "to": "alarms",
    "label": "event policy"
  },
  {
    "from": "agent-sdk",
    "to": "help",
    "label": "request"
  },
  {
    "from": "help",
    "to": "browser",
    "label": "start on readiness"
  },
  {
    "from": "help",
    "to": "state",
    "label": "result event"
  },
  {
    "from": "help",
    "to": "telegram",
    "label": "private notice"
  },
  {
    "from": "agent-sdk",
    "to": "profiles",
    "label": "edit"
  },
  {
    "from": "profiles",
    "to": "ackuna",
    "label": "authenticated use"
  },
  {
    "from": "email",
    "to": "ackuna",
    "label": "verification"
  },
  {
    "from": "profiles",
    "to": "registry",
    "label": "origin handles"
  },
  {
    "from": "admin-api",
    "to": "kv",
    "label": "data grant"
  },
  {
    "from": "github-app",
    "to": "observatory",
    "label": "publish counters"
  },
  {
    "from": "state",
    "to": "observatory",
    "label": "completion outbox"
  },
  {
    "from": "admin-api",
    "to": "edge",
    "label": "publish and restore"
  }
];
