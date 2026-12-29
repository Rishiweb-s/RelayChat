import type { ApiEnvelope } from '../types/foundation';
import { resolveApiUrl } from '../lib/runtimeConfig';

// Access token lives strictly in memory: never in localStorage or sessionStorage.
let inMemoryAccessToken: string | null = null;

export const setAccessToken = (token: string | null): void => {
  inMemoryAccessToken = token;
};

export const getAccessToken = (): string | null => inMemoryAccessToken;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<ApiEnvelope<T>> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
    credentials: 'include',
  });

  const payload = (await response.json()) as ApiEnvelope<T>;
  return payload;
}

export async function fetchRawProbe<T>(
  path: string,
): Promise<{ ok: boolean; status: number; body: ApiEnvelope<T> }> {
  const response = await fetch(resolveApiUrl(path), {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const body = (await response.json()) as ApiEnvelope<T>;
  return { ok: response.ok, status: response.status, body };
}
