import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeMatch,
  createSession,
  pauseCourtMatch,
  updateCourtLiveScore,
} from './session';
import {
  adjustLiveGames,
  awardTennisPoint,
  setLivePointDirect,
  toggleLiveNoAd,
} from './scoring';
import {
  buildLiveShareUrl,
  buildSnapshotShareUrl,
  computeLiveSyncDelayMs,
  createLiveSyncPacerState,
  decodeSessionSnapshot,
  encodeSessionSnapshot,
  fetchLiveSession,
  generateShareId,
  generateWriteSecret,
  isValidShareId,
  LIVE_SYNC_BURST_ALLOWANCE,
  LIVE_SYNC_DEBOUNCE_MS,
  LIVE_SYNC_MAX_WRITES_PER_WINDOW,
  LIVE_SYNC_PACED_INTERVAL_MS,
  LIVE_SYNC_RATE_WINDOW_MS,
  loadLiveShares,
  normalizeRelayUrl,
  parseRetryAfterSeconds,
  parseSpectatorHash,
  prepareSessionForShare,
  publishLiveSession,
  recordLiveSyncCooldown,
  recordLiveSyncWrite,
  saveLiveShares,
  stopLiveSession,
  subscribeToLiveSession,
  toWebSocketUrl,
  type LiveSnapshotData,
} from './liveShare';

function makeSampleSession() {
  let s = createSession(
    {
      name: 'Friday Night Doubles',
      sessionType: 'sparring',
      clubs: [
        { id: 'club_a', name: 'North Club' },
        { id: 'club_b', name: 'South Club' },
      ],
      mode: 'doubles',
      partnerMode: 'random',
      courtFlow: 'independent',
      courtNames: ['Court 1', 'Court 2'],
      playerNames: ['Alice', 'Bob', 'Cara', 'Dan', 'Eve', 'Frank', 'Grace', 'Hank'],
      playerClubIds: [
        'club_a',
        'club_a',
        'club_a',
        'club_a',
        'club_b',
        'club_b',
        'club_b',
        'club_b',
      ],
    },
    { now: 10_000, autoAssign: true, seed: 42 },
  );

  // Score a few live points on Court 1 so liveScore.history is populated
  const c1 = s.courts[0].id;
  s = updateCourtLiveScore(s, c1, (cur) => awardTennisPoint(cur, 'teamA'));
  s = updateCourtLiveScore(s, c1, (cur) => awardTennisPoint(cur, 'teamA'));
  s = updateCourtLiveScore(s, c1, (cur) => awardTennisPoint(cur, 'teamB'));

  // Complete a match on Court 2 so matchHistory is populated
  const c2 = s.courts[1].id;
  s = completeMatch(s, c2, {
    score: { teamA: 6, teamB: 4 },
    now: 25_000,
  });

  // Pause Court 1 to populate pausedMatches with live score history
  s = pauseCourtMatch(s, c1, 30_000);
  return s;
}

describe('liveShare URL and relay utilities', () => {
  it('validates and normalizes relay URLs safely', () => {
    expect(normalizeRelayUrl('https://tenplay-live.example.workers.dev/')).toBe(
      'https://tenplay-live.example.workers.dev',
    );
    expect(normalizeRelayUrl('  http://localhost:8787/// ')).toBe(
      'http://localhost:8787',
    );
    expect(normalizeRelayUrl('http://127.0.0.1:8787')).toBe(
      'http://127.0.0.1:8787',
    );
    // Reject non-HTTPS remote URLs and unsafe protocols
    expect(normalizeRelayUrl('http://evil.example.com')).toBeNull();
    expect(normalizeRelayUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeRelayUrl('not a url')).toBeNull();
    expect(normalizeRelayUrl('')).toBeNull();
  });

  it('converts HTTP/HTTPS relay URLs to WS/WSS spectator URLs', () => {
    expect(
      toWebSocketUrl('https://tenplay-live.example.workers.dev', 'abc12345'),
    ).toBe('wss://tenplay-live.example.workers.dev/sessions/abc12345/ws');
    expect(toWebSocketUrl('http://localhost:8787/', 'abc12345')).toBe(
      'ws://localhost:8787/sessions/abc12345/ws',
    );
  });

  it('generates valid share IDs and write secrets', () => {
    const id = generateShareId();
    const secret = generateWriteSecret();
    expect(isValidShareId(id)).toBe(true);
    expect(id).toHaveLength(8);
    expect(secret).toMatch(/^[0-9a-f]{48}$/);
  });

  it('parses and builds #live and #view hashes without interfering with #import', () => {
    const liveUrl = buildLiveShareUrl('k9m2p4q8', 'https://tenplay.app/#old');
    expect(liveUrl).toBe('https://tenplay.app/#live=k9m2p4q8');
    expect(parseSpectatorHash('#live=k9m2p4q8')).toEqual({
      kind: 'live',
      shareId: 'k9m2p4q8',
    });

    const withRelay = buildLiveShareUrl(
      'k9m2p4q8',
      'https://tenplay.app/',
      'https://tenplay-live.me.workers.dev',
    );
    expect(withRelay).toContain('#live=k9m2p4q8&relay=');
    expect(parseSpectatorHash(new URL(withRelay).hash)).toEqual({
      kind: 'live',
      shareId: 'k9m2p4q8',
      relayOverride: 'https://tenplay-live.me.workers.dev',
    });

    // Rejects unsafe relay overrides and invalid share IDs
    expect(parseSpectatorHash('#live=k9m2p4q8&relay=http://evil.com')).toEqual({
      kind: 'live',
      shareId: 'k9m2p4q8',
    });
    expect(parseSpectatorHash('#live=bad')).toBeNull();
    expect(parseSpectatorHash('#live=../etc/passwd')).toBeNull();
    expect(parseSpectatorHash('#import=abc')).toBeNull();
    expect(parseSpectatorHash('#view=z1.abc')).toEqual({
      kind: 'snapshot',
      encoded: 'z1.abc',
    });
  });
});

describe('snapshot compression and payload preparation', () => {
  it('strips liveScore.history while preserving current scores', () => {
    let s = makeSampleSession();
    const c2 = s.courts[1].id;
    s = updateCourtLiveScore(s, c2, (cur) => awardTennisPoint(cur, 'teamA'));

    const prepared = prepareSessionForShare(s);
    expect(prepared.courts[1].currentMatch?.liveScore?.pointsA).toBe('15');
    expect(prepared.courts[1].currentMatch?.liveScore?.history).toEqual([]);
    expect(prepared.pausedMatches?.[0]?.liveScore.pointsA).toBe('30');
    expect(prepared.pausedMatches?.[0]?.liveScore.pointsB).toBe('15');
    expect(prepared.pausedMatches?.[0]?.liveScore.history).toEqual([]);
  });

  it('round-trips a compressed #view snapshot link with sparring clubs and history', async () => {
    const s = makeSampleSession();
    const encoded = await encodeSessionSnapshot(s, 99_000);
    expect(encoded.startsWith('z1.') || encoded.startsWith('j1.')).toBe(true);

    const url = await buildSnapshotShareUrl(s, 'https://tenplay.app/', 99_000);
    const route = parseSpectatorHash(new URL(url).hash);
    expect(route?.kind).toBe('snapshot');
    if (!route || route.kind !== 'snapshot') return;

    const decoded = await decodeSessionSnapshot(route.encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.capturedAt).toBe(99_000);
    expect(decoded?.session.id).toBe(s.id);
    expect(decoded?.session.name).toBe('Friday Night Doubles');
    expect(decoded?.session.sessionType).toBe('sparring');
    expect(decoded?.session.clubs).toEqual(s.clubs);
    expect(decoded?.session.matchHistory).toHaveLength(1);
    expect(decoded?.session.pausedMatches).toHaveLength(1);
  });

  it('returns null for corrupted snapshot payloads', async () => {
    expect(await decodeSessionSnapshot('')).toBeNull();
    expect(await decodeSessionSnapshot('z1.!!!invalid!!!')).toBeNull();
    expect(await decodeSessionSnapshot('j1.e30')).toBeNull(); // "{}" is not a valid session
  });
});

describe('live share HTTP client and local storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('publishes, fetches, and stops a live session with bearer write secret', async () => {
    const s = makeSampleSession();
    let storedBody: string | null = null;
    let storedAuth: string | null = null;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);

      if (method === 'PUT' && url.endsWith('/sessions/k9m2p4q8')) {
        storedAuth = headers.get('Authorization');
        storedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            ok: true,
            shareId: 'k9m2p4q8',
            updatedAt: 55_000,
            revision: 1,
            viewers: 3,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'GET' && url.endsWith('/sessions/k9m2p4q8')) {
        if (!storedBody) {
          return new Response(JSON.stringify({ error: 'Not found' }), {
            status: 404,
          });
        }
        const { session } = JSON.parse(storedBody) as { session: unknown };
        return new Response(
          JSON.stringify({
            shareId: 'k9m2p4q8',
            updatedAt: 55_000,
            revision: 1,
            viewers: 3,
            session,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'DELETE' && url.endsWith('/sessions/k9m2p4q8')) {
        if (headers.get('Authorization') !== storedAuth) {
          return new Response(JSON.stringify({ error: 'Forbidden' }), {
            status: 403,
          });
        }
        storedBody = null;
        return new Response(JSON.stringify({ ok: true, deleted: true }), {
          status: 200,
        });
      }

      return new Response('Not Found', { status: 404 });
    };

    const secret = generateWriteSecret();
    const pub = await publishLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      writeSecret: secret,
      session: s,
      fetchImpl: mockFetch,
    });
    expect(pub).toEqual({
      ok: true,
      shareId: 'k9m2p4q8',
      updatedAt: 55_000,
      revision: 1,
      viewers: 3,
    });
    expect(storedAuth).toBe(`Bearer ${secret}`);

    const fetched = await fetchLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      fetchImpl: mockFetch,
    });
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(fetched.data.session.id).toBe(s.id);
      expect(fetched.data.viewers).toBe(3);
    }

    // Wrong secret fails to stop
    const wrongStop = await stopLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      writeSecret: '0'.repeat(48),
      fetchImpl: mockFetch,
    });
    expect(wrongStop).toBe(false);

    // Correct secret stops and clears room
    const stopped = await stopLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      writeSecret: secret,
      fetchImpl: mockFetch,
    });
    expect(stopped).toBe(true);

    const afterStop = await fetchLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      fetchImpl: mockFetch,
    });
    expect(afterStop.ok).toBe(false);
    if (!afterStop.ok) {
      expect(afterStop.notFound).toBe(true);
    }
  });

  it('saves and loads valid live share records from localStorage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });

    const record = {
      sessionId: 'sess_1',
      shareId: 'k9m2p4q8',
      writeSecret: 'a'.repeat(32),
      relayUrl: 'https://tenplay-live.example.workers.dev',
      createdAt: 1000,
      lastSyncedAt: 2000,
    };

    saveLiveShares({ sess_1: record });
    expect(loadLiveShares()).toEqual({ sess_1: record });
  });
});

describe('shared Up Next forecast', () => {
  it('attaches the host forecast and keeps it stable across device clocks', async () => {
    const { createSession, assignCourt } = await import('./session');
    const { previewUpcomingMatches, makeSeededRng } = await import('./scheduler');
    const { prepareSessionForShare: prep } = await import('./liveShare');
    let s = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['C1', 'C2'],
        playerNames: Array.from({ length: 11 }, (_, i) => `P${i}`),
      },
      { rng: makeSeededRng(7) },
    );
    s = assignCourt(s, s.courts[0].id, { now: 1_000_000 });
    s = assignCourt(s, s.courts[1].id, { now: 1_000_500 });

    const shared = prep(s).sharedUpcoming;
    expect(shared?.matches).toEqual(previewUpcomingMatches(s, 4));

    // A spectator whose clock lags the host must still forecast the same order
    const spy = vi.spyOn(Date, 'now').mockReturnValue(0);
    try {
      expect(previewUpcomingMatches(s, 4)).toEqual(shared?.matches);
    } finally {
      spy.mockRestore();
    }

    // Re-sharing replaces, rather than nests, a stale forecast
    expect(prep({ ...s, sharedUpcoming: { matches: [], rounds: [] } }).sharedUpcoming)
      .toEqual(shared);
  });
});

describe('live score sync integrity and ordering', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('syncs games, current-game points, and noAd cleanly and supports keepalive', async () => {
    let s = makeSampleSession();
    const c2 = s.courts[1].id;
    s = updateCourtLiveScore(s, c2, (cur) => adjustLiveGames(cur, 'teamA', 2));
    s = updateCourtLiveScore(s, c2, (cur) => adjustLiveGames(cur, 'teamB', 1));
    s = updateCourtLiveScore(s, c2, (cur) => setLivePointDirect(cur, 'teamA', '40'));
    s = updateCourtLiveScore(s, c2, (cur) => setLivePointDirect(cur, 'teamB', '40'));
    s = updateCourtLiveScore(s, c2, toggleLiveNoAd);

    let storedBody = '';
    let receivedKeepalive: boolean | undefined;
    const mockFetch: typeof fetch = async (_input, init) => {
      if (init?.method === 'PUT') {
        storedBody = String(init.body ?? '');
        receivedKeepalive = init.keepalive;
        return new Response(
          JSON.stringify({
            ok: true,
            shareId: 'k9m2p4q8',
            updatedAt: 70_000,
            revision: 2,
            viewers: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const { session } = JSON.parse(storedBody) as { session: unknown };
      return new Response(
        JSON.stringify({
          shareId: 'k9m2p4q8',
          updatedAt: 70_000,
          revision: 2,
          viewers: 1,
          session,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const pub = await publishLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      writeSecret: generateWriteSecret(),
      session: s,
      keepalive: true,
      fetchImpl: mockFetch,
    });
    expect(pub.ok).toBe(true);
    expect(receivedKeepalive).toBe(true);

    const fetched = await fetchLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      fetchImpl: mockFetch,
    });
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;
    expect(fetched.data.session.courts[1].currentMatch?.liveScore).toEqual({
      gamesA: 2,
      gamesB: 1,
      pointsA: '40',
      pointsB: '40',
      noAd: true,
      history: [],
    });
  });

  it('ignores stale HTTP snapshots that arrive after a newer WebSocket score revision', async () => {
    let baseSession = makeSampleSession();
    const c2 = baseSession.courts[1].id;
    const rev1Session = updateCourtLiveScore(baseSession, c2, (cur) =>
      awardTennisPoint(cur, 'teamA'),
    ); // 15 - 0
    const rev2Session = updateCourtLiveScore(rev1Session, c2, (cur) =>
      awardTennisPoint(cur, 'teamA'),
    ); // 30 - 0

    let resolveSlowHttp!: (res: Response) => void;
    const slowHttpPromise = new Promise<Response>((resolve) => {
      resolveSlowHttp = resolve;
    });

    const mockFetch: typeof fetch = () => slowHttpPromise;

    class FakeWebSocket {
      static OPEN = 1;
      static CLOSED = 3;
      static instance: FakeWebSocket | null = null;
      readyState = FakeWebSocket.OPEN;
      onopen: (() => void) | null = null;
      onmessage: ((event: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(_url: string) {
        FakeWebSocket.instance = this;
      }
      send() {}
      close() {
        this.readyState = FakeWebSocket.CLOSED;
      }
    }

    vi.stubGlobal('fetch', mockFetch);
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    const received: LiveSnapshotData[] = [];
    const unsubscribe = subscribeToLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      onSnapshot: (data) => received.push(data),
      onViewers: () => {},
      onStatus: () => {},
      onEnded: () => {},
    });

    // WebSocket delivers revision 2 (30 - 0) first
    FakeWebSocket.instance?.onopen?.();
    FakeWebSocket.instance?.onmessage?.({
      data: JSON.stringify({
        type: 'snapshot',
        shareId: 'k9m2p4q8',
        updatedAt: 20_000,
        revision: 2,
        viewers: 2,
        session: prepareSessionForShare(rev2Session),
      }),
    });

    // Slower initial HTTP GET resolves afterwards with stale revision 1 (15 - 0)
    resolveSlowHttp(
      new Response(
        JSON.stringify({
          shareId: 'k9m2p4q8',
          updatedAt: 10_000,
          revision: 1,
          viewers: 1,
          session: prepareSessionForShare(rev1Session),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await new Promise((r) => setTimeout(r, 0));

    unsubscribe();

    expect(received).toHaveLength(1);
    expect(received[0].revision).toBe(2);
    expect(received[0].session.courts[1].currentMatch?.liveScore?.pointsA).toBe('30');
  });

  it('adaptively paces sustained writes below the worker rate limit and honors 429 Retry-After', async () => {
    const pacer = createLiveSyncPacerState();
    const t0 = 100_000;

    // Initial burst stays snappy at 300ms
    for (let i = 0; i < LIVE_SYNC_BURST_ALLOWANCE; i++) {
      expect(computeLiveSyncDelayMs(pacer, t0 + i * 400)).toBe(LIVE_SYNC_DEBOUNCE_MS);
      recordLiveSyncWrite(pacer, t0 + i * 400);
    }

    // Once burst allowance is used, sustained taps are paced to 2_000ms from last write
    const lastBurstWrite = t0 + (LIVE_SYNC_BURST_ALLOWANCE - 1) * 400;
    expect(computeLiveSyncDelayMs(pacer, lastBurstWrite + 500)).toBe(
      LIVE_SYNC_PACED_INTERVAL_MS - 500,
    );

    // Approaching the 60s window cap holds until the oldest write ages out
    for (let i = LIVE_SYNC_BURST_ALLOWANCE; i < LIVE_SYNC_MAX_WRITES_PER_WINDOW; i++) {
      recordLiveSyncWrite(pacer, t0 + i * 2_000);
    }
    const checkTime = t0 + 52_000;
    expect(computeLiveSyncDelayMs(pacer, checkTime)).toBe(
      t0 + LIVE_SYNC_RATE_WINDOW_MS - checkTime,
    );

    // After the 60s window passes, old writes prune and fast 300ms debounce returns
    expect(computeLiveSyncDelayMs(pacer, t0 + 120_000)).toBe(LIVE_SYNC_DEBOUNCE_MS);

    // Server Retry-After cooldown overrides debounce and clamps bounds
    expect(recordLiveSyncCooldown(pacer, 7, t0 + 120_000)).toBe(7_000);
    expect(computeLiveSyncDelayMs(pacer, t0 + 122_000)).toBe(5_000);
    expect(parseRetryAfterSeconds('12')).toBe(12);
    expect(parseRetryAfterSeconds('999')).toBe(60);
    expect(parseRetryAfterSeconds('invalid')).toBeUndefined();

    // publishLiveSession extracts Retry-After on HTTP 429 and defaults to 2s if missing
    const s = makeSampleSession();
    const withHeader = await publishLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      writeSecret: generateWriteSecret(),
      session: s,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: 'Too many updates.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        }),
    });
    expect(withHeader).toEqual({
      ok: false,
      status: 429,
      retryAfterSeconds: 5,
      error: 'Too many updates.',
    });

    const withoutHeader = await publishLiveSession({
      relayUrl: 'https://tenplay-live.example.workers.dev',
      shareId: 'k9m2p4q8',
      writeSecret: generateWriteSecret(),
      session: s,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: 'Too many updates.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    expect(withoutHeader).toEqual({
      ok: false,
      status: 429,
      retryAfterSeconds: 2,
      error: 'Too many updates.',
    });
  });
});
