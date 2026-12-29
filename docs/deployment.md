# Deployment Runbook (Phase 8)

RelayChat deploys as a single full-stack Node.js process on port `3000` (Express REST API + Socket.io WebSocket layer + built Vite React SPA served from `dist/`), backed by Cloud SQL for PostgreSQL and Firebase Authentication.

## 1. Required Runtime Environment Variables

Configure these in your hosting environment (never commit real secrets):

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | Yes | Set to `production`. |
| `PORT` | Optional | Defaults to `3000`. |
| `APP_URL` | Yes | Public HTTPS origin of the deployed app (added to CORS allowlist). |
| `CLIENT_ORIGIN` | Optional | Comma-separated extra allowed origins for credentialed CORS / Socket.io. |
| `SQL_HOST` | Yes | Cloud SQL Auth Proxy Unix socket path or host. |
| `SQL_USER` | Yes | Least-privilege application database user. |
| `SQL_PASSWORD` | Yes | Password for `SQL_USER`. |
| `SQL_DB_NAME` | Yes | Target PostgreSQL database name. |
| `SQL_ADMIN_USER` | Migrations only | Used exclusively by `npm run db:push` / Drizzle migrations. |
| `SQL_ADMIN_PASSWORD` | Migrations only | Password for `SQL_ADMIN_USER`. |

## 2. Database & Migration Checklist

1. Confirm Cloud SQL for PostgreSQL is running in the target region (currently `asia-southeast1`).
2. Apply schema updates before rolling out new server code:
   ```bash
   npm run db:push
   ```
3. Verify the 6 normalized tables exist: `users`, `conversations`, `conversation_participants`, `messages`, `message_read_receipts`, `user_sessions`.
4. Confirm `pool` connects lazily on incoming requests (no eager startup `SELECT 1` probe or retry loop).

## 3. Firebase Auth Production Checklist

1. Add the production HTTPS hostname(s) under **Firebase Console → Authentication → Settings → Authorized domains**.
2. Keep `firebase-applet-config.json` in sync with the target Firebase project.
3. Verify Google Sign-In popup completes cleanly on the deployed HTTPS origin.

## 4. Build & Start Commands

```bash
npm run lint
npm run build
npm start
```

- `npm run build` compiles the Vite React SPA into `dist/` and copies `src/assets/` so static images resolve cleanly.
- `npm start` executes `tsx server.ts`, serving `dist/`, `/health`, `/ready`, `/api/*`, and Socket.io upgrades on port `3000`.

## 5. Production Security Hardening

- **HTTPS & HSTS:** `trust proxy` is enabled (`1`) for reverse-proxied TLS termination; Helmet enables HSTS (`max-age=31536000; includeSubDomains`) when `NODE_ENV=production`.
- **Content Security Policy:** Explicit production CSP allowlist covers `'self'`, Google Fonts, Firebase Auth endpoints, `wss:` WebSockets, and HTTPS media previews while blocking `object-src` and foreign `base-uri`.
- **CORS:** Explicit allowlist driven by `APP_URL` and `CLIENT_ORIGIN` (no wildcard `*` on credentialed routes).
- **Redacted Logging:** Structured JSON logs redact passwords, tokens, cookies, SQL credentials, and private message bodies.

## 6. Post-Deploy Smoke Tests

Replace `<DEPLOYED_URL>` with your production HTTPS URL:

```bash
curl -fsS https://<DEPLOYED_URL>/health
curl -fsS https://<DEPLOYED_URL>/ready
curl -fsS https://<DEPLOYED_URL>/api/status
curl -s -o /dev/null -w "%{http_code}\n" https://<DEPLOYED_URL>/api/conversations   # expect 401
TEST_BASE_URL=https://<DEPLOYED_URL> npm test
```

Check response headers include `strict-transport-security`, `x-content-type-options: nosniff`, `referrer-policy: strict-origin-when-cross-origin`, and no `x-powered-by`.

## 7. Horizontal Scaling Note

Current `PresenceRegistry` and per-socket rate limiters run in memory for a single server instance. When scaling beyond 1 Cloud Run instance:
1. Enable session affinity or attach `@socket.io/redis-adapter`.
2. Move online presence keys and rate-limit counters to a shared Redis store with TTL expiration.

## 8. Rollback Plan

1. Route Cloud Run traffic back to the previous healthy revision.
2. Keep database schema changes additive (backward-compatible) so older revisions continue working without destructive rollbacks.
3. Re-run `/health`, `/ready`, and `/api/status` after rollback.
