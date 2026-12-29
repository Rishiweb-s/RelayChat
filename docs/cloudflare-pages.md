# GitHub & Cloudflare Pages Deployment Guide

RelayChat is a full-stack application consisting of:
1. **Frontend SPA** (`src/`, `index.html`, `public/`): builds to static files in `dist/` and deploys cleanly to **Cloudflare Pages**.
2. **Backend API & Real-Time Server** (`server.ts`, `server/`, `src/db/`): requires a persistent Node.js runtime (Cloud Run, Railway, Fly.io, Render, or a VPS) because Cloudflare Pages does not host persistent Express + Socket.io WebSocket servers or direct TCP `pg.Pool` connections to PostgreSQL.

## 1. Before Pushing to GitHub

1. Keep `firebase-applet-config.json` and `.env` **out of Git** (both are listed in `.gitignore`).
2. Use `firebase-applet-config.example.json` as the template for your own Firebase Web App config:
   ```bash
   cp firebase-applet-config.example.json firebase-applet-config.json
   ```
   Fill in your Firebase project values locally (never commit private service-account JSON keys).
3. Copy `.env.example` to `.env` for local development and fill in your PostgreSQL credentials.

## 2. Cloudflare Pages Settings (Frontend)

Connect your GitHub repository in **Cloudflare Dashboard > Workers & Pages > Create > Pages**:

- **Framework preset**: `Vite`
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Root directory**: `/` (repository root)
- **Node.js version**: `20` or `22` (`NODE_VERSION=20`)

### SPA Routing & Headers
Included automatically in `public/` and copied into `dist/` during build:
- `public/_redirects`: `/* /index.html 200` (prevents 404s on `/app`, `/login`, `/settings`, `/blueprint`, and conversation deep links)
- `public/_headers`: security headers and long-lived immutable cache headers for bundled assets

### Frontend Environment Variable (Cloudflare Pages)
If your backend runs on a separate host, set:
- `VITE_API_BASE_URL=https://api.your-domain.com` (no trailing slash)

For single-origin deployments, leave `VITE_API_BASE_URL` unset.

### Note on `firebase-applet-config.json` in CI Builds
Because real Firebase keys are intentionally excluded from this export ZIP, the frontend build imports `firebase-applet-config.json`. Before triggering a Cloudflare Pages build from GitHub, either:
- Provide a build step that writes `firebase-applet-config.json` from a Cloudflare Pages encrypted environment variable (e.g., `echo "$FIREBASE_CONFIG_JSON" > firebase-applet-config.json && npm run build`), **or**
- Commit only your public Firebase **Web App** config if your Firebase project enforces authorized domains and security rules (never commit Admin/service-account credentials).

## 3. Backend Deployment (Express + Socket.io + PostgreSQL)

Deploy the Node.js server separately:
- **Install command**: `npm install`
- **Start command**: `npm start` (`tsx server.ts`)
- **Required env vars**: `NODE_ENV=production`, `PORT=3000`, `APP_URL`, `CLIENT_ORIGIN=https://your-app.pages.dev`, `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`
- **Database schema push**: `npm run db:push`
- **Health checks**: `GET /health` and `GET /ready`

## 4. Firebase Auth Authorized Domains

Add both of the following under **Firebase Console > Authentication > Settings > Authorized domains**:
- Your Cloudflare Pages domain (`your-app.pages.dev`)
- Any custom domain you attach to Cloudflare Pages

## 5. Verification Commands

```bash
npm run lint
npm run build
npm test
```
