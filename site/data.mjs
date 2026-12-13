export const metadata={
  "version": "2.0",
  "asOf": "2026-12-13",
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
    "title": "Delegated control",
    "provider": "Independent custody",
    "owner": "policy",
    "status": "verified",
    "subtitle": "Human recovery and required approvals",
    "detail": "Routine tools use dedicated free resources. The founder handles required human verification. No personal infrastructure or payment authority is delegated.",
    "tags": [
      "Authority",
      "Recovery"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "git-private",
    "stage": "control",
    "title": "Operator repository",
    "provider": "misslea931/misslea-operator",
    "owner": "external",
    "status": "verified",
    "subtitle": "Private release authority",
    "detail": "The app can write only to the public repository. Private release code, policy and recovery controls stay outside the editable program.",
    "tags": [
      "GitHub Actions",
      "OIDC",
      "CI"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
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
    "title": "Account provisioning",
    "provider": "Private compiler",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Test and deploy a bounded program",
    "detail": "The compiler publishes only the isolated wake module. Live acceptance verified module bytes and rollback through the dedicated Cloudflare API.",
    "tags": [
      "Workers Admin",
      "Account Tokens",
      "Provision"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "email",
    "stage": "control",
    "title": "Dedicated email and accounts",
    "provider": "Gmail • dedicated account",
    "owner": "external",
    "status": "planned",
    "subtitle": "Separate agent identity and recovery",
    "detail": "Miss Lea has a dedicated email account. Trusted operator access through this account's OAuth and recovery workflow is a separate capability; do not use the founder's personal mailbox.",
    "tags": [
      "Google OAuth",
      "Gmail API",
      "Registration"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/digital-independence.md"
  },
  {
    "id": "registry",
    "stage": "control",
    "title": "Authority registry",
    "provider": "Private catalog",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Scoped adapter admission",
    "detail": "The current cloud catalog advertises authorized service handles. New providers require an independent ownership and free-tier check.",
    "tags": [
      "SQLite",
      "Grants",
      "Audit"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "broker",
    "stage": "control",
    "title": "Credential Broker",
    "provider": "Trusted Operator V2",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Encrypted short-lived sessions",
    "detail": "The private Worker issues, stores, verifies, rotates and revokes scoped GitHub sessions. Only fixed receipts enter wake context.",
    "tags": [
      "Privileged ops",
      "Auditing",
      "Provider APIs"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "worker",
    "stage": "runtime",
    "title": "Cloudflare Worker",
    "provider": "Cloudflare Workers Free",
    "owner": "external",
    "status": "verified",
    "subtitle": "Active first Demo",
    "detail": "The original first Demo and its native alarm remain in place. A service binding connects it to the private Operator.",
    "tags": [
      "HTTP",
      "Free",
      "10ms CPU"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "agent-sdk",
    "stage": "runtime",
    "title": "Agent Engine",
    "provider": "FirstDemo Durable Object",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Optional actions and no assigned goal",
    "detail": "One decision per wake. A private executable module selects route order and recall budget within fixed limits.",
    "tags": [
      "Agent",
      "Session",
      "Tools"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "alarms",
    "stage": "runtime",
    "title": "Sleep / wake scheduler",
    "provider": "Cloudflare native alarms",
    "owner": "external",
    "status": "verified",
    "subtitle": "Autonomous sleep and wake",
    "detail": "The agent may set a delay, pause or do nothing. Operator acceptance preserved the existing physical alarm.",
    "tags": [
      "Schedule",
      "Wake",
      "Sleep"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "state",
    "stage": "runtime",
    "title": "Operational state",
    "provider": "SQLite Durable Object",
    "owner": "external",
    "status": "verified",
    "subtitle": "Persisted wake history",
    "detail": "The original instance owns the clock, event queue, counters and lease. The broker stores encrypted sessions separately.",
    "tags": [
      "SQLite",
      "Events",
      "Single writer"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "tools",
    "stage": "runtime",
    "title": "Bounded tools",
    "provider": "Fixed capabilities",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Memory, messages and optional administration",
    "detail": "The agent can use scoped sessions and publish tested programs. No arbitrary URLs, shell commands or authority changes.",
    "tags": [
      "SQUARES",
      "Allowlist",
      "38"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "telegram",
    "stage": "runtime",
    "title": "Communication",
    "provider": "Telegram Bot API",
    "owner": "external",
    "status": "verified",
    "subtitle": "Private owner transport",
    "detail": "Dedicated webhook and owner-only replies. Live ingress and reply verified during commissioning.",
    "tags": [
      "Messages",
      "Webhook",
      "Initiative"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "quota",
    "stage": "runtime",
    "title": "Budget and free-tier limits",
    "provider": "Free plans and runtime ceilings",
    "owner": "internal",
    "status": "verified",
    "subtitle": "No paid fallback",
    "detail": "Daily wake and provider reservations, separate service checks and provider quota handling bound use.",
    "tags": [
      "Zero spend",
      "Stop",
      "Metering"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "observability",
    "stage": "runtime",
    "title": "Health and monitoring",
    "provider": "Cloudflare metrics + own receipts",
    "owner": "hybrid",
    "status": "planned",
    "subtitle": "Receipts, errors, limits and watchdog",
    "detail": "Operational monitoring, wake timing, error records, budget reporting and independent recovery signals remain to be developed. A lab health endpoint is not production observability.",
    "tags": [
      "Receipt",
      "Errors",
      "Health"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/cloudflare_agent/README.md"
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
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "llm-router",
    "stage": "compute",
    "title": "Multi-model router",
    "provider": "Direct provider adapters",
    "owner": "hybrid",
    "status": "verified",
    "subtitle": "Bounded failover",
    "detail": "Fixed free models, fallback on invalid decisions or transport trouble and quota deferral.",
    "tags": [
      "Bifrost",
      "Fallback",
      "Free models"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/operator-v2.md"
  },
  {
    "id": "memory",
    "stage": "compute",
    "title": "Unified Living Memory — Phase 1",
    "provider": "Own Memory Manager + Cloudflare D1",
    "owner": "internal",
    "status": "verified",
    "subtitle": "D1/FTS5 integration verified; mature memory features pending",
    "detail": "The adopted unified memory concept is broader than the current Phase 1 implementation. The Cloudflare integrated lab used one authoritative D1 store through our own Manager: 2 writes, 4 reads and 3 model contexts across four native wakes. Decay, associations, eviction, personal memory and independent replication are not deployed.",
    "tags": [
      "SQLite",
      "Retrieval",
      "Consolidation"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/docs/memory-concept.md"
  },
  {
    "id": "memory-manager",
    "stage": "compute",
    "title": "Memory Manager",
    "provider": "Own • in-process module",
    "owner": "internal",
    "status": "verified",
    "subtitle": "Stable subjective memory API",
    "detail": "The deployed Worker calls the project's own replaceable Memory Manager: remember, read, recall, revise and reinterpret over a restricted D1 port. It is a module, not a separate service; full decay and eviction are future work.",
    "tags": [
      "Remember",
      "Recall",
      "Revise",
      "Reinterpret"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/living_memory/README.md"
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
    "title": "Replica A — B2 (synthetic trial)",
    "provider": "Backblaze B2",
    "owner": "external",
    "status": "verified",
    "subtitle": "Real external object-store test",
    "detail": "STO-006 uploaded synthetic encrypted archive bytes to real Backblaze B2. An isolated runner verified the hash and restored source fixtures without Drive access.",
    "tags": [
      "S3 API",
      "Remote replica",
      "STO-006"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/storage/sto006-dual-provider-results-2026-11-16.md"
  },
  {
    "id": "drive",
    "stage": "storage",
    "title": "Replica B — Drive (synthetic trial)",
    "provider": "Google Drive • Miss Lea",
    "owner": "external",
    "status": "verified",
    "subtitle": "Independent test-only recovery",
    "detail": "STO-006 uploaded matching synthetic archive bytes into the dedicated Google Drive. A separate runner recovered exact data without B2 access.",
    "tags": [
      "drive.file",
      "OAuth",
      "STO-006"
    ],
    "source": "https://github.com/misslea931/missLea/blob/main/labs/storage/sto006-dual-provider-results-2026-11-16.md"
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
    "label": "short-lived JWT"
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
    "label": "operational tokens"
  },
  {
    "from": "admin-api",
    "to": "worker",
    "label": "provisions"
  },
  {
    "from": "email",
    "to": "registry",
    "label": "identity"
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
    "label": "planned webhook"
  },
  {
    "from": "agent-sdk",
    "to": "quota",
    "label": "budget controls"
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
  }
];
