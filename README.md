# RelayChat

A full-stack, real-time one-to-one messaging platform engineered with **React 19**, **TypeScript**, **Node.js / Express**, **Socket.io**, **PostgreSQL (Cloud SQL + Drizzle ORM)**, and **Firebase Authentication**.

Built as a portfolio showcase demonstrating reliable real-time messaging, ACID relational persistence, idempotency, strict server-side authorization, automated testing, and production hardening.

---

## Key Features

- **Authenticated Accounts & Profiles:** Firebase Auth sign-in with automatic PostgreSQL user upsert, public user directory (emails hidden), editable profile/handle/bio, notification preferences, session revocation, and soft-delete anonymization.
- **Instant 1-to-1 Messaging:** Authenticated Socket.io rooms (`user:<id>` & `conv:<id>`) paired with transactional PostgreSQL persistence before acknowledgement or broadcast.
- **Delivery Lifecycle & Reliability:** Client-generated UUID idempotency keys (`UNIQUE(conversation_id, client_message_id)`), distinct `sending` → `sent` → `delivered` → `read` states with timestamp tooltips, manual retry on failed sends, REST fallback on socket timeout, and delta sync on reconnect.
- **Live Presence & Typing:** Multi-tab/multi-device presence tracking with a 5-second disconnect grace window (scoped strictly to conversation peers) and throttled typing indicators with 4-second auto-expiry.
- **In-Thread Search, Edit & Soft-Delete:** Parameterized server-side message search with escaped LIKE wildcards, inline sender-only edits (`Edited` badge), soft-delete tombstones, and live Socket.io sync (`message:updated`, `message:deleted`).
- **Notifications & Privacy:** Deduplicated browser notifications and optional Web Audio chimes controlled by persisted user preferences (omits message text when previews are disabled).
- **Validated Attachment Metadata:** Accepts `http://`/`https://` image and document URLs validated against a MIME allowlist and 10 MB size cap, rendered safely with lazy previews and `rel="noopener noreferrer"`.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Client["React 19 SPA (Vite + Tailwind)"]
    UI["Pages & Accessible UI"]
    TQ["TanStack Query Cache"]
    SC["Socket.io Client"]
    FB_C["Firebase Auth SDK"]
  end

  subgraph Server["Node.js HTTP Server (:3000)"]
    EX["Express REST API (/api/*)"]
    SIO["Socket.io Engine"]
    MW["Helmet CSP · CORS · Rate Limits · Zod · Token Verification"]
    SVC["Controllers → Services → Repositories"]
  end

  subgraph Data["Cloud SQL & Auth"]
    PG[("PostgreSQL (Drizzle ORM)")]
    FB_A["Firebase Admin Auth"]
  end

  UI --> TQ --> EX
  UI --> SC --> SIO
  FB_C -- "Short-lived ID Token" --> EX
  FB_C -- "Handshake Token" --> SIO
  EX --> MW --> SVC --> PG
  SIO --> MW
  MW --> FB_A
  SVC --> SIO
```

---

## Database Schema (PostgreSQL + Drizzle ORM)

```mermaid
erDiagram
  users ||--o{ conversation_participants : joins
  users ||--o{ messages : sends
  users ||--o{ message_read_receipts : records
  users ||--o{ user_sessions : owns
  conversations ||--o{ conversation_participants : has
  conversations ||--o{ messages : contains
  messages ||--o{ message_read_receipts : tracks

  users {
    uuid id PK
    text uid UK
    text username_lower UK
    text email UK
    text display_name
    boolean browser_notifications
    boolean show_message_preview
    boolean sound_enabled
    timestamptz last_seen
    timestamptz deleted_at
  }

  conversations {
    uuid id PK
    text participant_key UK
    uuid last_message_id
    text last_message_preview
    timestamptz last_message_at
  }

  conversation_participants {
    uuid conversation_id PK, FK
    uuid user_id PK, FK
    enum role
    boolean is_archived
    timestamptz last_read_at
  }

  messages {
    uuid id PK
    uuid conversation_id FK
    uuid sender_id FK
    uuid client_message_id
    enum message_type
    text content
    text attachment_url
    text attachment_mime_type
    int attachment_size_bytes
    timestamptz edited_at
    timestamptz deleted_at
    timestamptz created_at
  }

  message_read_receipts {
    uuid message_id PK, FK
    uuid conversation_id FK
    uuid user_id PK, FK
    timestamptz delivered_at
    timestamptz read_at
  }

  user_sessions {
    uuid id PK
    uuid user_id FK
    text session_token_hash UK
    text device_label
    text socket_id
    timestamptz revoked_at
    timestamptz expires_at
  }
```

Key relational guarantees:
- **Deduplicated 1-to-1 threads:** `UNIQUE(participant_key)` (`<smallerUuid>:<largerUuid>`).
- **Idempotent writes:** `UNIQUE(conversation_id, client_message_id)`.
- **Database-enforced membership:** Composite foreign keys on `messages` and `message_read_receipts` referencing `conversation_participants(conversation_id, user_id)`.
- **O(limit) keyset cursor pagination:** Compound index `(conversation_id, created_at DESC, id DESC)`.

---

## Message Delivery Lifecycle

| State | Meaning | Trigger |
|---|---|---|
| `sending` | Optimistically shown on sender client only | Generated with client UUID before ACK |
| `sent` | Persisted durably in PostgreSQL | Server ACK after transaction commit |
| `delivered` | Received by active recipient socket | Recipient emits `message:delivered` |
| `read` | Viewed in open recipient thread | Recipient emits `message:read` |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, React Router, TanStack Query, React Hook Form, Zod, Socket.io Client, Lucide Icons
- **Backend:** Node.js, Express 4, TypeScript (`tsx`), Socket.io 4, Helmet, CORS, `express-rate-limit`, Zod
- **Database & Auth:** Cloud SQL for PostgreSQL, Drizzle ORM & Drizzle Kit, `pg` connection pool, Firebase Auth + Firebase Admin SDK
- **Testing:** Vitest, Supertest, Playwright, k6

*Design note:* Originally sketched with MongoDB/Mongoose and Prisma, the database layer was migrated to **Cloud SQL PostgreSQL + Drizzle ORM** to demonstrate relational integrity, composite foreign keys, transactions, and keyset cursor pagination.

---

## Getting Started

### Prerequisites
- Node.js 22+
- PostgreSQL database (or Cloud SQL Auth Proxy)
- Firebase project with Authentication enabled (`firebase-applet-config.json`)

### Environment Variables
Copy `.env.example` and configure server-side values:
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` (migrations only)
- `APP_URL`, `CLIENT_ORIGIN` (explicit CORS allowlist)

### Commands

```bash
# Install dependencies
npm install

# Apply PostgreSQL schema
npm run db:push

# Start unified dev server (Express + Socket.io + Vite on :3000)
npm run dev

# Type-check & production build
npm run lint
npm run build

# Start production server
npm start

# Run automated unit & API/Socket security tests (23 tests)
npm test

# Run Playwright E2E tests (requires Chromium binaries)
npx playwright install chromium && npm run test:e2e

# Run k6 load test script (requires k6 CLI)
k6 run tests/load/messaging.k6.js
```

---

## Documentation Index

- `/docs/architecture.md`: Layered system architecture & design decisions
- `/docs/database.md`: Normalized PostgreSQL schema, indexes & constraints
- `/docs/api.md`: REST API contract (live OpenAPI spec at `GET /api/openapi.json`)
- `/docs/sockets.md`: Socket.io event contracts, ACKs & rate limits
- `/docs/security.md`: Threat model, auth boundaries & privacy controls
- `/docs/testing.md`: Unit, API, E2E & k6 load test commands
- `/docs/deployment.md`: Production CSP/CORS, Cloud Run & rollback runbook
- `/docs/portfolio-checklist.md`: Recruiter demo script & engineering talking points

Interactive blueprint page in-app: `/blueprint`.

---

## Security Highlights

- Short-lived Firebase ID tokens fetched on demand (never stored in `localStorage`) and verified server-side on every protected REST route and Socket.io handshake.
- Explicit production CSP allowlist, HSTS, `Referrer-Policy: strict-origin-when-cross-origin`, `nosniff`, and credentialed CORS origin allowlist (never `*`).
- Parameterized Drizzle ORM SQL queries with escaped LIKE wildcards.
- Strict URL validation blocking `javascript:`, `data:`, and protocol-relative `//` URLs across avatars and attachments.
- Structured JSON logging redacting secrets, tokens, cookies, SQL credentials, and private message bodies.

---

## Known Limitations & Production Roadmap

- **Single-node real-time registry:** `PresenceRegistry` and socket rate limits run in memory for a single server process; horizontal scaling requires `@socket.io/redis-adapter` and shared Redis presence TTLs.
- **Direct file uploads:** Current attachment flow validates hosted `http://`/`https://` URL metadata rather than storing binary blobs in PostgreSQL; production binary uploads require external object storage (GCS/S3) with async malware scanning.
- **Encryption scope:** Uses HTTPS/WSS transport encryption and managed encryption at rest; end-to-end encryption (E2EE) is outside core scope.
