import { Router } from 'express';

export const openApiRouter = Router();

const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'RelayChat REST API',
    version: '1.0.0',
    description:
      'Authenticated private messaging REST API backed by PostgreSQL (Drizzle ORM) and Firebase Auth ID token verification.',
  },
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ BearerAuth: [] }],
  paths: {
    '/health': { get: { summary: 'Liveness probe', security: [] } },
    '/ready': { get: { summary: 'Readiness configuration check', security: [] } },
    '/api/auth/sync': { post: { summary: 'Upsert authenticated user & record session hash' } },
    '/api/auth/me': { get: { summary: 'Get authenticated user profile & preferences' } },
    '/api/auth/logout': { post: { summary: 'Revoke active device sessions' } },
    '/api/users': { get: { summary: 'Search public user directory (?q=&limit=)' } },
    '/api/users/{id}': { get: { summary: 'Get public profile by user UUID' } },
    '/api/users/profile': { patch: { summary: 'Update own profile & notification preferences' } },
    '/api/users/account': { delete: { summary: 'Revoke sessions and anonymize account' } },
    '/api/conversations': {
      get: { summary: 'List caller conversations with peer summary & unread counts' },
      post: { summary: 'Create or retrieve deduplicated 1-to-1 conversation' },
    },
    '/api/conversations/{id}': { get: { summary: 'Get single conversation (member only)' } },
    '/api/conversations/{id}/archive': { patch: { summary: 'Toggle archive state for caller' } },
    '/api/messages/{conversationId}/search': {
      get: { summary: 'Search non-deleted messages within a conversation (member only)' },
    },
    '/api/messages/{conversationId}': {
      get: { summary: 'Cursor-paginated conversation history (member only)' },
    },
    '/api/messages': {
      post: { summary: 'Idempotent transactional message persistence with optional attachment metadata' },
    },
    '/api/messages/{id}/read': {
      patch: { summary: 'Mark incoming messages read up to specified message ID' },
    },
    '/api/messages/{id}': {
      patch: { summary: 'Edit own non-deleted message content (sender only)' },
      delete: { summary: 'Soft-delete own message with tombstone (sender only)' },
    },
  },
};

openApiRouter.get('/openapi.json', (_req, res) => {
  res.status(200).json(openApiSpec);
});
