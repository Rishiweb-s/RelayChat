export interface SchemaField {
  name: string;
  type: string;
  constraints: string;
  notes: string;
}

export interface CollectionSpec {
  name: string;
  docRef: string;
  purpose: string;
  fields: SchemaField[];
  indexes: { spec: string; kind: string; reason: string }[];
}

export interface ApiEndpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  auth: string;
  limit: string;
  description: string;
}

export interface SocketEventSpec {
  direction: 'client→server' | 'server→client';
  event: string;
  payload: string;
  detail: string;
  rateLimit?: string;
}

export interface RoadmapPhase {
  phase: number;
  title: string;
  status: 'completed' | 'next' | 'planned';
  summary: string;
  exitGate: string;
}

export const SYSTEM_LAYERS = [
  {
    layer: 'Frontend SPA',
    stack: 'React 19 · TypeScript · Tailwind CSS · React Router · TanStack Query · React Hook Form · Zod · Socket.io Client',
    role: 'Client routing, accessible UI rendering, form validation, optimistic updates with rollback, and reconnect sync.',
  },
  {
    layer: 'Transport & Edge',
    stack: 'Node.js HTTP Server (:3000) · Express.js · Socket.io',
    role: 'Unified port handling REST (/api/*), WebSocket upgrades, health checks, and Vite dev middleware.',
  },
  {
    layer: 'Security Middleware',
    stack: 'Helmet · Explicit CORS · Rate Limiters · Zod · Firebase Auth ID Token Verification',
    role: 'Verifies caller identity cryptographically on every protected route and socket handshake, preventing unauthorized access.',
  },
  {
    layer: 'Service & Data Layer',
    stack: 'Controllers → Services → Drizzle ORM Queries (pg.Pool)',
    role: 'Enforces conversation membership, atomic transactions, idempotency, presence transitions, and parameterized SQL.',
  },
  {
    layer: 'Persistence',
    stack: 'PostgreSQL (Cloud SQL) · Drizzle Kit Migrations',
    role: 'Normalized relational storage across 6 core tables with composite foreign keys, CHECK constraints, and cursor indexes.',
  },
];

export const DELIVERY_STATES = [
  {
    state: 'sending',
    badge: 'Client optimistic',
    detail: 'Rendered immediately with a client-generated UUID (clientMessageId). Not yet confirmed by the server.',
  },
  {
    state: 'sent',
    badge: 'Server persisted',
    detail: 'Returned via server ACK only after PostgreSQL commits the message transaction and updates last_message_at.',
  },
  {
    state: 'delivered',
    badge: 'Recipient socket ACK',
    detail: 'Recorded in message_read_receipts.delivered_at once an active recipient socket confirms message:received.',
  },
  {
    state: 'read',
    badge: 'Recipient viewed',
    detail: 'Recorded in message_read_receipts.read_at when the recipient opens the thread and emits message:read.',
  },
];

export const COLLECTIONS: CollectionSpec[] = [
  {
    name: 'users',
    docRef: '/docs/database.md#21-users',
    purpose: 'Firebase-linked user identity, public profile, notification preferences, and last_seen.',
    fields: [
      { name: 'id', type: 'uuid', constraints: 'PK, defaultRandom()', notes: 'Relational surrogate key' },
      { name: 'uid', type: 'text', constraints: 'NOT NULL UNIQUE', notes: 'Firebase Authentication UID' },
      { name: 'username / username_lower', type: 'text', constraints: 'UNIQUE, CHECK 3–30', notes: 'Case-insensitive handle uniqueness' },
      { name: 'email', type: 'text', constraints: 'NOT NULL UNIQUE', notes: 'Normalized lowercase email' },
      { name: 'display_name / bio / avatar_url', type: 'text', constraints: 'CHECK bio ≤ 160', notes: 'Public profile attributes' },
      { name: 'browser_notifications / show_message_preview / sound_enabled', type: 'boolean', constraints: 'NOT NULL defaults', notes: 'Privacy-aware notification settings' },
      { name: 'last_seen / deleted_at', type: 'timestamptz', constraints: 'audit/tombstone', notes: 'Presence & soft-delete support' },
    ],
    indexes: [
      { spec: 'UNIQUE(uid, email, username_lower)', kind: 'Unique', reason: 'Prevents duplicate accounts and accelerates auth lookup' },
      { spec: '(last_seen)', kind: 'B-tree', reason: 'Fast ordering/filtering of recently active users' },
    ],
  },
  {
    name: 'conversations',
    docRef: '/docs/database.md#22-conversations',
    purpose: 'Private 1-to-1 threads deduplicated atomically via sorted participant_key.',
    fields: [
      { name: 'id', type: 'uuid', constraints: 'PK, defaultRandom()', notes: 'Thread ID & Socket room key' },
      { name: 'participant_key', type: 'text', constraints: 'NOT NULL UNIQUE', notes: '"<smallerId>:<largerId>" prevents duplicates' },
      { name: 'last_message_id / last_message_preview', type: 'uuid / text', constraints: 'nullable', notes: 'O(1) sidebar preview' },
      { name: 'last_message_sender_id', type: 'uuid', constraints: 'FK → users(id) SET NULL', notes: 'Preview author' },
      { name: 'last_message_at', type: 'timestamptz', constraints: 'NOT NULL DEFAULT now()', notes: 'Inbox sort key' },
    ],
    indexes: [
      { spec: 'UNIQUE(participant_key)', kind: 'Unique', reason: 'Atomic uniqueness under concurrent creates' },
      { spec: '(last_message_at DESC)', kind: 'B-tree', reason: 'Newest-first inbox ordering' },
    ],
  },
  {
    name: 'conversation_participants',
    docRef: '/docs/database.md#23-conversation_participants',
    purpose: 'Normalized membership join table enforcing thread access, archive state, and read cursors.',
    fields: [
      { name: 'conversation_id', type: 'uuid', constraints: 'PK(1), FK CASCADE', notes: 'Parent conversation' },
      { name: 'user_id', type: 'uuid', constraints: 'PK(2), FK CASCADE', notes: 'Participant user' },
      { name: 'role', type: 'participant_role', constraints: 'ENUM(member, admin)', notes: 'Extensible membership role' },
      { name: 'is_archived', type: 'boolean', constraints: 'DEFAULT false', notes: 'Per-user archive state' },
      { name: 'last_read_at / joined_at', type: 'timestamptz', constraints: 'nullable / now()', notes: 'Read cursor & join timestamp' },
    ],
    indexes: [
      { spec: 'PK(conversation_id, user_id)', kind: 'Composite PK', reason: 'Prevents duplicate memberships & anchors child FKs' },
      { spec: '(user_id, is_archived, conversation_id)', kind: 'Compound', reason: 'Fast inbox lookup per user' },
    ],
  },
  {
    name: 'messages',
    docRef: '/docs/database.md#24-messages',
    purpose: 'Persistent messages with DB-enforced membership FK, idempotency, and cursor pagination.',
    fields: [
      { name: 'id', type: 'uuid', constraints: 'PK, defaultRandom()', notes: 'Canonical ID & cursor tie-breaker' },
      { name: 'conversation_id', type: 'uuid', constraints: 'FK CASCADE', notes: 'Parent thread' },
      { name: 'sender_id', type: 'uuid', constraints: 'FK RESTRICT', notes: 'Derived from verified server session' },
      { name: 'client_message_id', type: 'uuid', constraints: 'NOT NULL', notes: 'Client idempotency key' },
      { name: 'message_type / content', type: 'ENUM / text', constraints: 'CHECK len ≤ 4000', notes: 'Validated message body' },
      { name: 'attachment_url / mime / size', type: 'text / int', constraints: 'CHECK size ≥ 0', notes: 'External object storage references only' },
      { name: 'edited_at / deleted_at', type: 'timestamptz', constraints: 'nullable', notes: 'Edit marker & soft-delete tombstone' },
    ],
    indexes: [
      { spec: 'FK(conversation_id, sender_id)', kind: 'Composite FK', reason: 'Guarantees at DB level only participants can send' },
      { spec: 'UNIQUE(conversation_id, client_message_id)', kind: 'Unique', reason: 'Database-level duplicate message prevention' },
      { spec: '(conversation_id, created_at DESC, id DESC)', kind: 'Compound', reason: 'Index-aligned O(limit) keyset cursor pagination' },
    ],
  },
  {
    name: 'message_read_receipts',
    docRef: '/docs/database.md#25-message_read_receipts',
    purpose: 'Per-user delivery and read-receipt state anchored to conversation membership.',
    fields: [
      { name: 'message_id', type: 'uuid', constraints: 'PK(1), FK CASCADE', notes: 'Target message' },
      { name: 'conversation_id', type: 'uuid', constraints: 'FK CASCADE', notes: 'Enables composite membership FK' },
      { name: 'user_id', type: 'uuid', constraints: 'PK(2), FK CASCADE', notes: 'Recipient user' },
      { name: 'delivered_at / read_at', type: 'timestamptz', constraints: 'nullable', notes: 'Delivery & read confirmation times' },
    ],
    indexes: [
      { spec: 'PK(message_id, user_id)', kind: 'Composite PK', reason: 'One receipt record per user per message' },
      { spec: 'FK(conversation_id, user_id)', kind: 'Composite FK', reason: 'Only participants may record receipts' },
      { spec: '(conversation_id, user_id, read_at)', kind: 'Compound', reason: 'Fast unread counts & bulk mark-read' },
    ],
  },
  {
    name: 'user_sessions',
    docRef: '/docs/database.md#26-user_sessions',
    purpose: 'Revocable device session metadata and hashed session tokens.',
    fields: [
      { name: 'id', type: 'uuid', constraints: 'PK, defaultRandom()', notes: 'Session identifier' },
      { name: 'user_id', type: 'uuid', constraints: 'FK → users(id) CASCADE', notes: 'Session owner' },
      { name: 'session_token_hash', type: 'text', constraints: 'NOT NULL UNIQUE', notes: 'SHA-256 hash; raw token never stored' },
      { name: 'device_label / socket_id', type: 'text', constraints: 'metadata', notes: 'Device hint & active Socket.io association' },
      { name: 'revoked_at / expires_at', type: 'timestamptz', constraints: 'nullable / required', notes: 'Revocation & expiry control' },
    ],
    indexes: [
      { spec: 'UNIQUE(session_token_hash)', kind: 'Unique', reason: 'O(1) session validation lookup' },
      { spec: '(user_id, revoked_at)', kind: 'Compound', reason: 'Fast revocation across devices' },
      { spec: '(expires_at)', kind: 'B-tree', reason: 'Efficient expired session cleanup' },
    ],
  },
];

export const API_GROUPS: { group: string; endpoints: ApiEndpoint[] }[] = [
  {
    group: 'Observability',
    endpoints: [
      { method: 'GET', path: '/health', auth: 'Public', limit: 'Open', description: 'Liveness probe confirming HTTP process responsiveness.' },
      { method: 'GET', path: '/ready', auth: 'Public', limit: 'Open', description: 'Readiness check verifying required runtime configuration.' },
    ],
  },
  {
    group: 'Authentication',
    endpoints: [
      { method: 'POST', path: '/api/auth/sync', auth: 'Bearer (Firebase)', limit: 'Standard', description: 'Atomically upsert verified Firebase Auth user into PostgreSQL users table.' },
      { method: 'GET', path: '/api/auth/me', auth: 'Bearer (Firebase)', limit: 'Standard', description: 'Return authenticated user profile and notification preferences.' },
      { method: 'POST', path: '/api/auth/logout', auth: 'Bearer', limit: '30 / 15m', description: 'Revoke active user_sessions record and disconnect matching socket.' },
    ],
  },
  {
    group: 'Users',
    endpoints: [
      { method: 'GET', path: '/api/users', auth: 'Bearer', limit: 'Standard', description: 'Search public user directory (?q=&limit=&cursor=); hides emails.' },
      { method: 'GET', path: '/api/users/:id', auth: 'Bearer', limit: 'Standard', description: 'Fetch public profile for one user.' },
      { method: 'PATCH', path: '/api/users/profile', auth: 'Bearer', limit: 'Standard', description: 'Update displayName, bio, avatarUrl, and notification prefs.' },
      { method: 'DELETE', path: '/api/users/account', auth: 'Bearer', limit: 'Strict', description: 'Revoke sessions, disconnect sockets, and soft-anonymize account.' },
    ],
  },
  {
    group: 'Conversations',
    endpoints: [
      { method: 'GET', path: '/api/conversations', auth: 'Bearer', limit: 'Standard', description: 'Cursor-paginated inbox sorted by last_message_at DESC with unread counts.' },
      { method: 'POST', path: '/api/conversations', auth: 'Bearer', limit: 'Standard', description: 'Transactionally create or fetch deduplicated 1-to-1 thread via participant_key.' },
      { method: 'GET', path: '/api/conversations/:id', auth: 'Member', limit: 'Standard', description: 'Fetch conversation metadata; 403 for non-participants.' },
      { method: 'PATCH', path: '/api/conversations/:id/archive', auth: 'Member', limit: 'Standard', description: 'Toggle conversation_participants.is_archived for caller.' },
    ],
  },
  {
    group: 'Messages',
    endpoints: [
      { method: 'GET', path: '/api/messages/:conversationId', auth: 'Member', limit: 'Standard', description: 'Keyset cursor-paginated history matching (conversation_id, created_at DESC, id DESC).' },
      { method: 'POST', path: '/api/messages', auth: 'Member', limit: 'Standard', description: 'Transactional idempotent insert; returns 201 only after PostgreSQL commit.' },
      { method: 'PATCH', path: '/api/messages/:id/read', auth: 'Member', limit: 'Standard', description: 'Upsert message_read_receipts.read_at and emit message:read to sender.' },
      { method: 'PATCH', path: '/api/messages/:id', auth: 'Sender', limit: 'Standard', description: 'Edit own message content (Phase C).' },
      { method: 'DELETE', path: '/api/messages/:id', auth: 'Sender', limit: 'Standard', description: 'Soft-delete own message with tombstone (Phase C).' },
    ],
  },
];

export const SOCKET_EVENTS: SocketEventSpec[] = [
  { direction: 'client→server', event: 'conversation:join', payload: '{ conversationId }', rateLimit: '20 / 10s', detail: 'Verifies conversation_participants row before joining conv:<id>.' },
  { direction: 'client→server', event: 'conversation:leave', payload: '{ conversationId }', rateLimit: '20 / 10s', detail: 'Leaves room and clears active typing flag.' },
  { direction: 'client→server', event: 'message:send', payload: '{ conversationId, clientMessageId, content }', rateLimit: '15 / 5s', detail: 'Transactional idempotent commit in PostgreSQL before ACK & broadcast.' },
  { direction: 'client→server', event: 'message:delivered', payload: '{ conversationId, messageIds[] }', rateLimit: '30 / 5s', detail: 'Upserts message_read_receipts.delivered_at.' },
  { direction: 'client→server', event: 'message:read', payload: '{ conversationId, lastReadMessageId }', rateLimit: '20 / 5s', detail: 'Upserts read_at timestamps and notifies sender.' },
  { direction: 'client→server', event: 'typing:start / stop', payload: '{ conversationId }', rateLimit: '10 / 5s', detail: 'Ephemeral indicator broadcast to other member.' },
  { direction: 'client→server', event: 'presence:subscribe', payload: '{ userIds[] (max 50) }', rateLimit: '10 / 10s', detail: 'Scoped strictly to users sharing a conversation.' },
  { direction: 'server→client', event: 'message:received', payload: '{ message: MessageDTO }', detail: 'Canonical persisted message; client deduplicates by clientMessageId & id.' },
  { direction: 'server→client', event: 'message:updated', payload: '{ message: MessageDTO }', detail: 'Live edited message content & editedAt timestamp.' },
  { direction: 'server→client', event: 'message:deleted', payload: '{ conversationId, messageId, deletedAt }', detail: 'Soft-delete tombstone clearing body & attachment refs.' },
  { direction: 'server→client', event: 'message:delivered', payload: '{ conversationId, messageIds, userId, at }', detail: 'Updates sender ticks to delivered state.' },
  { direction: 'server→client', event: 'message:read', payload: '{ conversationId, lastReadMessageId, userId, at }', detail: 'Updates sender ticks to read state.' },
  { direction: 'server→client', event: 'typing:update', payload: '{ conversationId, userId, isTyping }', detail: 'Auto-expires on client after 4s timeout.' },
  { direction: 'server→client', event: 'user:online / offline', payload: '{ userId, lastSeen? }', detail: 'Emitted only on 0→1 connect or 1→0 disconnect after 5s grace window.' },
  { direction: 'server→client', event: 'notification:new', payload: '{ conversationId, messageId, senderName, preview? }', detail: 'Deduplicated; omits preview when privacy setting disables previews.' },
];

export const SECURITY_CONTROLS = [
  { area: 'Verified Identity', control: 'Firebase Auth ID tokens fetched on demand (never stored in localStorage) and verified cryptographically server-side via firebase-admin.' },
  { area: 'Database-Enforced Membership', control: 'Composite foreign keys on messages and message_read_receipts block non-participants directly inside PostgreSQL.' },
  { area: 'SQL Injection Prevention', control: '100% parameterized Drizzle ORM queries with strict Zod input validation before hitting the database.' },
  { area: 'Concurrency & Idempotency', control: 'UNIQUE(participant_key) prevents duplicate 1-to-1 threads; UNIQUE(conversation_id, client_message_id) prevents duplicate messages.' },
  { area: 'CORS & Security Headers', control: 'Helmet hardening and explicit origin allowlist (never wildcard on credentialed endpoints).' },
  { area: 'XSS & Safe Rendering', control: 'React escaped text bindings only (no dangerouslySetInnerHTML) and URL protocol allowlist.' },
  { area: 'Privacy-Safe Logging', control: 'Structured logs redact passwords, tokens, cookies, SQL_* credentials, and private message bodies.' },
  { area: 'Session Revocation', control: 'user_sessions stores SHA-256 token hashes with explicit revoked_at and socket disconnect on logout.' },
];

export const KNOWN_LIMITATIONS = [
  'Cloud SQL in AI Studio standardizes on Drizzle ORM for PostgreSQL schema management and migrations rather than Prisma.',
  'Single-node PresenceRegistry and rate limiters target one server process; multi-replica scaling requires @socket.io/redis-adapter and Redis TTL presence keys.',
  'Transport encryption (HTTPS/WSS) and managed encryption at rest are used; end-to-end encryption (E2EE) is outside core scope.',
  'File uploads (Phase 6) require external object storage and an async malware scanner in production; no binary blobs are stored in PostgreSQL.',
];

export const ROADMAP_PHASES: RoadmapPhase[] = [
  { phase: 1, title: 'Architecture', status: 'completed', summary: 'System architecture, PostgreSQL relational schema, REST API contract, Socket.io events & security model.', exitGate: 'Approved' },
  { phase: 2, title: 'Project Foundation', status: 'completed', summary: 'Cloud SQL PostgreSQL provisioned, 6 normalized tables migrated, Firebase Auth wired, Express + Socket.io server ready.', exitGate: 'Approved' },
  { phase: 3, title: 'Frontend UI', status: 'completed', summary: 'Landing, Sign-In, Register, Dashboard, Chat view, Profile, Settings, Error & 404 pages (desktop + mobile).', exitGate: 'Approved' },
  { phase: 4, title: 'Backend API', status: 'completed', summary: 'User sync, directory, conversations, messages, read receipts, transactions, Zod validation & OpenAPI spec.', exitGate: 'Approved' },
  { phase: 5, title: 'Real-Time Engine', status: 'completed', summary: 'Authenticated Socket.io, rooms, delivery lifecycle, multi-tab presence, notifications & reconnect sync.', exitGate: 'Approved' },
  { phase: 6, title: 'Advanced Features', status: 'completed', summary: 'In-thread search, edit/delete with live broadcasts, sound alerts, receipt tooltips & validated attachment metadata.', exitGate: 'Approved' },
  { phase: 7, title: 'Security & Testing', status: 'completed', summary: 'Vitest unit, Supertest API & Socket security tests, Playwright E2E, k6 script & security audit.', exitGate: 'Approved' },
  { phase: 8, title: 'Deployment', status: 'completed', summary: 'Production CSP/HSTS/CORS hardening, build verification, health checks & Cloud Run runbook.', exitGate: 'Approved' },
  { phase: 9, title: 'Portfolio Prep', status: 'completed', summary: 'Complete README, ER & architecture diagrams, recruiter demo walkthrough & checklist.', exitGate: 'Portfolio-ready handoff' },
];
