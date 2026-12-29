# RelayChat: REST API Contract Specification (Phase 1)

**Base URL:** `/api`
**Content-Type:** `application/json`
**Authentication:** Short-lived JWT Access Token (`Authorization: Bearer <token>`, held in React memory) + rotating opaque Refresh Token in `HttpOnly; Secure; SameSite=None; Partitioned` cookie.
*(Note: CSRF/Origin verification enforced on all cookie-authenticated state-changing endpoints.)*

---

## 1. Standard Response Envelopes

### Success Response
```json
{
  "success": true,
  "data": { },
  "meta": {
    "nextCursor": "eyJjcmVhdGVkQXQiOi...",
    "hasMore": true
  }
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request payload",
    "details": [
      { "field": "email", "message": "Enter a valid email address" }
    ]
  },
  "requestId": "req_01j9..."
}
```
*Stack traces, raw PostgreSQL errors, and internal file paths are never exposed in responses.*

### Common HTTP Status Codes
`200 OK` · `201 Created` · `204 No Content` · `400 Bad Request` · `401 Unauthorized` · `403 Forbidden` · `404 Not Found` · `409 Conflict` · `413 Payload Too Large` · `429 Too Many Requests` · `500 Internal Server Error` · `503 Service Unavailable`

---

## 2. Health & Observability Endpoints (Unauthenticated)

| Method | Path | Purpose | Status |
|---|---|---|---|
| `GET` | `/health` | **Liveness probe**: confirms HTTP process is responsive (does not query DB). | `200` |
| `GET` | `/ready` | **Readiness probe**: checks required runtime database configuration without eager polling or retry loops. | `200` / `503` |

---

## 3. Authentication Endpoints

| Method | Path | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public | 5 / 15m per IP | Register user (`username`, `email`, `password`, `confirmPassword`). Normalizes email, hashes password, creates session, returns `{ user, accessToken }` + sets refresh cookie. `409` on duplicate email/username. |
| `POST` | `/api/auth/login` | Public | 10 / 15m per IP+email | Authenticate (`email`, `password`). Uniform generic error (`401`) on invalid email or password to prevent enumeration. |
| `POST` | `/api/auth/refresh` | Refresh Cookie | 30 / 15m | Validates refresh token hash in `sessions`, rotates token, returns fresh `{ accessToken, user }`. Revokes entire user session family if token reuse detected. |
| `POST` | `/api/auth/logout` | Bearer or Cookie | 30 / 15m | Marks session revoked in PostgreSQL `user_sessions`, clears cookie, disconnects matching socket session. |
| `GET` | `/api/auth/me` | Bearer | Standard | Returns authenticated user profile & preferences. |

---

## 4. User Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/users` | Bearer | Search users (`?q=alex&limit=20&cursor=...`). Excludes caller & blocked users; returns public fields only (`_id`, `username`, `displayName`, `avatarUrl`, `lastSeen`). Never returns `email` or `passwordHash`. |
| `GET` | `/api/users/:id` | Bearer | Get public profile for a single user (`404` if missing/deleted). |
| `PATCH` | `/api/users/profile` | Bearer | Update `displayName`, `bio`, `avatarUrl`, `preferences`. Strict Zod allowlist (cannot overwrite `email`, `passwordHash`, `deletedAt`). |
| `POST` | `/api/users/:id/block` | Bearer | Block a user (Phase B). Adds to `blockedUsers`. |
| `DELETE` | `/api/users/:id/block` | Bearer | Unblock a user (Phase B). |
| `DELETE` | `/api/users/account` | Bearer | Requires current password confirmation. Revokes sessions, disconnects sockets, anonymizes user record. |

---

## 5. Conversation Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/conversations` | Bearer | List caller's conversations sorted by `lastMessageAt DESC` with cursor pagination, participant summary, presence flag, and unread count. Supports `?archived=true\|false` and `?q=` participant filter. |
| `POST` | `/api/conversations` | Bearer | Create or fetch existing 1-to-1 conversation with `{ participantId }`. Rejects self-chat (`400`), missing user (`404`), or blocked relationship (`403`). Idempotent via `participantKey`. |
| `GET` | `/api/conversations/:id` | Bearer + Member | Retrieve single conversation metadata. Returns `403` if caller is not a participant. |
| `PATCH` | `/api/conversations/:id/archive` | Bearer + Member | Toggle archive state for caller only (Phase C). |

---

## 6. Message Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/messages/:conversationId` | Bearer + Member | Cursor-paginated message history (`?limit=30&cursor=...`). Returns newest page in chronological order + `meta.nextCursor`. |
| `GET` | `/api/messages/:conversationId/search` | Bearer + Member | Search messages in a conversation (`?q=hello&limit=20`, Phase B). Escapes regex metacharacters to block ReDoS/NoSQL injection. |
| `POST` | `/api/messages` | Bearer + Member | REST fallback / primary message creation (`conversationId`, `content`, `clientMessageId`, `messageType`). Idempotent on `(conversationId, clientMessageId)`. Persists before returning `201` and emitting socket event. |
| `PATCH` | `/api/messages/:id/read` | Bearer + Member | Mark message (and prior unread messages in that thread) read by caller. Emits `message:read` to sender. |
| `PATCH` | `/api/messages/:id` | Bearer + Sender | Edit own text message content (Phase C). Rejects others (`403`) or deleted messages (`409`). |
| `DELETE` | `/api/messages/:id` | Bearer + Sender | Soft-delete own message (Phase C). Sets `deletedAt` and clears `content`. |

---

## 7. OpenAPI / Swagger Plan
In Phase 4, the REST contract will be served as an OpenAPI 3.1 JSON specification at `/api/openapi.json` (and optional Swagger UI in non-production or read-only mode) generated directly from the Zod route schemas to eliminate contract drift.
