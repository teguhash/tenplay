import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SetupConfig } from '../types';
import { completeMatch, createSession, finishSession } from './session';
import {
  collectKnownPlayerNames,
  getRunningSessions,
  loadLastSessionId,
  loadSessions,
  normalizeSession,
  pickInitialSessionId,
  removeSession,
  saveLastSessionId,
  saveSessions,
  upsertSession,
} from './storage';
import { parseImportJson, serializeBackupExport } from './transfer';

const LEGACY_KEY = 'tenplay.session.v1';
const SESSIONS_KEY = 'tenplay.sessions.v2';
const LAST_KEY = 'tenplay.lastSessionId';

class MemoryStorage {
  store = new Map<string, string>();
  failWrites = false;
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.store.set(key, String(value));
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('window', { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const singles = (names: string[]): SetupConfig => ({
  mode: 'singles',
  partnerMode: 'random',
  courtFlow: 'independent',
  courtNames: ['Court 1'],
  playerNames: names,
});

function makeSession(names: string[], now: number, seed: number): Session {
  return createSession(singles(names), { now, autoAssign: true, seed });
}

describe('multi-session storage', () => {
  it('migrates the legacy single session into the multi-session store without data loss', () => {
    let legacy = makeSession(['Alice', 'Bob', 'Cara'], 1000, 1);
    legacy = completeMatch(legacy, legacy.courts[0].id, {
      score: { teamA: 6, teamB: 3 },
      now: 2000,
    });
    storage.setItem(LEGACY_KEY, JSON.stringify(legacy));

    const loaded = loadSessions();

    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(legacy.id);
    expect(loaded[0].matchHistory).toHaveLength(1);
    expect(loaded[0].courts[0].currentMatch).toEqual(
      legacy.courts[0].currentMatch,
    );
    expect(storage.getItem(LEGACY_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(SESSIONS_KEY)!)).toHaveLength(1);
    expect(storage.getItem(LAST_KEY)).toBe(legacy.id);

    // Second load reads straight from the new store
    expect(loadSessions().map((s) => s.id)).toEqual([legacy.id]);
  });

  it('merges a leftover legacy session into an existing v2 store', () => {
    const existing = makeSession(['A', 'B'], 1000, 1);
    const legacy = makeSession(['C', 'D'], 2000, 2);
    saveSessions([existing]);
    saveLastSessionId(existing.id);
    storage.setItem(LEGACY_KEY, JSON.stringify(legacy));

    const loaded = loadSessions();

    expect(loaded.map((s) => s.id).sort()).toEqual(
      [existing.id, legacy.id].sort(),
    );
    expect(loadLastSessionId()).toBe(existing.id);
    expect(storage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('keeps the legacy key when the migrated store cannot be written', () => {
    const legacy = makeSession(['A', 'B'], 1000, 1);
    storage.setItem(LEGACY_KEY, JSON.stringify(legacy));
    storage.failWrites = true;

    const loaded = loadSessions();

    expect(loaded.map((s) => s.id)).toEqual([legacy.id]);
    expect(storage.getItem(LEGACY_KEY)).not.toBeNull();
  });

  it('drops a corrupt legacy session and ignores corrupt v2 data', () => {
    storage.setItem(LEGACY_KEY, '{not json');
    storage.setItem(SESSIONS_KEY, '"nope"');
    expect(loadSessions()).toEqual([]);
    expect(storage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('saves and reloads several running sessions with live state intact', () => {
    let s1 = makeSession(['A', 'B', 'C'], 1000, 1);
    s1 = completeMatch(s1, s1.courts[0].id, { now: 1500 });
    const s2 = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'synchronized',
        courtNames: ['Court 1', 'Court 2'],
        playerNames: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'],
      },
      { now: 2000, autoAssign: true, seed: 2 },
    );

    saveSessions([s1, s2]);
    saveLastSessionId(s2.id);

    const loaded = loadSessions();
    expect(loaded).toEqual([normalizeSession(s1), normalizeSession(s2)]);
    expect(loaded[0].matchHistory).toEqual(s1.matchHistory);
    expect(loaded[1].courts).toEqual(s2.courts);
    expect(loadLastSessionId()).toBe(s2.id);

    saveLastSessionId(null);
    expect(loadLastSessionId()).toBeNull();
  });

  it('upserts, removes, and lists running sessions newest first', () => {
    const s1 = makeSession(['A', 'B'], 1000, 1);
    const s2 = makeSession(['C', 'D'], 3000, 2);
    let list = upsertSession([], s1);
    list = upsertSession(list, s2);
    expect(list).toHaveLength(2);

    const renamed = { ...s1, name: 'Court 5 group' };
    list = upsertSession(list, renamed);
    expect(list).toHaveLength(2);
    expect(list[0].name).toBe('Court 5 group');

    const finished = finishSession(s2, 4000);
    list = upsertSession(list, finished);
    expect(getRunningSessions(list).map((s) => s.id)).toEqual([s1.id]);

    list = upsertSession(list, makeSession(['E', 'F'], 5000, 3));
    expect(getRunningSessions(list)[0].createdAt).toBe(5000);

    list = removeSession(list, s1.id);
    expect(list.some((s) => s.id === s1.id)).toBe(false);
  });

  it('opens the right session on startup', () => {
    const s1 = makeSession(['A', 'B'], 1000, 1);
    const s2 = makeSession(['C', 'D'], 2000, 2);

    expect(pickInitialSessionId([], null)).toBeNull();
    // One running session: go straight in, even without a remembered id
    expect(pickInitialSessionId([s1], null)).toBe(s1.id);
    expect(pickInitialSessionId([s1], 'missing')).toBe(s1.id);
    // Several running: show Home
    expect(pickInitialSessionId([s1, s2], s2.id)).toBeNull();
    // A finished session that was still open is reopened on its results
    const finished = finishSession(s2, 3000);
    expect(pickInitialSessionId([s1, finished], finished.id)).toBe(finished.id);
  });

  it('collects known player names from every open session', () => {
    const s1 = makeSession(['Alice', 'Bob'], 1000, 1);
    const s2 = makeSession(['Cara', 'alice'], 2000, 2);
    const names = collectKnownPlayerNames(['Dan'], [], [s1, s2]);
    expect(names.map((n) => n.toLowerCase()).sort()).toEqual(
      ['alice', 'bob', 'cara', 'dan'],
    );
  });
});

describe('backup import/export with multiple running sessions', () => {
  it('exports every running session and keeps currentSession for older apps', () => {
    const s1 = makeSession(['A', 'B'], 1000, 1);
    const s2 = makeSession(['C', 'D'], 2000, 2);

    const parsed = parseImportJson(serializeBackupExport([s1, s2], [], 3000));
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.payload.kind === 'backup') {
      expect(parsed.payload.runningSessions.map((s) => s.id)).toEqual([
        s1.id,
        s2.id,
      ]);
      expect(parsed.payload.currentSession?.id).toBe(s1.id);
    }
  });

  it('reads old backups that only have currentSession', () => {
    const s1 = makeSession(['A', 'B'], 1000, 1);
    const legacyBackup = JSON.stringify({
      format: 'tenplay-export',
      version: 1,
      exportedAt: 2000,
      kind: 'backup',
      currentSession: s1,
      archive: [],
    });

    const parsed = parseImportJson(legacyBackup);
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.payload.kind === 'backup') {
      expect(parsed.payload.runningSessions.map((s) => s.id)).toEqual([s1.id]);
    }
  });
});
