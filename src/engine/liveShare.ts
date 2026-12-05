import type { Session, SharedUpcoming } from '../types';
import { normalizeSession } from './storage';
import { previewUpcomingMatches, previewUpcomingRounds } from './scheduler';
import { normalizeLiveScore } from './scoring';

export const LIVE_HASH_PREFIX = '#live=';
export const VIEW_HASH_PREFIX = '#view=';
export const LIVE_SYNC_DEBOUNCE_MS = 300;
export const LIVE_SYNC_BURST_ALLOWANCE = 6;
export const LIVE_SYNC_PACED_INTERVAL_MS = 2_000;
export const LIVE_SYNC_RATE_WINDOW_MS = 60_000;
export const LIVE_SYNC_MAX_WRITES_PER_WINDOW = 26;
const MAX_KEEPALIVE_BODY_BYTES = 60_000;
const MAX_RETRY_AFTER_SECONDS = 60;

const LIVE_SHARES_KEY = 'tenplay.liveShares.v1';
const CUSTOM_RELAY_URL_KEY = 'tenplay.liveRelayUrl.v1';
const SHARE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,32}$/;
const SHARE_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export interface LiveShareRecord {
  sessionId: string;
  shareId: string;
  writeSecret: string;
  relayUrl: string;
  createdAt: number;
  lastSyncedAt: number;
}

export type SpectatorRoute =
  | { kind: 'live'; shareId: string; relayOverride?: string }
  | { kind: 'snapshot'; encoded: string };

export interface LiveSnapshotData {
  shareId: string;
  session: Session;
  updatedAt: number;
  revision: number;
  viewers: number;
}

export type LiveConnectionStatus =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'polling'
  | 'error';

export type LiveEndedReason = 'stopped' | 'expired' | 'not_found';

export type PublishLiveResult =
  | { ok: true; shareId: string; updatedAt: number; revision: number; viewers: number }
  | { ok: false; status?: number; retryAfterSeconds?: number; error: string };

export interface LiveSyncPacerState {
  writeTimestamps: number[];
  cooldownUntil: number;
}

export function createLiveSyncPacerState(): LiveSyncPacerState {
  return {
    writeTimestamps: [],
    cooldownUntil: 0,
  };
}

/**
 * Computes how long to wait before sending the next live-share PUT so rapid
 * bursts stay snappy (300ms) while sustained tapping is paced below the
 * worker's 30 writes / 60s rate limit and honors server Retry-After cooldowns.
 */
export function computeLiveSyncDelayMs(
  state: LiveSyncPacerState,
  now: number = Date.now(),
  options?: {
    debounceMs?: number;
    burstAllowance?: number;
    pacedIntervalMs?: number;
    windowMs?: number;
    maxWritesPerWindow?: number;
  },
): number {
  const debounceMs = options?.debounceMs ?? LIVE_SYNC_DEBOUNCE_MS;
  const burstAllowance = options?.burstAllowance ?? LIVE_SYNC_BURST_ALLOWANCE;
  const pacedIntervalMs = options?.pacedIntervalMs ?? LIVE_SYNC_PACED_INTERVAL_MS;
  const windowMs = options?.windowMs ?? LIVE_SYNC_RATE_WINDOW_MS;
  const maxWrites = options?.maxWritesPerWindow ?? LIVE_SYNC_MAX_WRITES_PER_WINDOW;

  const cutoff = now - windowMs;
  const recent = state.writeTimestamps.filter((ts) => ts > cutoff);
  state.writeTimestamps = recent;

  let delay = debounceMs;

  if (state.cooldownUntil > now) {
    delay = Math.max(delay, state.cooldownUntil - now);
  }

  if (recent.length >= burstAllowance) {
    const lastWrite = recent[recent.length - 1];
    delay = Math.max(delay, lastWrite + pacedIntervalMs - now);
  }

  if (recent.length >= maxWrites) {
    const oldest = recent[0];
    delay = Math.max(delay, oldest + windowMs - now);
  }

  return Math.max(0, Math.ceil(delay));
}

export function recordLiveSyncWrite(
  state: LiveSyncPacerState,
  now: number = Date.now(),
  windowMs: number = LIVE_SYNC_RATE_WINDOW_MS,
): void {
  const cutoff = now - windowMs;
  state.writeTimestamps = state.writeTimestamps.filter((ts) => ts > cutoff);
  state.writeTimestamps.push(now);
}

export function recordLiveSyncCooldown(
  state: LiveSyncPacerState,
  retryAfterSeconds: number,
  now: number = Date.now(),
): number {
  const clampedSec = Math.min(
    MAX_RETRY_AFTER_SECONDS,
    Math.max(1, Math.ceil(retryAfterSeconds)),
  );
  const until = now + clampedSec * 1000;
  state.cooldownUntil = Math.max(state.cooldownUntil, until);
  return Math.max(0, state.cooldownUntil - now);
}

export function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(MAX_RETRY_AFTER_SECONDS, Math.ceil(numeric));
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const diffSec = Math.ceil((parsedDate - Date.now()) / 1000);
    if (diffSec > 0) {
      return Math.min(MAX_RETRY_AFTER_SECONDS, diffSec);
    }
  }
  return undefined;
}

export type FetchLiveResult =
  | { ok: true; data: LiveSnapshotData }
  | { ok: false; notFound?: boolean; error: string };

export function normalizeRelayUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]');
    if (!isHttps && !isLocalHttp) return null;
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function getConfiguredRelayUrl(): string | null {
  return normalizeRelayUrl(import.meta.env.VITE_LIVE_SHARE_URL);
}

export function loadCustomRelayUrl(): string | null {
  try {
    return normalizeRelayUrl(window.localStorage.getItem(CUSTOM_RELAY_URL_KEY));
  } catch {
    return null;
  }
}

export function saveCustomRelayUrl(url: string | null): void {
  try {
    const normalized = normalizeRelayUrl(url);
    if (!normalized) {
      window.localStorage.removeItem(CUSTOM_RELAY_URL_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_RELAY_URL_KEY, normalized);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getEffectiveRelayUrl(): string | null {
  return getConfiguredRelayUrl() ?? loadCustomRelayUrl();
}

export function toWebSocketUrl(relayUrl: string, shareId: string): string {
  const base = relayUrl.replace(/\/+$/, '');
  const wsBase = base.startsWith('https://')
    ? `wss://${base.slice('https://'.length)}`
    : base.startsWith('http://')
      ? `ws://${base.slice('http://'.length)}`
      : base;
  return `${wsBase}/sessions/${encodeURIComponent(shareId)}/ws`;
}

export function isValidShareId(shareId: string): boolean {
  return SHARE_ID_PATTERN.test(shareId);
}

export function generateShareId(length = 8): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SHARE_ID_ALPHABET[bytes[i] % SHARE_ID_ALPHABET.length];
  }
  return out;
}

export function generateWriteSecret(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function computeSharedUpcoming(session: Session): SharedUpcoming | undefined {
  if (session.status === 'finished') return undefined;
  return session.courtFlow === 'independent'
    ? { matches: previewUpcomingMatches(session, 4), rounds: [] }
    : { matches: [], rounds: previewUpcomingRounds(session, 3) };
}

/**
 * Strips bulky point-by-point undo history from live scores before publishing
 * or encoding a read-only share snapshot. Spectators only need the current score.
 * Also attaches the host's Up Next forecast so spectators never recompute it.
 */
export function prepareSessionForShare(session: Session): Session {
  const { sharedUpcoming: _stale, ...rest } = session;
  const sharedUpcoming = computeSharedUpcoming(rest);
  return {
    ...rest,
    ...(sharedUpcoming ? { sharedUpcoming } : {}),
    courts: session.courts.map((court) => {
      if (!court.currentMatch?.liveScore) return court;
      return {
        ...court,
        currentMatch: {
          ...court.currentMatch,
          liveScore: {
            ...normalizeLiveScore(court.currentMatch.liveScore),
            history: [],
          },
        },
      };
    }),
    pausedMatches: (session.pausedMatches ?? []).map((pm) => ({
      ...pm,
      liveScore: {
        ...normalizeLiveScore(pm.liveScore),
        history: [],
      },
    })),
  };
}

export function parseSpectatorHash(hash: string): SpectatorRoute | null {
  if (!hash) return null;

  if (hash.startsWith(LIVE_HASH_PREFIX)) {
    const rest = hash.slice(LIVE_HASH_PREFIX.length);
    const [rawId, ...paramParts] = rest.split('&');
    const shareId = rawId?.trim() ?? '';
    if (!isValidShareId(shareId)) return null;

    let relayOverride: string | undefined;
    if (paramParts.length > 0) {
      const params = new URLSearchParams(paramParts.join('&'));
      const rawRelay = params.get('relay');
      const normalized = normalizeRelayUrl(rawRelay);
      if (normalized) relayOverride = normalized;
    }

    return relayOverride
      ? { kind: 'live', shareId, relayOverride }
      : { kind: 'live', shareId };
  }

  if (hash.startsWith(VIEW_HASH_PREFIX)) {
    const encoded = hash.slice(VIEW_HASH_PREFIX.length).trim();
    if (!encoded) return null;
    return { kind: 'snapshot', encoded };
  }

  return null;
}

export function buildLiveShareUrl(
  shareId: string,
  baseUrl: string,
  relayUrl?: string | null,
): string {
  const cleanBase = baseUrl.split('#')[0];
  const configured = getConfiguredRelayUrl();
  const normalizedRelay = normalizeRelayUrl(relayUrl);
  if (normalizedRelay && normalizedRelay !== configured) {
    return `${cleanBase}${LIVE_HASH_PREFIX}${encodeURIComponent(shareId)}&relay=${encodeURIComponent(normalizedRelay)}`;
  }
  return `${cleanBase}${LIVE_HASH_PREFIX}${encodeURIComponent(shareId)}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    void writer.write(copy);
    void writer.close();
    const buffer = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    void writer.write(copy);
    void writer.close();
    const buffer = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export async function encodeSessionSnapshot(
  session: Session,
  capturedAt: number = Date.now(),
): Promise<string> {
  const envelope = {
    v: 1,
    t: capturedAt,
    s: prepareSessionForShare(session),
  };
  const rawBytes = new TextEncoder().encode(JSON.stringify(envelope));
  const compressed = await compressDeflateRaw(rawBytes);
  if (compressed && compressed.length < rawBytes.length) {
    return `z1.${bytesToBase64Url(compressed)}`;
  }
  return `j1.${bytesToBase64Url(rawBytes)}`;
}

export async function buildSnapshotShareUrl(
  session: Session,
  baseUrl: string,
  capturedAt: number = Date.now(),
): Promise<string> {
  const cleanBase = baseUrl.split('#')[0];
  const encoded = await encodeSessionSnapshot(session, capturedAt);
  return `${cleanBase}${VIEW_HASH_PREFIX}${encoded}`;
}

export async function decodeSessionSnapshot(
  encoded: string,
): Promise<{ session: Session; capturedAt: number } | null> {
  const trimmed = encoded.trim();
  if (!trimmed) return null;

  try {
    let jsonBytes: Uint8Array | null = null;
    if (trimmed.startsWith('z1.')) {
      const compressed = base64UrlToBytes(trimmed.slice(3));
      jsonBytes = await decompressDeflateRaw(compressed);
    } else if (trimmed.startsWith('j1.')) {
      jsonBytes = base64UrlToBytes(trimmed.slice(3));
    } else {
      jsonBytes = base64UrlToBytes(trimmed);
    }
    if (!jsonBytes) return null;

    const parsed: unknown = JSON.parse(new TextDecoder().decode(jsonBytes));
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    const rawSession = 's' in obj ? obj.s : parsed;
    const session = normalizeSession(rawSession);
    if (!session) return null;
    const capturedAt = typeof obj.t === 'number' ? obj.t : Date.now();
    return { session, capturedAt };
  } catch {
    return null;
  }
}

export function loadLiveShares(): Record<string, LiveShareRecord> {
  try {
    const raw = window.localStorage.getItem(LIVE_SHARES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, LiveShareRecord> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const rec = value as Partial<LiveShareRecord>;
      const relayUrl = normalizeRelayUrl(rec.relayUrl);
      if (
        typeof rec.sessionId === 'string' &&
        typeof rec.shareId === 'string' &&
        isValidShareId(rec.shareId) &&
        typeof rec.writeSecret === 'string' &&
        rec.writeSecret.length >= 16 &&
        relayUrl
      ) {
        result[key] = {
          sessionId: rec.sessionId,
          shareId: rec.shareId,
          writeSecret: rec.writeSecret,
          relayUrl,
          createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
          lastSyncedAt:
            typeof rec.lastSyncedAt === 'number' ? rec.lastSyncedAt : Date.now(),
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveLiveShares(records: Record<string, LiveShareRecord>): void {
  try {
    window.localStorage.setItem(LIVE_SHARES_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export async function publishLiveSession(params: {
  relayUrl: string;
  shareId: string;
  writeSecret: string;
  session: Session;
  keepalive?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<PublishLiveResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  const endpoint = `${params.relayUrl.replace(/\/+$/, '')}/sessions/${encodeURIComponent(params.shareId)}`;
  const body = JSON.stringify({
    session: prepareSessionForShare(params.session),
  });
  const canKeepalive =
    Boolean(params.keepalive) &&
    new TextEncoder().encode(body).byteLength <= MAX_KEEPALIVE_BODY_BYTES;

  try {
    const response = await fetchFn(endpoint, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.writeSecret}`,
      },
      body,
      ...(canKeepalive ? { keepalive: true } : {}),
    });

    if (!response.ok) {
      let message = `Sync failed (${response.status})`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // Ignore JSON parse error
      }
      const parsedRetry = parseRetryAfterSeconds(response.headers.get('Retry-After'));
      const retryAfterSeconds =
        response.status === 429 ? (parsedRetry ?? 2) : parsedRetry;
      return {
        ok: false,
        status: response.status,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        error: message,
      };
    }

    const data = (await response.json()) as {
      shareId?: string;
      updatedAt?: number;
      revision?: number;
      viewers?: number;
    };

    return {
      ok: true,
      shareId: data.shareId ?? params.shareId,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      revision: typeof data.revision === 'number' ? data.revision : 1,
      viewers: typeof data.viewers === 'number' ? data.viewers : 0,
    };
  } catch {
    return {
      ok: false,
      error: 'Could not reach the live share server. Check your connection.',
    };
  }
}

export async function stopLiveSession(params: {
  relayUrl: string;
  shareId: string;
  writeSecret: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  const fetchFn = params.fetchImpl ?? fetch;
  const endpoint = `${params.relayUrl.replace(/\/+$/, '')}/sessions/${encodeURIComponent(params.shareId)}`;

  try {
    const response = await fetchFn(endpoint, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${params.writeSecret}`,
      },
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

export async function fetchLiveSession(params: {
  relayUrl: string;
  shareId: string;
  fetchImpl?: typeof fetch;
}): Promise<FetchLiveResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  const endpoint = `${params.relayUrl.replace(/\/+$/, '')}/sessions/${encodeURIComponent(params.shareId)}`;

  try {
    const response = await fetchFn(endpoint, {
      method: 'GET',
      cache: 'no-store',
    });

    if (response.status === 404) {
      return {
        ok: false,
        notFound: true,
        error: 'This live session link has ended or expired.',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: `Could not load live session (${response.status}).`,
      };
    }

    const body = (await response.json()) as {
      shareId?: string;
      updatedAt?: number;
      revision?: number;
      viewers?: number;
      session?: unknown;
    };

    const session = normalizeSession(body.session);
    if (!session) {
      return { ok: false, error: 'Live session data is invalid.' };
    }

    return {
      ok: true,
      data: {
        shareId: body.shareId ?? params.shareId,
        session,
        updatedAt: typeof body.updatedAt === 'number' ? body.updatedAt : Date.now(),
        revision: typeof body.revision === 'number' ? body.revision : 1,
        viewers: typeof body.viewers === 'number' ? body.viewers : 0,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to connect to the live session server.',
    };
  }
}

export interface SubscribeLiveOptions {
  relayUrl: string;
  shareId: string;
  onSnapshot: (data: LiveSnapshotData) => void;
  onViewers: (viewers: number) => void;
  onStatus: (status: LiveConnectionStatus) => void;
  onEnded: (reason: LiveEndedReason) => void;
}

/**
 * Subscribes a spectator to a live shared session.
 * Fetches the initial snapshot via HTTP GET for fast paint, then upgrades to
 * a WebSocket stream with automatic reconnect, visibility refresh, and polling fallback.
 */
export function subscribeToLiveSession(
  options: SubscribeLiveOptions,
): () => void {
  let closed = false;
  let ended = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let pollTimer: number | null = null;
  let consecutiveWsFailures = 0;
  let latestRevision = -1;

  const emitSnapshot = (data: LiveSnapshotData) => {
    if (data.revision < latestRevision) return;
    latestRevision = data.revision;
    options.onSnapshot(data);
  };

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const stopAll = () => {
    closed = true;
    clearTimers();
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
      ws = null;
    }
  };

  const pullSnapshot = async (silent = false) => {
    if (closed || ended) return;
    const res = await fetchLiveSession({
      relayUrl: options.relayUrl,
      shareId: options.shareId,
    });
    if (closed || ended) return;
    if (res.ok) {
      emitSnapshot(res.data);
    } else if (res.notFound) {
      ended = true;
      stopAll();
      options.onEnded('not_found');
    } else if (!silent) {
      options.onStatus('error');
    }
  };

  const startPollingFallback = () => {
    if (closed || ended || pollTimer !== null) return;
    options.onStatus('polling');
    pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullSnapshot(true);
      }
    }, 5000);
  };

  const scheduleReconnect = () => {
    if (closed || ended) return;
    if (consecutiveWsFailures >= 3) {
      startPollingFallback();
    }
    const delayMs = Math.min(15000, 1000 * Math.pow(2, Math.min(consecutiveWsFailures, 4)));
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connectWs();
    }, delayMs);
  };

  const connectWs = () => {
    if (closed || ended || typeof WebSocket === 'undefined') {
      startPollingFallback();
      return;
    }

    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore
      }
      ws = null;
    }

    let opened = false;
    try {
      const socket = new WebSocket(toWebSocketUrl(options.relayUrl, options.shareId));
      ws = socket;

      socket.onopen = () => {
        if (closed || ended) return;
        opened = true;
        consecutiveWsFailures = 0;
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
        options.onStatus('live');
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            try {
              socket.send('ping');
            } catch {
              // Ignore ping errors
            }
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        if (closed || ended || typeof event.data !== 'string') return;
        if (event.data === 'pong') return;
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            shareId?: string;
            updatedAt?: number;
            revision?: number;
            viewers?: number;
            session?: unknown;
            reason?: LiveEndedReason;
          };

          if (msg.type === 'snapshot') {
            const session = normalizeSession(msg.session);
            if (!session) return;
            emitSnapshot({
              shareId: msg.shareId ?? options.shareId,
              session,
              updatedAt: typeof msg.updatedAt === 'number' ? msg.updatedAt : Date.now(),
              revision: typeof msg.revision === 'number' ? msg.revision : 1,
              viewers: typeof msg.viewers === 'number' ? msg.viewers : 0,
            });
            options.onStatus('live');
          } else if (msg.type === 'viewers' && typeof msg.viewers === 'number') {
            options.onViewers(msg.viewers);
          } else if (msg.type === 'ended') {
            ended = true;
            stopAll();
            options.onEnded(msg.reason ?? 'stopped');
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closed || ended) return;
        if (!opened) {
          consecutiveWsFailures += 1;
        }
        if (pollTimer === null) {
          options.onStatus('reconnecting');
        }
        scheduleReconnect();
      };

      socket.onerror = () => {
        // Handled by onclose
      };
    } catch {
      consecutiveWsFailures += 1;
      scheduleReconnect();
    }
  };

  const handleResume = () => {
    if (closed || ended) return;
    if (document.visibilityState === 'visible') {
      void pullSnapshot(true);
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connectWs();
      }
    }
  };

  options.onStatus('connecting');
  void pullSnapshot(false);
  connectWs();

  document.addEventListener('visibilitychange', handleResume);
  window.addEventListener('online', handleResume);

  return () => {
    document.removeEventListener('visibilitychange', handleResume);
    window.removeEventListener('online', handleResume);
    stopAll();
  };
}
