export const SHARE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,32}$/;
export const MAX_PAYLOAD_BYTES = 256 * 1024;
export const MIN_SECRET_LENGTH = 16;
export const ROOM_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours of inactivity
export const DEFAULT_MAX_VIEWERS_PER_ROOM = 100;
export const DEFAULT_WRITE_LIMIT = 30;
export const DEFAULT_WRITE_WINDOW_MS = 60_000;
export const DEFAULT_FAILED_AUTH_LIMIT = 15;
export const DEFAULT_FAILED_AUTH_WINDOW_MS = 60_000;

export const DEFAULT_ALLOWED_ORIGINS = [
  'https://tenplay.app',
  'https://teguhash.github.io',
] as const;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK_WILDCARD_PATTERN =
  /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\*$/i;

export type ParsedRoute =
  | { kind: 'health' }
  | { kind: 'session'; shareId: string }
  | { kind: 'ws'; shareId: string }
  | { kind: 'not_found' };

export interface OriginPolicy {
  exactOrigins: Set<string>;
  loopbackWildcardHosts: Set<string>;
  allowAnyLocalhost: boolean;
}

export interface OriginEnvConfig {
  ALLOWED_ORIGINS?: string;
  ALLOW_LOCALHOST_ORIGINS?: string;
}

export function isValidShareId(shareId: string): boolean {
  return SHARE_ID_PATTERN.test(shareId);
}

export function parseSharePath(pathname: string): ParsedRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/health') {
    return { kind: 'health' };
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts[0] === 'sessions' && parts.length === 2 && isValidShareId(parts[1])) {
    return { kind: 'session', shareId: parts[1] };
  }
  if (
    parts[0] === 'sessions' &&
    parts.length === 3 &&
    parts[2] === 'ws' &&
    isValidShareId(parts[1])
  ) {
    return { kind: 'ws', shareId: parts[1] };
  }
  return { kind: 'not_found' };
}

export function resolveOriginPolicy(env?: OriginEnvConfig): OriginPolicy {
  const exactOrigins = new Set<string>();
  const loopbackWildcardHosts = new Set<string>();
  const allowAnyLocalhost =
    env?.ALLOW_LOCALHOST_ORIGINS?.trim().toLowerCase() === 'true';

  const rawEntries = env?.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [...DEFAULT_ALLOWED_ORIGINS];

  for (const entry of rawEntries) {
    // Reject global wildcard '*' to prevent accidental open CORS
    if (entry === '*') continue;

    const loopbackMatch = LOOPBACK_WILDCARD_PATTERN.exec(entry);
    if (loopbackMatch) {
      loopbackWildcardHosts.add(loopbackMatch[1].toLowerCase());
      continue;
    }

    try {
      const parsed = new URL(entry);
      const isHttps = parsed.protocol === 'https:';
      const isLoopbackHttp =
        parsed.protocol === 'http:' &&
        LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
      if (!isHttps && !isLoopbackHttp) continue;
      exactOrigins.add(parsed.origin);
    } catch {
      // Ignore malformed origin entries
    }
  }

  return { exactOrigins, loopbackWildcardHosts, allowAnyLocalhost };
}

export function isOriginAllowed(
  origin: string | null | undefined,
  policy: OriginPolicy,
): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  if (!trimmed || trimmed === 'null') return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  // Must be a pure origin with no path, query, fragment, or credentials
  if (parsed.origin !== trimmed) return false;

  if (policy.exactOrigins.has(parsed.origin)) {
    return true;
  }

  if (parsed.protocol === 'http:') {
    const host = parsed.hostname.toLowerCase();
    if (policy.allowAnyLocalhost && LOOPBACK_HOSTS.has(host)) {
      return true;
    }
    if (policy.loopbackWildcardHosts.has(host)) {
      return true;
    }
  }

  return false;
}

export function buildCorsHeaders(
  requestOrigin: string | null,
  policy: OriginPolicy,
): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
  };

  if (requestOrigin && isOriginAllowed(requestOrigin, policy)) {
    headers['Access-Control-Allow-Origin'] = requestOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, PUT, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Expose-Headers'] = 'Retry-After';
    headers['Access-Control-Max-Age'] = '86400';
  }

  return headers;
}

export function resolveMaxViewers(raw?: string): number {
  if (!raw) return DEFAULT_MAX_VIEWERS_PER_ROOM;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_MAX_VIEWERS_PER_ROOM;
  }
  return Math.min(parsed, 1000);
}

export function extractBearerSecret(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1];
  return token.length >= MIN_SECRET_LENGTH ? token : null;
}

export async function hashSecret(secret: string): Promise<string> {
  const bytes = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface RateLimitCheck {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter for a single Durable Object room.
 */
export class SlidingWindowRateLimiter {
  private timestamps: number[] = [];

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  consume(now: number = Date.now()): RateLimitCheck {
    this.prune(now);
    if (this.timestamps.length >= this.limit) {
      const oldest = this.timestamps[0];
      const retryAfterMs = Math.max(1000, this.windowMs - (now - oldest));
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    this.timestamps.push(now);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, this.limit - this.timestamps.length),
    };
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.timestamps.length > 0 && this.timestamps[0] <= cutoff) {
      this.timestamps.shift();
    }
  }
}
