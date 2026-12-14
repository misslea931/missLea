export const metadata={
  "version": "3.2",
  "asOf": "2026-12-14",
  "description": "Observed source and provider evidence, not a live-system dashboard. All architecture data is public-safe.",
  "repo": "misslea931/missLea",
  "operator": "misslea931/misslea-operator"
};

export const categories=[
  {
    "id": "control",
    "title": "IDENTITY & CONTROL",
    "subtitle": "Who is authorized to control dedicated accounts",
    "tone": "#c6a3ff"
  },
  {
    "id": "runtime",
    "title": "AGENT RUNTIME",
    "subtitle": "Minimal independent agent lifecycle",
    "tone": "#79c9ff"
  },
  {
    "id": "compute",
    "title": "INTELLIGENCE & COMPUTE",
    "subtitle": "Models and replaceable compute resources",
    "tone": "#eebd80"
  },
  {
    "id": "storage",
    "title": "STORAGE & CONTINUITY",
    "subtitle": "External evidence, state and recovery experiments",
    "tone": "#78d8b0"
  }
];

export const statuses=[
  {
    "id": "verified",
    "title": "Live verified",
    "short": "Live verified",
    "color": "#72dab8"
  },
  {
    "id": "code",
    "title": "Code / CI",
    "short": "Code / CI",
    "color": "#83bdfd"
  },
  {
    "id": "lab",
    "title": "Synthetic lab",
    "short": "Offline lab",
    "color": "#e9bc75"
  },
  {
    "id": "research",
    "title": "Research",
    "short": "Research",
    "color": "#bbaff9"
  },
  {
    "id": "planned",
    "title": "Planned",
    "short": "Planned",
    "color": "#8991a6"
  }
];

export const nodes=[
  {
    "id": "founder",
    "stage": "control",
    "title": "Independent recovery",
    "provider": "Human custody",
    "owner": "policy",
    "status": "verified",
    "subtitle": "Required verification and recovery",
    "detail": "Routine decisions require no approval. Dedicated free accounts exclude personal resources and payment authority.",
    "tags": [
      "Recovery",
      "Consent"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "git-private",
    "stage": "control",
    "title": "Private recovery",
    "provider": "misslea931/misslea-operator",
    "owner": "external",
    "status": "verified",
    "subtitle": "Release and diagnostic workflow",
    "detail": "The private repository holds recovery and credential code. The organization installation includes the public source and site repositories. Private recovery remains outside it.",
    "tags": [
      "GitHub Actions",
      "Recovery"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "infisical-root",
    "stage": "control",
    "title": "Root Vault",
    "provider": "Infisical Cloud EU",
    "owner": "external",
    "status": "verified",
    "subtitle": "Recovery authority and root credentials",
    "detail": "The root project and machine identity exist. Synthetic canary retrieval via GitHub OIDC was verified. Root authority is separated from routine operational privileges.",
    "tags": [
      "Org Admin",
      "Emergency",
      "Infisical"
    ],
    "source": "https://github.com/blondahouse/misslea-operator/blob/main/docs/INFISICAL.md"
  },
  {
    "id": "infisical-ops",
    "stage": "control",
    "title": "Operational Vault",
    "provider": "Infisical Cloud EU",
    "owner": "external",
    "status": "verified",
    "subtitle": "Scoped, revocable daily permissions",
    "detail": "A second Infisical project and machine identity were verified; Operations received HTTP 403 when attempting to read the Root project canary.",
    "tags": [
      "Member",
      "Limited tokens",
      "Denied 403"
    ],
    "source": "https://github.com/blondahouse/misslea-operator/blob/main/docs/INFISICAL.md"
  },
  {
    "id": "oidc",
    "stage": "control",
    "title": "Machine identity / OIDC",
    "provider": "GitHub ↔ Infisical",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Short-lived workload authentication",
    "detail": "The official Infisical GitHub Action exchanged GitHub OIDC identity for short-lived credentials in verified tests. Temporary root-access diagnostics were subsequently removed.",
    "tags": [
      "JWT",
      "Audience",
      "Subject",
      "TTL 300s"
    ],
    "source": "https://github.com/blondahouse/misslea-operator/actions/runs/43935642999"
  },
  {
    "id": "admin-api",
    "stage": "control",
    "title": "Cloudflare services",
    "provider": "Cloudflare API",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Workers, Queues, D1, KV and Workers AI",
    "detail": "Miss Lea can deploy Workers and manage queues, databases and KV namespaces. Separate credentials protect deployment and data access. Tests covered message delivery, SQL, KV readback and model inference. The historic lab database stays separate.",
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
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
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
    "tags": ["Browser Run","Live View","Session"],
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
    "title": "Secret Broker",
    "provider": "Private Worker",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Isolated credential use",
    "detail": "Miss Lea can deploy broker logic and recover encrypted records. The vault keeps credentials and signing keys isolated. The live test restored a temporary key.",
    "tags": [
      "GitHub App",
      "OAuth",
      "B2"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "worker",
    "stage": "runtime",
    "title": "Continuity host",
    "provider": "Cloudflare Workers Free",
    "owner": "external",
    "status": "verified",
    "subtitle": "Same first Demo instance",
    "detail": "The original Durable Object retains the clock, identity and dialogue. A private RPC channel provides model access and Telegram sends.",
    "tags": [
      "RPC",
      "Cloudflare"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "agent-sdk",
    "stage": "runtime",
    "title": "Replaceable agent",
    "provider": "Replaceable JavaScript Worker",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "No assigned goal",
    "detail": "Order actions, request another decision, edit the entire module or do nothing. The public source records the starting point.",
    "tags": [
      "JavaScript",
      "D1"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/free-runtime.md"
  },
  {
    "id": "alarms",
    "stage": "runtime",
    "title": "Wake scheduler",
    "provider": "Native alarms",
    "owner": "external",
    "status": "verified",
    "subtitle": "Optional timing and pause",
    "detail": "Miss Lea chooses a delay or waits for selected events. Incoming messages are deferred by default. Her own onEvent handler decides whether to wake early.",
    "tags": [
      "Alarm",
      "Inactivity"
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
    "detail": "The host keeps counters, pending input, dialogue and wake receipts. The latest eight receipts form the status view.",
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
    "detail": "Agent code can add tools, create named Workers, choose provider APIs and edit broker profiles. Provider consent can still be required.",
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
    "subtitle": "No paid fallback",
    "detail": "Daily counters record usage. Platform execution limits and provider capacity govern available work.",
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
    "detail": "Editable route order and model IDs, OpenAI-compatible profiles and custom JavaScript clients. A quota response skips that route for the rest of the seed wake.",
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
    "title": "Authoritative D1 Memory",
    "provider": "Cloudflare D1 + SQLite FTS5",
    "owner": "external",
    "status": "verified",
    "subtitle": "Persistent indexed synthetic memories",
    "detail": "One existing dedicated D1 database stores subjective synthetic records for the integrated Cloudflare Core. The latest safe status confirmed two writes and subsequent D1-backed context. No independent replica, complete cost audit or historical rollback tool is deployed.",
    "tags": [
      "D1",
      "FTS5",
      "Persistence"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/cloudflare_agent/CORE_MEMORY_INTEGRATION.md"
  },
  {
    "id": "edge",
    "stage": "compute",
    "title": "Edge Functions",
    "provider": "Cloudflare Workers / Supabase",
    "owner": "external",
    "status": "code",
    "subtitle": "Light HTTP requests and dispatch",
    "detail": "Cloudflare Worker source exists and bounded deployment was verified in a separate agent lab. A Supabase hybrid adapter remains experimental and is not required for the Cloudflare-only initial path.",
    "tags": [
      "HTTP",
      "Edge",
      "Serverless"
    ],
    "source": "https://github.com/misslea931/missLea/tree/main/labs/agent_sleep"
  },
  {
    "id": "services",
    "stage": "compute",
    "title": "Scale-to-zero services",
    "provider": "Google Cloud Run / Azure Container Apps",
    "owner": "external",
    "status": "research",
    "subtitle": "Container HTTP execution candidates",
    "detail": "Google Cloud Run and Azure Container Apps remain potential alternatives for heavier tasks. They are neither required nor deployed for the first Cloudflare-only agent.",
    "tags": [
      "HTTP",
      "Container",
      "Scale-to-zero"
    ],
    "source": "https://github.com/misslea931/missLea/tree/main/labs/compute"
  },
  {
    "id": "jobs",
    "stage": "compute",
    "title": "Jobs",
    "provider": "Google Cloud Run Jobs",
    "owner": "external",
    "status": "research",
    "subtitle": "Deferred non-HTTP workloads",
    "detail": "A synthetic Cloud Run Job probe was written. Live execution costs have not been proven, and a job service is not needed to establish native Cloudflare memory.",
    "tags": [
      "Batch",
      "Container",
      "Logging"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/compute/README.md"
  },
  {
    "id": "sandbox",
    "stage": "compute",
    "title": "Ephemeral sandboxes",
    "provider": "E2B / Modal",
    "owner": "external",
    "status": "research",
    "subtitle": "Future isolated code execution",
    "detail": "An E2B trial adapter exists, but no verified production sandbox is enabled for Miss Lea. Future use may help development or heavy computation.",
    "tags": [
      "Ephemeral",
      "Code exec",
      "Cleanup"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/compute/README.md"
  },
  {
    "id": "vm",
    "stage": "compute",
    "title": "Optional virtual machines",
    "provider": "Oracle Always Free / Google Compute Engine",
    "owner": "external",
    "status": "research",
    "subtitle": "Full Linux as a future fallback",
    "detail": "Long-running hosts and local models may be considered later. Their free availability and operating cost need separate validation.",
    "tags": [
      "Linux",
      "ARM",
      "Fallback"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/compute/README.md"
  },
  {
    "id": "hybrid",
    "stage": "compute",
    "title": "Hybrid Sleep Lab",
    "provider": "Cloudflare → Supabase / Deno",
    "owner": "hybrid",
    "status": "code",
    "subtitle": "Optional external wake executor",
    "detail": "A Cloudflare alarm to external HTTP function was tested offline. It remains an alternative, not a dependency of the Cloudflare-only launch.",
    "tags": [
      "Alarm",
      "External compute",
      "Fallback"
    ],
    "source": "https://github.com/misslea931/missLea/tree/main/labs/agent_sleep"
  },
  {
    "id": "snapshot",
    "stage": "storage",
    "title": "Consistent snapshot experiment",
    "provider": "Own • SQLite backup API",
    "owner": "internal",
    "status": "lab",
    "subtitle": "Synthetic archive integrity and quarantine",
    "detail": "Storage Lab verified coherent SQLite snapshots, corruption detection and inactive recovery on synthetic fixtures. This is historical engineering evidence, not a required personality-backup policy.",
    "tags": [
      "SQLite backup",
      "SHA-256",
      "Quarantine"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/storage/README.md"
  },
  {
    "id": "restic",
    "stage": "storage",
    "title": "Encrypted backup experiment",
    "provider": "restic + real CLI tests",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Independent historical backup-engine research",
    "detail": "The actual restic binary was exercised in isolated GitHub Actions with synthetic archives and integrity verification. This is not a deployed autobackup of Miss Lea's personal recollections.",
    "tags": [
      "restic",
      "Archive",
      "Integrity"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/storage/sto006-dual-provider-results-2026-11-16.md"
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
    "title": "Recovery and fencing lab",
    "provider": "Own • inactive restore",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Inactive isolated restore verified",
    "detail": "STO-006 restored test artifacts independently from both providers into inactive quarantine. This does not implement a convergent mirror of currently evolving Living Memory.",
    "tags": [
      "Integrity",
      "Quarantine",
      "No authority"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/storage/sto006-dual-provider-results-2026-11-16.md"
  },
  {
    "id": "keyrecovery",
    "stage": "storage",
    "title": "Independent recovery authority",
    "provider": "Root Vault + external escrow",
    "owner": "hybrid",
    "status": "planned",
    "subtitle": "Protected keys outside the systems they unlock",
    "detail": "Recovery requires keys and authority records independent of the data provider. Verified live key escrow, provider outage recovery and current-state identity fencing remain future work.",
    "tags": [
      "Escrow",
      "Unseal",
      "Failover"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/architecture-principles.md"
  },
  {
    "id": "kv",
    "stage": "storage",
    "title": "KV and objects",
    "provider": "Cloudflare Workers KV / R2",
    "owner": "external",
    "status": "research",
    "subtitle": "Optional cache and document storage",
    "detail": "Cloudflare KV or R2 may support caches, public reference content or a separate Document Vault. D1 is the current proposed native personal-memory baseline; KV's eventual consistency is unsuitable for an authoritative mutation log.",
    "tags": [
      "KV",
      "Eventual consistency",
      "R2"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/cloudflare_agent/README.md"
  },
  {
    "id": "portability",
    "stage": "storage",
    "title": "Portability and handoff",
    "provider": "Own • architecture principles",
    "owner": "internal",
    "status": "planned",
    "subtitle": "Data is not authority",
    "detail": "The portable artifact is the current surviving Living Memory, separate external obligations and current operational authority. A former or archived copy does not authorize a second active instance or restore forgotten history.",
    "tags": [
      "G5",
      "Identity",
      "Restore"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  }
];

export const edges=[
  {
    "from": "founder",
    "to": "git-private",
    "label": "delegates"
  },
  {
    "from": "git-private",
    "to": "oidc",
    "label": "historical JWT trial"
  },
  {
    "from": "oidc",
    "to": "infisical-root",
    "label": "auth"
  },
  {
    "from": "oidc",
    "to": "infisical-ops",
    "label": "auth"
  },
  {
    "from": "git-private",
    "to": "admin-api",
    "label": "executes"
  },
  {
    "from": "infisical-root",
    "to": "admin-api",
    "label": "root recovery rights"
  },
  {
    "from": "infisical-ops",
    "to": "admin-api",
    "label": "historical grant trial"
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
    "from": "state",
    "to": "snapshot",
    "label": "historical trial only"
  },
  {
    "from": "snapshot",
    "to": "restic",
    "label": "archive"
  },
  {
    "from": "restic",
    "to": "b2",
    "label": "upload"
  },
  {
    "from": "restic",
    "to": "drive",
    "label": "upload"
  },
  {
    "from": "b2",
    "to": "restore",
    "label": "isolated restore"
  },
  {
    "from": "drive",
    "to": "restore",
    "label": "isolated restore"
  },
  {
    "from": "keyrecovery",
    "to": "restore",
    "label": "decrypt"
  },
  {
    "from": "restore",
    "to": "portability",
    "label": "inactive handoff"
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
    "to": "services",
    "label": "fallback • research"
  },
  {
    "from": "agent-sdk",
    "to": "jobs",
    "label": "offload • research"
  },
  {
    "from": "agent-sdk",
    "to": "sandbox",
    "label": "offload • research"
  },
  {
    "from": "agent-sdk",
    "to": "vm",
    "label": "fallback • research"
  },
  {
    "from": "alarms",
    "to": "hybrid",
    "label": "alternative"
  },
  {
    "from": "hybrid",
    "to": "services",
    "label": "remote executor"
  },
  {
    "from": "kv",
    "to": "state",
    "label": "secondary cache"
  },
  {
    "from": "portability",
    "to": "registry",
    "label": "grants after restore"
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
  }
];
