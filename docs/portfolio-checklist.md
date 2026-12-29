# Portfolio & Recruiter Demo Checklist (Phase 9)

## 1. 3-Minute Live Demo Script

1. **Architecture & Landing (`/`, `/blueprint`):**
   - Highlight the clean workspace aesthetic, responsive mobile layout, and interactive blueprint documenting all 6 PostgreSQL tables, REST endpoints, Socket.io events, and security controls.
2. **Authentication (`/login` → `/app`):**
   - Sign in with two browser sessions/profiles (e.g., normal + incognito window) to show Firebase Auth verification and automatic PostgreSQL profile sync.
3. **Real-Time Messaging Lifecycle:**
   - Start a private conversation via **New chat** directory search (emails remain private).
   - Send messages across both windows with zero page refreshes: point out instant delivery, typing indicator, live `Online` badge, and tick transitions (`sent` → `delivered` → `read` with hover timestamps).
4. **Reliability & Edge Cases:**
   - Edit a message inline and show the `Edited` badge + sidebar preview updating simultaneously in both windows.
   - Soft-delete a message inline (no browser popup) and show the tombstone clearing content and attachments live.
   - Open in-thread **Search**, type a keyword, and jump to a matching message.
   - Toggle **Show message previews** off in `/settings` and verify notifications hide private message text.
5. **Security Verification:**
   - Open `GET /api/openapi.json`, `GET /health`, and `GET /ready`.
   - Show an unauthenticated request to `/api/conversations` returning `401`.
   - Run `npm test` in terminal to show all **23/23** Vitest & Supertest checks passing in under 3 seconds.

## 2. Interview Talking Points

- **Why PostgreSQL + Drizzle instead of NoSQL?** Enforces deduplicated 1-to-1 threads (`UNIQUE(participant_key)`), idempotent message writes (`UNIQUE(conversation_id, client_message_id)`), and DB-level membership checks via composite foreign keys.
- **How are duplicate messages prevented under retries or reconnects?** Client UUIDs are stored with `onConflictDoNothing()`, returning the canonical row on duplicate retries, while the frontend merges idempotently by `clientMessageId` and `id`.
- **Why not mark a message `delivered` on server ACK?** `sent` confirms PostgreSQL durability; `delivered` requires an active recipient socket ACK; `read` requires viewing the open thread.
- **How does multi-tab presence avoid flickering offline?** `PresenceRegistry` tracks a `Set<socketId>` per user and waits 5 seconds after the final socket closes before broadcasting `user:offline` and updating `last_seen`.
- **How would this scale to multiple instances?** Add `@socket.io/redis-adapter` for cross-node pub/sub, move presence/rate-limit state to Redis TTL keys, and plug in object storage (GCS/S3) with signed URLs for binary attachments.

## 3. Pre-Share Hygiene Checklist

- [x] Zero hardcoded secrets or `.env` files committed; `.env.example` contains placeholders only.
- [x] `npm run lint` (`tsc --noEmit`) passes with 0 errors.
- [x] `npm run build` produces clean production `dist/` with assets copied.
- [x] `npm test` passes **23/23** unit, API, and Socket.io security tests.
- [x] `/docs/` complete: `architecture.md`, `database.md`, `api.md`, `sockets.md`, `security.md`, `testing.md`, `deployment.md`, `portfolio-checklist.md`.
- [x] `README.md` includes Mermaid architecture & ER diagrams, setup steps, security highlights, and honest limitations.
- [ ] Add production hostname(s) to Firebase Authentication authorized domains before sharing publicly.
- [ ] Capture 2–3 fresh screenshots (landing, live 2-pane chat, `/blueprint`) if attaching to GitHub or LinkedIn.
