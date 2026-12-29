# Testing & Security Guide

RelayChat includes automated unit, API integration, Socket.io handshake, end-to-end, and load testing suites.

## Test Commands

| Suite | Command | Scope |
|---|---|---|
| All Vitest suites | `npm test` | Runs unit tests (`tests/unit/*`) and live API/Socket tests (`tests/api/*`). |
| Unit tests only | `npm run test:unit` | URL safety, REST & Socket Zod schemas, cursor pagination, LIKE escaping, `PresenceRegistry`, `SocketEventRateLimiter`. |
| Playwright E2E | `npx playwright install chromium && npm run test:e2e` | Public route checks, desktop & mobile horizontal-overflow checks, unauthenticated `/app` sign-in guard, 404 page. |
| k6 Load Test | `k6 run tests/load/messaging.k6.js` | Ramps 10→25 VUs across `/health`, `/api/status`, unauthenticated `401` baseline, and optional authenticated `/api/conversations` (`-e AUTH_TOKEN=<token>`). |
| Dependency Audit | `bun audit` | Checks lockfile packages against known security advisories. |

## Environment Notes
- `tests/api/apiSecurity.test.ts` targets `TEST_BASE_URL` (defaults to `http://localhost:3000`).
- Playwright browser binaries are not pre-installed in lightweight containers; install Chromium locally or in CI before running `npm run test:e2e`.
- `k6` is run externally or in CI (`k6 run tests/load/messaging.k6.js`).
