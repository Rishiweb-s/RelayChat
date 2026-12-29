# RelayChat: Security Architecture & Threat Model (Phase 1)

## 1. Threat Model & Trust Boundaries

| Boundary | Untrusted Inputs | Primary Mitigations |
|---|---|---|
| Browser → REST API | Headers, cookies, JSON bodies, URL params, query strings, file metadata | Helmet, CORS allowlist, Origin check, Zod strict parsing, rate limiting, auth middleware |
| Browser → Socket.io | Handshake auth token, event payloads, room join IDs | Handshake ID token verification, Zod payload schemas, per-event rate limits, PostgreSQL membership verification |
| Server → PostgreSQL | Query filters, search terms, UUID params | 100% parameterized Drizzle ORM queries, UUID validation, composite membership FKs, CHECK constraints |
| Server → Browser | User-generated messages, usernames, bios, avatar URLs | React safe text rendering (no `dangerouslySetInnerHTML`), URL protocol allowlist (`https:` / `http:` / `/uploads/`) |
| Secrets & Environment | `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_*` | Server-side `process.env` only, never prefixed with `VITE_`, ephemeral `crypto.randomBytes(32)` fallback for local dev signing keys only |

---

## 2. Authentication & Session Security

- **Password Hashing**: `bcryptjs` (cost factor 12) or Argon2id. Plaintext passwords are never logged, cached, or stored. `passwordHash` uses `select: false` in Mongoose and is explicitly stripped from DTOs.
- **Dual-Token Model**:
  - **Access Token (JWT)**: Short-lived (15 min), signed with HS256 using server secret, stored **strictly in React memory** (never in `localStorage` or `sessionStorage`). Sent via `Authorization: Bearer <token>`.
  - **Refresh Token**: Cryptographically random 256-bit opaque string, hashed with SHA-256 before persistence in `sessions`. Sent via cookie:
    ```
    Set-Cookie: rt=<token>; HttpOnly; Secure; SameSite=None; Partitioned; Path=/api/auth
    ```
    *(Explicitly configured via `res.cookie` to work safely inside the HTTPS AI Studio preview iframe and cross-origin production deployments.)*
- **Token Rotation & Reuse Detection**: Every `/api/auth/refresh` invalidates the previous hash and issues a new pair. Presenting an already-revoked refresh token triggers revocation of all active sessions for that user.
- **CSRF Protection**: All cookie-authenticated mutations (`POST /api/auth/refresh`, `POST /api/auth/logout`) verify the `Origin` header matches an allowed host (`X-Forwarded-Host`, `Host`, or `APP_URL`) or a required custom header (`X-Requested-With`).
- **Account Enumeration Prevention**: Login returns a single generic message (`Invalid email or password`) with consistent hashing timing.
- **Socket Revocation**: Logout and account deletion revoke the DB session **and** call `disconnectSockets(true)` on matching socket instances.

---

## 3. API & Socket Hardening

- **Security Headers**: `helmet()` configured cleanly (without blocking iframe embedding via `X-Frame-Options` inside preview; CSP tightened for production).
- **CORS Policy**: Strict explicit allowlist derived from `APP_URL` / `CLIENT_ORIGIN`: never `Access-Control-Allow-Origin: *` on credentialed endpoints.
- **Request Size Limits**: `express.json({ limit: '64kb' })` for standard API endpoints to prevent memory exhaustion.
- **Rate Limiting**:
  - `/api/auth/register`: 5 requests / 15 min / IP
  - `/api/auth/login`: 10 requests / 15 min / IP + normalized email
  - `/api/*` authenticated: 120 requests / min / user
  - Socket events: sliding-window per-socket limits (e.g., `message:send` 15 / 5s)
- **NoSQL Injection Prevention**: Strict Zod validation ensures strings are strings (rejects objects like `{"$ne": ""}`), search queries escape regex metacharacters, and `ObjectId` parameters are validated before querying.
- **Authorization (IDOR Prevention)**: Every conversation and message route/socket event checks `participants` membership against `req.user.id` / `socket.data.userId`. Edit/delete routes verify `senderId === req.user.id`.

---

## 4. File Upload Security Design (Phase 6)

- Store files outside PostgreSQL in dedicated object storage (e.g., S3/GCS bucket or private local directory outside public static root during dev).
- Validate **magic bytes** (file signature), not just extension or `Content-Type` header.
- Enforce strict allowlist (e.g., JPEG, PNG, WebP, PDF) and max size limit (e.g., 5 MB images, 10 MB docs).
- Generate UUID storage filenames (prevent path traversal; check `resolvedPath.startsWith(baseDir + path.sep)` for any local file access).
- Serve files only through an authenticated endpoint that verifies conversation membership, with `Content-Disposition: attachment` for non-image files and `X-Content-Type-Options: nosniff`.
- Documented malware scanning integration point (ClamAV / cloud scanner) for production deployments.

---

## 5. Privacy & Logging Policy

**Never log:**
- Passwords or password hashes
- Access tokens, refresh tokens, cookies, or `Authorization` headers
- `SQL_PASSWORD`, `SQL_ADMIN_PASSWORD`, `SQL_HOST`, or API secrets
- Private message bodies (`content`)

**Safe structured log fields:**
`timestamp`, `level`, `requestId`, `method`, `path`, `statusCode`, `durationMs`, `userId` (opaque ObjectId), `event`, `errorCode`.

---

## 6. Security Checklist & Remaining Risks

### Planned Verified Safeguards
- [ ] Passwords hashed with bcrypt/Argon2; never returned in responses
- [ ] Access token in memory only; refresh token hashed in DB with `HttpOnly; Secure; SameSite=None; Partitioned`
- [ ] Token rotation + reuse revocation + explicit logout disconnect
- [ ] Origin verification on cookie-based auth routes
- [ ] Strict Zod validation & parameterized Drizzle ORM queries (SQL injection protection)
- [ ] Explicit membership checks on all REST routes, Socket.io rooms, and composite PostgreSQL FKs
- [ ] Safe React text rendering & URL protocol allowlist (XSS protection)
- [ ] Privacy-safe structured logs (no secrets or message contents)

### Known Limitations / Remaining Risks (Honest Disclosure)
1. **No End-to-End Encryption (E2EE)**: Messages are encrypted in transit (HTTPS/WSS) and at rest via Cloud SQL, not E2EE. Server operators with DB access can theoretically read messages.
2. **In-Memory Rate Limiting (Single Node)**: Current design enforces rate limits per process; multi-replica production deployments require a Redis store.
3. **No Built-in Malware Scanner**: Local/container environments do not bundle ClamAV; production file uploads should pass through an async virus-scanning pipeline before becoming downloadable.
4. **No Automated Email Verification / MFA Yet**: Listed as future enhancements outside Phases 1–9 core scope unless explicitly added later.
