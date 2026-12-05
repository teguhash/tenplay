import { describe, expect, it } from 'vitest';
import {
  buildCorsHeaders,
  DEFAULT_ALLOWED_ORIGINS,
  DEFAULT_MAX_VIEWERS_PER_ROOM,
  extractBearerSecret,
  hashSecret,
  isOriginAllowed,
  isValidShareId,
  parseSharePath,
  resolveMaxViewers,
  resolveOriginPolicy,
  SlidingWindowRateLimiter,
  timingSafeEqualHex,
} from './security';

describe('worker origin allowlist and CORS headers', () => {
  it('defaults to Tenplay production origins and blocks localhost and third-party sites', () => {
    const policy = resolveOriginPolicy();

    for (const origin of DEFAULT_ALLOWED_ORIGINS) {
      expect(isOriginAllowed(origin, policy)).toBe(true);
    }

    expect(isOriginAllowed('http://localhost:5173', policy)).toBe(false);
    expect(isOriginAllowed('http://127.0.0.1:5173', policy)).toBe(false);
    expect(isOriginAllowed('https://evil.example.com', policy)).toBe(false);
    expect(isOriginAllowed('https://tenplay.app.evil.com', policy)).toBe(false);
    expect(isOriginAllowed('https://evil-tenplay.app', policy)).toBe(false);
    expect(isOriginAllowed('http://tenplay.app', policy)).toBe(false);
    expect(isOriginAllowed('null', policy)).toBe(false);
    expect(isOriginAllowed('', policy)).toBe(false);
    expect(isOriginAllowed('https://tenplay.app/extra-path', policy)).toBe(false);
  });

  it('supports custom ALLOWED_ORIGINS, loopback port wildcards, and ignores bare wildcard *', () => {
    const policy = resolveOriginPolicy({
      ALLOWED_ORIGINS:
        '*, https://custom.tenplay.app, http://localhost:*, http://127.0.0.1:*, http://insecure.example.com',
    });

    expect(isOriginAllowed('https://custom.tenplay.app', policy)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', policy)).toBe(true);
    expect(isOriginAllowed('http://localhost:4173', policy)).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:8080', policy)).toBe(true);

    // Wildcard '*' and non-HTTPS remote origins must never be accepted
    expect(isOriginAllowed('https://random.example.com', policy)).toBe(false);
    expect(isOriginAllowed('http://insecure.example.com', policy)).toBe(false);
    expect(isOriginAllowed('https://localhost:5173', policy)).toBe(false);
  });

  it('allows loopback origins when ALLOW_LOCALHOST_ORIGINS is true', () => {
    const policy = resolveOriginPolicy({
      ALLOWED_ORIGINS: 'https://tenplay.app',
      ALLOW_LOCALHOST_ORIGINS: 'true',
    });

    expect(isOriginAllowed('https://tenplay.app', policy)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', policy)).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:3000', policy)).toBe(true);
    expect(isOriginAllowed('http://[::1]:5173', policy)).toBe(true);
    expect(isOriginAllowed('https://evil.example.com', policy)).toBe(false);
  });

  it('echoes matched Origin with Vary: Origin and omits ACAO for disallowed or missing Origin', () => {
    const policy = resolveOriginPolicy();

    const allowed = buildCorsHeaders('https://tenplay.app', policy);
    expect(allowed['Access-Control-Allow-Origin']).toBe('https://tenplay.app');
    expect(allowed['Vary']).toBe('Origin');
    expect(allowed['Access-Control-Allow-Methods']).toContain('PUT');
    expect(allowed['Access-Control-Expose-Headers']).toContain('Retry-After');

    const disallowed = buildCorsHeaders('https://evil.example.com', policy);
    expect(disallowed['Access-Control-Allow-Origin']).toBeUndefined();
    expect(disallowed['Vary']).toBe('Origin');

    const missing = buildCorsHeaders(null, policy);
    expect(missing['Access-Control-Allow-Origin']).toBeUndefined();
    expect(missing['Vary']).toBe('Origin');
  });
});

describe('worker abuse guards and request parsing', () => {
  it('resolves max viewers per room with sensible defaults and upper bound', () => {
    expect(resolveMaxViewers(undefined)).toBe(DEFAULT_MAX_VIEWERS_PER_ROOM);
    expect(resolveMaxViewers('not-a-number')).toBe(DEFAULT_MAX_VIEWERS_PER_ROOM);
    expect(resolveMaxViewers('0')).toBe(DEFAULT_MAX_VIEWERS_PER_ROOM);
    expect(resolveMaxViewers('-5')).toBe(DEFAULT_MAX_VIEWERS_PER_ROOM);
    expect(resolveMaxViewers('25')).toBe(25);
    expect(resolveMaxViewers('5000')).toBe(1000);
  });

  it('enforces sliding-window rate limits and recovers after the window elapses', () => {
    const limiter = new SlidingWindowRateLimiter(3, 10_000);

    expect(limiter.consume(1_000)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 2,
    });
    expect(limiter.consume(2_000)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 1,
    });
    expect(limiter.consume(3_000)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
      remaining: 0,
    });

    // 4th write inside the 10s window is blocked with accurate Retry-After
    const blocked = limiter.consume(4_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(7);

    // Once t=1_000 falls outside the 10s window (at t=11_001), another write succeeds
    const recovered = limiter.consume(11_001);
    expect(recovered.allowed).toBe(true);
    expect(recovered.remaining).toBe(0);
  });

  it('parses routes, validates share IDs, and hashes/compares write secrets', async () => {
    expect(parseSharePath('/health')).toEqual({ kind: 'health' });
    expect(parseSharePath('/sessions/k9m2p4q8')).toEqual({
      kind: 'session',
      shareId: 'k9m2p4q8',
    });
    expect(parseSharePath('/sessions/k9m2p4q8/ws')).toEqual({
      kind: 'ws',
      shareId: 'k9m2p4q8',
    });
    expect(parseSharePath('/sessions/bad')).toEqual({ kind: 'not_found' });
    expect(isValidShareId('../secret')).toBe(false);

    const req = new Request('https://live.tenplay.app/sessions/k9m2p4q8', {
      headers: { Authorization: 'Bearer 0123456789abcdef' },
    });
    expect(extractBearerSecret(req)).toBe('0123456789abcdef');

    const shortReq = new Request('https://live.tenplay.app/sessions/k9m2p4q8', {
      headers: { Authorization: 'Bearer tooshort' },
    });
    expect(extractBearerSecret(shortReq)).toBeNull();

    const h1 = await hashSecret('0123456789abcdef');
    const h2 = await hashSecret('0123456789abcdef');
    const h3 = await hashSecret('fedcba9876543210');
    expect(timingSafeEqualHex(h1, h2)).toBe(true);
    expect(timingSafeEqualHex(h1, h3)).toBe(false);
  });
});
