import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './server/config/env.ts';
import { logger } from './server/config/logger.ts';
import { closePool } from './src/db/index.ts';
import { requestIdMiddleware } from './server/middleware/requestId.ts';
import { apiNotFoundHandler, errorHandler } from './server/middleware/errorHandler.ts';
import { healthRouter } from './server/routes/health.routes.ts';
import { authRouter } from './server/routes/auth.routes.ts';
import { userRouter } from './server/routes/user.routes.ts';
import { conversationRouter } from './server/routes/conversation.routes.ts';
import { messageRouter } from './server/routes/message.routes.ts';
import { openApiRouter } from './server/routes/openapi.routes.ts';
import { attachSocketEngine, presenceRegistry } from './server/sockets/index.ts';

const createCorsOriginCheck = (): cors.CorsOptions['origin'] => {
  return (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }
    const normalized = origin.replace(/\/+$/, '');
    if (env.allowedOrigins.includes(normalized)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  };
};

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const httpServer = http.createServer(app);

  // Socket.io remains the real-time messaging layer on the same HTTP server (:3000).
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: createCorsOriginCheck(),
      credentials: true,
    },
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  // Authenticated real-time Socket.io engine attached to same HTTP server (:3000)
  attachSocketEngine(io);

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      frameguard: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginEmbedderPolicy: false,
      hsts: env.isProduction
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
      contentSecurityPolicy: env.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: [
                "'self'",
                'https://apis.google.com',
                'https://accounts.google.com',
                'https://*.firebaseapp.com',
              ],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'https:', 'http:', 'data:', 'blob:'],
              connectSrc: [
                "'self'",
                'wss:',
                'ws:',
                'https://*.googleapis.com',
                'https://*.firebaseapp.com',
                'https://*.firebaseio.com',
                'https://identitytoolkit.googleapis.com',
                'https://securetoken.googleapis.com',
                'https://accounts.google.com',
              ],
              frameSrc: [
                "'self'",
                'https://accounts.google.com',
                'https://*.firebaseapp.com',
              ],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
            },
          }
        : false,
    }),
  );
  app.use(
    cors({
      origin: createCorsOriginCheck(),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '64kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again shortly.',
      },
    },
  });

  app.use(healthRouter);

  app.use('/api', apiLimiter);
  app.get('/api/status', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        phase: 9,
        apiVersion: 'v1',
        environment: env.nodeEnv,
      },
    });
  });

  app.use('/api', openApiRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', userRouter);
  app.use('/api/conversations', conversationRouter);
  app.use('/api/messages', messageRouter);

  app.use('/api', apiNotFoundHandler);

  const rootDir = process.cwd();
  if (!env.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(rootDir, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtml);
      });
    }
  }

  app.use(errorHandler);

  // Lazy pg.Pool connects on incoming requests only (no eager startup probe).
  httpServer.listen(env.port, '0.0.0.0', () => {
    logger.info('server_started', {
      port: env.port,
      nodeEnv: env.nodeEnv,
      usingEphemeralJwtSecrets: env.usingEphemeralJwtSecrets,
    });
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server_shutdown_started', { signal });

    presenceRegistry.clearAll();
    io.close();
    httpServer.close(async () => {
      try {
        await closePool();
        logger.info('sql_pool_closed');
      } catch {
        logger.error('sql_pool_close_error');
      }
      logger.info('server_shutdown_complete');
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('server_shutdown_forced');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

startServer().catch((err) => {
  logger.error('server_boot_failed', {
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });
  process.exit(1);
});
