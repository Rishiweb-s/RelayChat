# RelayChat: PostgreSQL Database Schema & Architecture

**Database Engine:** PostgreSQL (Cloud SQL for PostgreSQL)
**ORM & Migrations:** Drizzle ORM + Drizzle Kit (`src/db/schema.ts`, `src/db/drizzle.config.ts`)
**Real-Time Layer:** Socket.io remains responsible for live message delivery, typing indicators, presence, and notifications; PostgreSQL handles durable ACID persistence.

*(Note: AI Studio's Cloud SQL integration standardizes on Drizzle ORM for PostgreSQL schema management and migrations rather than Prisma. All relational modeling, foreign-key constraints, transactions, pooling, and keyset cursor pagination requirements are implemented directly in PostgreSQL + Drizzle.)*

---

## 1. Entity-Relationship Diagram

```
users (1) ──────────< conversation_participants >────────── (1) conversations
  │                              │                                   │
  │ (sender_id)                  │ composite FK                      │ (conversation_id)
  │                              │ (conversation_id, user_id)        │
  ├──────────────────────< messages >────────────────────────────────┘
  │                              │
  │ (user_id)                    │ (message_id)
  ├──────────────< message_read_receipts >─── (also references conversations &
  │                                            conversation_participants FK)
  │ (user_id)
  └──────────────< user_sessions
```

---

## 2. Core Tables (6 Normalized Tables)

### 2.1 `users` (`Users`)
Stores identity linked to Firebase Authentication UID plus profile metadata, notification preferences, and `last_seen`.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` | Internal relational surrogate key |
| `uid` | `text` | `NOT NULL UNIQUE` | Firebase Authentication UID |
| `username` | `text` | `NOT NULL`, CHECK len 3–30 | Public handle |
| `username_lower` | `text` | `NOT NULL UNIQUE` | Case-insensitive handle uniqueness |
| `email` | `text` | `NOT NULL UNIQUE` | Normalized email address |
| `display_name` | `text` | `NOT NULL` | Display name |
| `bio` | `text` | `NOT NULL DEFAULT ''`, CHECK len ≤ 160 | Short bio |
| `avatar_url` | `text` | nullable | Validated image URL (`https://` or `/uploads/`) |
| `browser_notifications` | `boolean` | `NOT NULL DEFAULT true` | Browser notification opt-in |
| `show_message_preview` | `boolean` | `NOT NULL DEFAULT true` | Privacy control for notification previews |
| `sound_enabled` | `boolean` | `NOT NULL DEFAULT true` | Sound preference |
| `last_seen` | `timestamptz` | `NOT NULL DEFAULT now()` | Updated when user's final socket disconnects |
| `deleted_at` | `timestamptz` | nullable | Soft-delete tombstone for account deletion |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Audit timestamps |

**Indexes:** Unique constraints on `uid`, `username_lower`, `email`; B-tree index `users_last_seen_idx` on `last_seen`.

---

### 2.2 `conversations` (`Conversations`)
Represents private 1-to-1 threads deduplicated atomically via `participant_key`.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` | Thread identifier & Socket room key |
| `participant_key` | `text` | `NOT NULL UNIQUE` | `"<smallerUserId>:<largerUserId>"` guarantees no duplicate 1-to-1 threads under concurrent creation |
| `last_message_id` | `uuid` | nullable | Denormalized pointer for sidebar preview |
| `last_message_preview` | `text` | nullable | O(1) inbox preview snippet |
| `last_message_sender_id` | `uuid` | FK → `users(id)` `ON DELETE SET NULL` | Preview author |
| `last_message_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Inbox sort key |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Audit timestamps |

**Indexes:** Unique constraint on `participant_key`; B-tree index `conversations_last_msg_at_idx` on `last_message_at DESC`.

---

### 2.3 `conversation_participants` (`ConversationParticipants`)
Normalized join table enforcing exact thread membership, per-user archive state, and read cursors.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `conversation_id` | `uuid` | PK(1), FK → `conversations(id)` `ON DELETE CASCADE` | Thread reference |
| `user_id` | `uuid` | PK(2), FK → `users(id)` `ON DELETE CASCADE` | Member reference |
| `role` | `participant_role` | `ENUM('member','admin') DEFAULT 'member'` | Extensible role support |
| `is_archived` | `boolean` | `NOT NULL DEFAULT false` | Per-user archive state |
| `last_read_at` | `timestamptz` | nullable | Per-user read cursor |
| `joined_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Membership timestamp |

**Indexes:** Composite PK `(conversation_id, user_id)`; compound index `conv_participants_user_inbox_idx` on `(user_id, is_archived, conversation_id)`.

---

### 2.4 `messages` (`Messages`)
Persistent message log with database-level idempotency and membership enforcement.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` | Canonical message ID & cursor tie-breaker |
| `conversation_id` | `uuid` | `NOT NULL`, FK → `conversations(id)` `ON DELETE CASCADE` | Parent thread |
| `sender_id` | `uuid` | `NOT NULL`, FK → `users(id)` `ON DELETE RESTRICT` | Sender derived from verified auth session |
| `client_message_id` | `uuid` | `NOT NULL` | Client-generated idempotency key |
| `message_type` | `message_type` | `ENUM('text','image','file','system') DEFAULT 'text'` | Content kind |
| `content` | `text` | `NOT NULL DEFAULT ''`, CHECK len ≤ 4000 | Message body |
| `attachment_url` | `text` | nullable | External object storage key/URL only |
| `attachment_mime_type` | `text` | nullable | Validated MIME type |
| `attachment_size_bytes` | `integer` | nullable, CHECK `>= 0` | Size metadata |
| `edited_at` / `deleted_at` | `timestamptz` | nullable | Edit indicator / soft-delete tombstone |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Chronology & audit |

**Key Constraints & Indexes:**
- **Composite Foreign Key** `messages_sender_membership_fk`: `(conversation_id, sender_id) → conversation_participants(conversation_id, user_id) ON DELETE RESTRICT`: makes it **impossible at the database level** for a non-participant to insert a message into a conversation.
- **Unique Compound Index** `messages_conv_client_msg_uidx`: `(conversation_id, client_message_id)`: enforces idempotent retries and prevents duplicate messages under concurrency.
- **Compound Cursor Index** `messages_conv_cursor_idx`: `(conversation_id, created_at DESC, id DESC)`: aligns exactly with keyset cursor pagination.

---

### 2.5 `message_read_receipts` (`MessageReadReceipts`)
Normalized delivery and read-receipt tracking per message and participant.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `message_id` | `uuid` | PK(1), FK → `messages(id)` `ON DELETE CASCADE` | Message reference |
| `conversation_id` | `uuid` | `NOT NULL`, FK → `conversations(id)` `ON DELETE CASCADE` | Enables composite membership FK & fast thread filtering |
| `user_id` | `uuid` | PK(2), FK → `users(id)` `ON DELETE CASCADE` | Recipient reference |
| `delivered_at` | `timestamptz` | nullable | Timestamp of recipient socket/sync acknowledgement |
| `read_at` | `timestamptz` | nullable | Timestamp when recipient opened/read the message |

**Key Constraints & Indexes:**
- Composite PK `(message_id, user_id)`: guarantees at most one receipt row per user per message.
- **Composite Foreign Key** `receipts_participant_membership_fk`: `(conversation_id, user_id) → conversation_participants(conversation_id, user_id) ON DELETE CASCADE`: prevents non-participants from writing receipts.
- Compound index `receipts_conv_user_read_idx` on `(conversation_id, user_id, read_at)` for fast unread counts and bulk mark-read updates.

---

### 2.6 `user_sessions` (`UserSessions`)
Tracks active/revocable device sessions and socket associations.

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` | Session identifier |
| `user_id` | `uuid` | `NOT NULL`, FK → `users(id)` `ON DELETE CASCADE` | Session owner |
| `session_token_hash` | `text` | `NOT NULL UNIQUE` | SHA-256 hash of opaque token (never raw token) |
| `device_label` | `text` | `NOT NULL DEFAULT ''` | Optional device/client hint |
| `socket_id` | `text` | nullable | Associated live Socket.io session reference |
| `last_active_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Activity timestamp |
| `revoked_at` | `timestamptz` | nullable | Revocation timestamp on logout/reuse detection |
| `expires_at` | `timestamptz` | `NOT NULL` | Expiry timestamp |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Creation timestamp |

**Indexes:** Unique on `session_token_hash`; compound index `(user_id, revoked_at)`; index on `expires_at`.

---

## 3. Transactions, Concurrency & Pagination

### Atomic Message Persistence Transaction
When a message is sent (Phase 4/5):
1. `db.transaction(async (tx) => { ... })`
   - Insert into `messages` with `ON CONFLICT (conversation_id, client_message_id) DO NOTHING RETURNING *`.
   - If conflict occurred (retry/duplicate), fetch and return the existing message row without mutating `conversations`.
   - Otherwise update `conversations.last_message_id`, `last_message_preview`, `last_message_sender_id`, and `last_message_at` only where `EXCLUDED/new created_at >= last_message_at`.
2. Commit **before** emitting `message:received` over Socket.io or acknowledging `status: 'sent'`.

### Atomic Conversation Deduplication
- Sort participant UUIDs lexically to build `participant_key = "${a}:${b}"`.
- Inside `db.transaction`, `INSERT ... ON CONFLICT (participant_key) DO NOTHING` and insert both `conversation_participants` rows with `ON CONFLICT DO NOTHING`, then select the canonical conversation.

### Keyset Cursor Pagination
Cursor encodes `{ createdAt: ISOString, id: uuid }` as base64url. Query fetches `limit + 1` using:
```sql
WHERE conversation_id = $1
  AND (created_at, id) < ($2, $3)
ORDER BY created_at DESC, id DESC
LIMIT $4
```
Matches `messages_conv_cursor_idx` exactly for constant O(limit) index scans regardless of thread length.

---

## 4. Connection Pooling & Migrations

- **Pooling (`src/db/index.ts`)**: Uses `pg.Pool` Object Method with discrete `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` environment variables (`max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 15000`). No eager startup probes or retry loops.
- **Migrations**: Managed via Drizzle Kit (`src/db/drizzle.config.ts`) using `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` in dev via `cloudsql.UpdateSchema` (or `npm run db:push` / versioned SQL files in `./drizzle`).
- **Two-Layer Error Handling**: Raw PostgreSQL errors are caught in `src/db/*`, logged safely without credentials or SQL parameters, and rethrown as sanitized operational errors (`{ cause: error }`).
