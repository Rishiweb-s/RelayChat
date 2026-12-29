import request from 'supertest';
import { io } from 'socket.io-client';
import { describe, expect, it } from 'vitest';

const BASE_URL = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const SAMPLE_UUID = '00000000-0000-0000-0000-000000000000';

describe('API Health, OpenAPI, Security Headers & Auth Gates', () => {
  it('returns healthy status from /health and /api/status', async () => {
    const health = await request(BASE_URL).get('/health').expect(200);
    expect(health.body.success).toBe(true);
    expect(health.body.data.status).toBe('ok');
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    const status = await request(BASE_URL).get('/api/status').expect(200);
    expect(status.body.success).toBe(true);
    expect(status.body.data.phase).toBeGreaterThanOrEqual(7);
  });

  it('serves OpenAPI specification covering message search, edit, and delete routes', async () => {
    const res = await request(BASE_URL).get('/api/openapi.json').expect(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/api/messages/{conversationId}/search']).toBeDefined();
    expect(res.body.paths['/api/messages/{id}'].patch).toBeDefined();
    expect(res.body.paths['/api/messages/{id}'].delete).toBeDefined();
  });

  it('returns structured 404 envelope for unknown API endpoints', async () => {
    const res = await request(BASE_URL).get('/api/does-not-exist').expect(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.requestId).toBeTruthy();
  });

  it('returns 400 MALFORMED_JSON for broken JSON request bodies', async () => {
    const res = await request(BASE_URL)
      .post('/api/messages')
      .set('Content-Type', 'application/json')
      .send('{bad-json')
      .expect(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('MALFORMED_JSON');
  });

  it('does not echo untrusted CORS origins with credentials', async () => {
    const res = await request(BASE_URL)
      .get('/api/status')
      .set('Origin', 'https://untrusted.example.com')
      .expect(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('fails closed with 401 on every protected REST endpoint without a token', async () => {
    const checks = [
      request(BASE_URL).get('/api/auth/me'),
      request(BASE_URL).post('/api/auth/sync'),
      request(BASE_URL).post('/api/auth/logout'),
      request(BASE_URL).get('/api/users'),
      request(BASE_URL).patch('/api/users/profile').send({ bio: 'x' }),
      request(BASE_URL).delete('/api/users/account'),
      request(BASE_URL).get('/api/conversations'),
      request(BASE_URL).post('/api/conversations').send({ participantId: SAMPLE_UUID }),
      request(BASE_URL).get(`/api/messages/${SAMPLE_UUID}`),
      request(BASE_URL).get(`/api/messages/${SAMPLE_UUID}/search?q=hi`),
      request(BASE_URL).post('/api/messages').send({}),
      request(BASE_URL).patch(`/api/messages/${SAMPLE_UUID}`).send({ content: 'edit' }),
      request(BASE_URL).delete(`/api/messages/${SAMPLE_UUID}`),
    ];

    const responses = await Promise.all(checks);
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('rejects malformed bearer tokens with 401 INVALID_TOKEN', async () => {
    const res = await request(BASE_URL)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-real-firebase-jwt')
      .expect(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects unauthenticated and invalid-token Socket.io handshakes with UNAUTHORIZED', async () => {
    const probe = (auth: Record<string, unknown>) =>
      new Promise<string>((resolve) => {
        const socket = io(BASE_URL, {
          autoConnect: true,
          reconnection: false,
          timeout: 4000,
          auth,
        });
        socket.on('connect', () => {
          socket.disconnect();
          resolve('UNEXPECTED_CONNECT');
        });
        socket.on('connect_error', (err) => {
          socket.disconnect();
          resolve(err.message);
        });
      });

    expect(await probe({})).toBe('UNAUTHORIZED');
    expect(await probe({ token: 'invalid.jwt.value' })).toBe('UNAUTHORIZED');
  });
});
