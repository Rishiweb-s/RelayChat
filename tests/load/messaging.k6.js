import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';

export const options = {
  stages: [
    { duration: '15s', target: 10 },
    { duration: '30s', target: 25 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
  },
};

export default function () {
  const healthRes = http.get(`${BASE_URL}/health`);
  check(healthRes, {
    'health status 200': (r) => r.status === 200,
  });

  const statusRes = http.get(`${BASE_URL}/api/status`);
  check(statusRes, {
    'status 200': (r) => r.status === 200,
  });

  // Confirm unauthenticated requests stay rejected cleanly under load
  const unauthRes = http.get(`${BASE_URL}/api/conversations`, {
    expectedStatuses: [401],
  });
  check(unauthRes, {
    'unauthenticated conversations returns 401': (r) => r.status === 401,
  });

  // Optional authenticated read load when AUTH_TOKEN is supplied via environment variable
  if (AUTH_TOKEN) {
    const authRes = http.get(`${BASE_URL}/api/conversations`, {
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });
    check(authRes, {
      'authenticated conversations returns 200': (r) => r.status === 200,
    });
  }

  sleep(0.5);
}
