import { describe, expect, it, vi } from 'vitest';
import {
  decodeMessageCursor,
  encodeMessageCursor,
  escapeLikePattern,
  getPgErrorCode,
} from '../../server/utils/cursor.ts';
import { PresenceRegistry } from '../../server/sockets/presenceRegistry.ts';
import { SocketEventRateLimiter } from '../../server/sockets/rateLimiter.ts';
import { AppError } from '../../server/utils/AppError.ts';

describe('Cursor pagination & SQL helper utilities', () => {
  it('round-trips a keyset cursor losslessly', () => {
    const createdAt = new Date('2026-12-28T10:15:30.123Z');
    const id = '33333333-3333-4333-8333-333333333333';
    const encoded = encodeMessageCursor(createdAt, id);
    const decoded = decodeMessageCursor(encoded);

    expect(decoded.id).toBe(id);
    expect(decoded.createdAt.toISOString()).toBe(createdAt.toISOString());
  });

  it('rejects malformed or tampered cursors with AppError(400)', () => {
    expect(() => decodeMessageCursor('not-valid-base64-json')).toThrowError(AppError);

    const badPayload = Buffer.from(
      JSON.stringify({ createdAt: 'invalid-date', id: 'not-a-uuid' }),
    ).toString('base64url');
    expect(() => decodeMessageCursor(badPayload)).toThrowError(AppError);
  });

  it('escapes PostgreSQL LIKE wildcards properly', () => {
    expect(escapeLikePattern('100%_match\\test')).toBe('100\\%\\_match\\\\test');
  });

  it('extracts nested PostgreSQL error codes from Drizzle cause chains', () => {
    const wrapped = new Error('Wrapper', { cause: { code: '23505' } });
    expect(getPgErrorCode(wrapped)).toBe('23505');
    expect(getPgErrorCode({ code: '23503' })).toBe('23503');
    expect(getPgErrorCode(null)).toBeUndefined();
  });
});

describe('PresenceRegistry multi-tab lifecycle', () => {
  it('transitions online on first tab only and offline after grace period on last tab', () => {
    vi.useFakeTimers();
    const registry = new PresenceRegistry();
    const onOffline = vi.fn();

    const first = registry.addConnection('user-1', 'sock-a');
    expect(first.transitionedOnline).toBe(true);
    expect(registry.isOnline('user-1')).toBe(true);

    const second = registry.addConnection('user-1', 'sock-b');
    expect(second.transitionedOnline).toBe(false);

    // Closing one tab leaves user online
    registry.removeConnection('user-1', 'sock-a', onOffline);
    vi.advanceTimersByTime(6000);
    expect(registry.isOnline('user-1')).toBe(true);
    expect(onOffline).not.toHaveBeenCalled();

    // Closing final tab triggers offline only after grace timer
    registry.removeConnection('user-1', 'sock-b', onOffline);
    expect(onOffline).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(onOffline).toHaveBeenCalledTimes(1);
    expect(registry.isOnline('user-1')).toBe(false);

    registry.clearAll();
    vi.useRealTimers();
  });

  it('cancels pending offline transition if user reconnects inside grace window', () => {
    vi.useFakeTimers();
    const registry = new PresenceRegistry();
    const onOffline = vi.fn();

    registry.addConnection('user-2', 'sock-1');
    registry.removeConnection('user-2', 'sock-1', onOffline);
    vi.advanceTimersByTime(2500);

    registry.addConnection('user-2', 'sock-2');
    vi.advanceTimersByTime(5000);

    expect(onOffline).not.toHaveBeenCalled();
    expect(registry.isOnline('user-2')).toBe(true);

    registry.clearAll();
    vi.useRealTimers();
  });
});

describe('SocketEventRateLimiter', () => {
  it('enforces sliding-window limits and clears socket buckets on disconnect', () => {
    const limiter = new SocketEventRateLimiter();
    expect(limiter.allow('sock-1', 'message:send', 2, 10_000)).toBe(true);
    expect(limiter.allow('sock-1', 'message:send', 2, 10_000)).toBe(true);
    expect(limiter.allow('sock-1', 'message:send', 2, 10_000)).toBe(false);

    // Separate event bucket remains available
    expect(limiter.allow('sock-1', 'typing:start', 2, 10_000)).toBe(true);

    limiter.clearSocket('sock-1');
    expect(limiter.allow('sock-1', 'message:send', 2, 10_000)).toBe(true);
  });
});
