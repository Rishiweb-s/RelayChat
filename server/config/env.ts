import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_URL: z.string().trim().optional(),
  CLIENT_ORIGIN: z.string().trim().optional(),
  SQL_HOST: z.string().trim().optional(),
  SQL_USER: z.string().trim().optional(),
  SQL_PASSWORD: z.string().optional(),
  SQL_DB_NAME: z.string().trim().optional(),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'env_validation_failed',
      issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    }),
  );
  throw new Error('Invalid server environment configuration');
}

const raw = parsed.data;

const parseAllowedOrigins = (): string[] => {
  const origins = new Set<string>();
  if (raw.APP_URL && raw.APP_URL !== 'MY_APP_URL') {
    origins.add(raw.APP_URL.replace(/\/+$/, ''));
  }
  if (raw.CLIENT_ORIGIN) {
    for (const entry of raw.CLIENT_ORIGIN.split(',')) {
      const cleaned = entry.trim().replace(/\/+$/, '');
      if (cleaned) origins.add(cleaned);
    }
  }
  if (raw.NODE_ENV !== 'production') {
    origins.add(`http://localhost:${raw.PORT}`);
    origins.add(`http://127.0.0.1:${raw.PORT}`);
  }
  return Array.from(origins);
};

export const env = {
  nodeEnv: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  port: raw.PORT,
  sqlConfigured: Boolean(raw.SQL_HOST && raw.SQL_USER && raw.SQL_PASSWORD && raw.SQL_DB_NAME),
  allowedOrigins: parseAllowedOrigins(),
  jwtAccessSecret: raw.JWT_ACCESS_SECRET ?? crypto.randomBytes(32).toString('hex'),
  jwtRefreshSecret: raw.JWT_REFRESH_SECRET ?? crypto.randomBytes(32).toString('hex'),
  usingEphemeralJwtSecrets: !raw.JWT_ACCESS_SECRET || !raw.JWT_REFRESH_SECRET,
} as const;
