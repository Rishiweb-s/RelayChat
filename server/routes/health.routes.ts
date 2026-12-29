import { Router } from 'express';
import { env } from '../config/env.ts';

export const healthRouter = Router();

// Liveness probe: confirms the HTTP process is responsive (no DB call).
healthRouter.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'relaychat-api',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

// Readiness probe: verifies required runtime config without eager DB polling or retry loops.
healthRouter.get('/ready', (_req, res) => {
  const ready = env.sqlConfigured;
  res.status(ready ? 200 : 503).json({
    success: ready,
    data: {
      status: ready ? 'ready' : 'not_ready',
      timestamp: new Date().toISOString(),
    },
  });
});
