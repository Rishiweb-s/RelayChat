# RelayChat: System Architecture (Phase 1)

## 1. Purpose & Requirements Analysis

RelayChat is a full-stack, real-time one-to-one messaging platform designed for instant communication, persistent message history, live multi-device presence, delivery/read receipts, and strict server-side security.

### Functional Requirements
- User registration, login, logout, session revocation, profile management, and account deletion.
- User discovery and private 1-to-1 conversation creation (deduplicated per participant pair).
- Instant text messaging persisted in PostgreSQL before confirmed acknowledgement.
- Cursor-based message pagination loading recent messages first.
- Four-stage message delivery lifecycle (`sending` → `sent` → `delivered` → `read`).
- Multi-tab and multi-device online/offline presence tracking with `lastSeen` timestamp.
- Typing indicators, unread counters, notifications with preview privacy controls.
- Progressive advanced phases: search, attachments (external object storage), blocking, message editing/deletion, archiving.

### Non-Functional Requirements
- **Correctness**: Server is the single source of truth; idempotency keys prevent duplicate messages.
- **Security**: Argon2/bcrypt password hashing, JWT access tokens + revocable refresh sessions, strict membership authorization on REST & WebSocket layers, Helmet, CORS allowlist, rate limiting, Zod validation.
- **Reliability**: Graceful degradation on DB/network failures, reconnection state sync, atomic shutdown hooks.
- **Performance**: Compound indexes matching query patterns, cursor pagination (O(limit)), bounded payloads.
- **Maintainability**: Strict layered separation (`routes` → `controllers` → `services` → `repositories` → `models`).

---

## 2. Deployment & Runtime Architecture

```
                         ┌─────────────────────────────────────┐
                         │         Browser / Mobile SPA        │
                         │  React 19 · TS · Tailwind · Router  │
                         │  TanStack Query · RHF · Zod         │
                         │  Socket.io Client                   │
                         └──────────────┬──────────────┬───────┘
                                        │ HTTPS REST   │ WSS (Socket.io)
                                        │ /api/*       │ Same Origin :3000
                                        ▼              ▼
                         ┌─────────────────────────────────────┐
                         │       Node.js HTTP Server :3000     │
                         │  ┌───────────────────────────────┐  │
                         │  │ Express.js Middleware Pipeline │  │
                         │  │ Helmet · CORS · Rate Limit     │  │
                         │  │ Auth · Zod Validation · Errors │  │
                         │  └───────────────┬───────────────┘  │
                         │                  │                  │
                         │  ┌───────────────▼───────────────┐  │
                         │  │   REST Controllers & Services │  │
                         │  │  Auth · Users · Conversations  │  │
                         │  │      Messages · Health         │  │
                         │  └───────────────┬───────────────┘  │
                         │                  │                  │
                         │  ┌───────────────▼───────────────┐  │
                         │  │    Socket.io Real-Time Engine  │  │
                         │  │  JWT Auth Middleware           │  │
                         │  │  PresenceRegistry (user->Set)  │  │
                         │  │  Room Membership Guards        │  │
                         │  │  Event Rate Limiter & Zod      │  │
                         │  └───────────────┬───────────────┘  │
                         │                  │                  │
                         │  ┌───────────────▼───────────────┐  │
                         │  │   Drizzle ORM Queries (pg)   │  │
                         │  └───────────────┬───────────────┘  │
                         └──────────────────┼──────────────────┘
                                            │ Unix Socket / TLS
                                            ▼
                         ┌─────────────────────────────────────┐
                         │       Cloud SQL (PostgreSQL)        │
                         │  users · conversations · messages   │
                         │  participants · receipts · sessions │
                         └─────────────────────────────────────┘
```

### Runtime Adaptation Note (AI Studio Environment)
The prompt outlines a logical `client/` + `server/` monorepo. To comply with the AI Studio container runtime (`port 3000`, single dev server via `server.ts` mounting `vite.middlewares` in dev), the physical layout keeps clean separation without dual dev-server ports:

```
relaychat/
├── server.ts                  # HTTP + Express + Socket.io + Vite middleware entry
├── server/
│   ├── config/                # env validation (Zod), db connection, logger
│   ├── controllers/           # thin HTTP request/response handlers
│   ├── middleware/            # auth, csrf/origin, rateLimit, validate, errorHandler
│   ├── db/                    # Drizzle ORM PostgreSQL schema, pool & queries
│   ├── repositories/          # pure DB query layer
│   ├── routes/                # Express routers (/api/*, /health, /ready)
│   ├── services/              # business logic (auth, user, conversation, message, presence)
│   ├── sockets/               # Socket.io auth, event handlers, presence registry
│   ├── types/                 # backend DTOs & socket types
│   └── utils/                 # AppError, crypto helpers, cursor pagination, sanitizer
├── src/                       # React frontend (Vite root)
│   ├── components/            # reusable UI primitives & layout components
│   ├── context/               # AuthContext, SocketContext, NotificationContext
│   ├── hooks/                 # TanStack Query hooks & socket event hooks
│   ├── pages/                 # Landing, Login, Register, Dashboard, Chat, Profile, Settings, Error, 404
│   ├── services/              # typed HTTP API client
│   ├── socket/                # Socket.io client manager & event bindings
│   ├── types/                 # shared frontend types
│   └── utils/                 # Zod schemas, formatters, safe URL helpers
├── docs/                      # architecture, database, api, sockets, security
└── tests/                     # unit, integration, e2e (Playwright), load (k6)
```

For external production deployment (Phase 8), the same Express + Socket.io server runs on Render/Railway/Fly.io and serves either the built Vite bundle (`dist/`) directly or sits behind a Vercel frontend with explicit CORS origin configuration.

---

## 3. Layered Backend Separation

Every request and socket event flows strictly downward:

| Layer | Responsibility | Prohibited Actions |
|---|---|---|
| **Route / Socket Router** | URL path, HTTP method, event name, middleware attachment | Business logic, DB queries |
| **Middleware** | Auth verification, Origin/CSRF check, Zod schema parsing, rate limits | Mutating domain records |
| **Controller / Socket Handler** | Extract validated DTO, call service, format HTTP status or ack | Direct SQL/Drizzle calls |
| **Service** | Business rules, membership checks, idempotency, state transitions, emitting socket events | Accessing `req`/`res` objects |
| **Repository** | Parameterized Drizzle ORM queries, transactions, index-aligned cursors | Auth decisions, socket emits |
| **Model** | Schema definition, field validation, unique/compound indexes | Side effects or external I/O |

---

## 4. Message Delivery Lifecycle

Each state has a strict, unambiguous meaning:

1. **`sending`** *(Client-only optimistic state)*
   Message rendered immediately with a client-generated UUID (`clientMessageId`). Not yet confirmed by the server.
2. **`sent`** *(Server acknowledged & persisted in PostgreSQL)*
   Server verified conversation membership, persisted the message (idempotent on `(conversationId, clientMessageId)`), updated `conversations.lastMessage`, and returned the canonical server `_id` and `createdAt` via Socket.io acknowledgement (or HTTP 201). Does **not** mean the recipient received it.
3. **`delivered`** *(Recipient socket acknowledged receipt)*
   Emitted only when an active socket session belonging to the recipient receives `message:received` and acknowledges receipt (or on reconnection sync when fetching undelivered messages). Persisted as `deliveredTo` entries on the message.
4. **`read`** *(Recipient opened conversation & marked read)*
   Emitted when the recipient explicitly triggers `message:read` (or `PATCH /api/messages/:id/read`) while the message is visible in an active conversation. Persisted in `readBy` with timestamp.

---

## 5. Multi-Connection Presence Architecture

A single user can open multiple browser tabs or devices simultaneously.

- Server maintains `PresenceRegistry`: `Map<userId, Set<socketId>>`.
- On authenticated socket connection: add `socketId` to user's set. **Only** when set size transitions `0 → 1`, broadcast `user:online` to relevant contacts/subscribers.
- On socket disconnect: remove `socketId` from user's set. **Only** when set size transitions `1 → 0`, start a short grace timer (e.g., 5 seconds) to absorb transient refreshes/reconnects. If still empty when the timer fires, update `users.last_seen` in PostgreSQL and broadcast `user:offline`.
- Socket.io built-in `pingInterval: 25000` and `pingTimeout: 20000` handle dead TCP connection detection.

---

## 6. Scaling Strategy (Honest Boundaries)

**Current Target (Phases 2–8):** Single Node.js server instance. In-memory `PresenceRegistry` and rate limiters are accurate and sufficient for a single-node deployment. **We do not claim distributed multi-node scalability without shared infrastructure.**

**Future Horizontal Scaling Path:**
- Replace default Socket.io adapter with `@socket.io/redis-adapter` (Pub/Sub across instances).
- Move `PresenceRegistry` and rate-limit buckets to Redis with TTL heartbeat keys (`presence:<userId>:<socketId>`).
- Configure load balancer with sticky sessions for Socket.io long-polling fallback (or force WebSocket transport).
- Use PostgreSQL read replicas / table partitioning on `messages(created_at)` at high write volumes.
- Offload push notifications, media virus scanning, and thumbnail generation to a background queue (e.g., BullMQ).

---

## 7. Planned Dependencies (To Be Installed in Phase 2+)

No new packages are installed during Phase 1. Planned additions for upcoming phases:

- **Frontend**: `react-router-dom`, `socket.io-client`, `@tanstack/react-query`, `react-hook-form`, `@hookform/resolvers`, `zod`
- **Backend**: `socket.io`, `drizzle-orm`, `drizzle-kit`, `pg`, `firebase-admin`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `zod`
- **Testing (Phase 7)**: `vitest`, `supertest`, `@playwright/test`, `k6` (CLI)
- **Dev Types**: `@types/bcryptjs`, `@types/jsonwebtoken`, `@types/cors`, `@types/cookie-parser`

---

## 8. Development Roadmap (Phases 1–9)

| Phase | Scope | Exit Gate |
|---|---|---|
| **Phase 1** | **Architecture**: specs, schemas, API contracts, socket events, security model *(Current)* | Approved docs & blueprint |
| **Phase 2** | **Project Foundation**: install core deps, `.env.example`, Express + Socket.io bootstrap, Cloud SQL PostgreSQL + Drizzle schema, Firebase Auth | 6 normalized tables verified |
| **Phase 3** | **Frontend UI**: Landing, Register, Login, Dashboard, Chat shell, Profile, Settings, Error/404, responsive mobile layout | Responsive accessible views |
| **Phase 4** | **Backend API**: User sync, directory, conversations, messages, read receipts, transactions, Zod validation, centralized error handler | Verified REST endpoints |
| **Phase 5** | **Real-Time Engine**: Socket.io auth, rooms, messaging lifecycle, presence registry, notifications, reconnection sync | Multi-tab real-time verified |
| **Phase 6** | **Advanced Features**: Typing indicators, read/delivery receipts, search, blocking, edit/delete, attachments architecture, notification prefs | Phase A/B/C progressive rollout |
| **Phase 7** | **Security & Testing**: Vitest unit tests, Supertest API tests, Playwright E2E, reliability tests, k6 script & security audit | Executed test reports |
| **Phase 8** | **Deployment**: Cloud SQL PostgreSQL, Cloud Run/Vercel guides, production CORS/HTTPS/health check verification | Live deployment verified |
| **Phase 9** | **Portfolio Prep**: Complete README, architecture diagrams, demo walkthrough script, verified vs planned checklist | Portfolio-ready repository |
