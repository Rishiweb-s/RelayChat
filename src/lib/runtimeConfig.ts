const rawApiBase =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? '';

// Empty by default so single-origin deployments (local dev, Cloud Run, AI Studio)
// call relative /api and same-origin Socket.io. Set VITE_API_BASE_URL when the
// static frontend is hosted separately (e.g. Cloudflare Pages).
export const API_BASE_URL = rawApiBase.replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}
