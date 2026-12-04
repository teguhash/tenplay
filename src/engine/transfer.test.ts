import { describe, expect, it } from 'vitest';
import {
  completeMatch,
  createSession,
  finishSession,
  renameSession,
} from './session';
import { formatSessionSummary } from './export';
import {
  mergeArchivedSessions,
  normalizeSession,
  removeArchivedSession,
  upsertArchivedSession,
} from './storage';
import {
  buildSessionShareUrl,
  decodeSessionFromShareHash,
  encodeSessionToShareHash,
  formatExportFilename,
  parseImportJson,
  serializeBackupExport,
  serializeSessionExport,
} from './transfer';

describe('Tenplay past sessions archive & import/export', () => {
  it('upserts, deduplicates, sorts newest-first, and removes archived sessions', () => {
    let s1 = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob'],
      },
      { now: 1000, autoAssign: true, seed: 10 },
    );
    s1 = completeMatch(s1, s1.courts[0].id, {
      score: { teamA: 6, teamB: 4 },
      now: 2000,
    });
    s1 = finishSession(s1, 3000);

    let s2 = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['P1', 'P2', 'P3', 'P4'],
      },
      { now: 4000, autoAssign: true, seed: 20 },
    );
    s2 = completeMatch(s2, s2.courts[0].id, { now: 5000 });
    s2 = finishSession(s2, 6000);

    let archive = upsertArchivedSession([], s1);
    archive = upsertArchivedSession(archive, s2);
    expect(archive).toHaveLength(2);
    expect(archive[0].id).toBe(s2.id); // newest first
    expect(archive[1].id).toBe(s1.id);

    // Updating s1 keeps unique count at 2
    const updatedS1 = { ...s1, finishedAt: 9000 };
    archive = upsertArchivedSession(archive, updatedS1);
    expect(archive).toHaveLength(2);
    expect(archive[0].id).toBe(s1.id);

    archive = removeArchivedSession(archive, s2.id);
    expect(archive).toHaveLength(1);
    expect(archive[0].id).toBe(s1.id);
  });

  it('round-trips single session and full backup JSON exports and merges cleanly', () => {
    let s1 = createSession(
      {
        mode: 'doubles',
        partnerMode: 'fixed',
        courtFlow: 'synchronized',
        courtNames: ['Court 1'],
        playerNames: ['A1', 'A2', 'B1', 'B2'],
      },
      { now: 1000, autoAssign: true, seed: 30 },
    );
    s1 = completeMatch(s1, s1.courts[0].id, {
      score: { teamA: 6, teamB: 3 },
      now: 2000,
    });

    const singleJson = serializeSessionExport(s1, 2500);
    const parsedSingle = parseImportJson(singleJson);
    expect(parsedSingle.ok).toBe(true);
    if (parsedSingle.ok && parsedSingle.payload.kind === 'session') {
      expect(parsedSingle.payload.session.id).toBe(s1.id);
      expect(parsedSingle.payload.session.matchHistory).toHaveLength(1);
    }

    const s2 = finishSession(
      createSession(
        {
          mode: 'singles',
          partnerMode: 'random',
          courtFlow: 'independent',
          courtNames: ['Court 1'],
          playerNames: ['Rafa', 'Roger'],
        },
        { now: 5000, seed: 40 },
      ),
      6000,
    );

    const backupJson = serializeBackupExport([s1], [s2], 7000);
    const parsedBackup = parseImportJson(backupJson);
    expect(parsedBackup.ok).toBe(true);
    if (parsedBackup.ok && parsedBackup.payload.kind === 'backup') {
      expect(parsedBackup.payload.currentSession?.id).toBe(s1.id);
      expect(parsedBackup.payload.runningSessions.map((s) => s.id)).toEqual([s1.id]);
      expect(parsedBackup.payload.archive).toHaveLength(1);
      expect(parsedBackup.payload.archive[0].id).toBe(s2.id);
    }

    const { merged, addedCount } = mergeArchivedSessions([s2], [s2, finishSession(s1, 8000)]);
    expect(merged).toHaveLength(2);
    expect(addedCount).toBe(1);
  });

  it('rejects malformed or unrelated JSON imports cleanly', () => {
    expect(parseImportJson('').ok).toBe(false);
    expect(parseImportJson('{bad json').ok).toBe(false);
    expect(parseImportJson('{"hello":"world"}').ok).toBe(false);
    expect(
      parseImportJson(
        JSON.stringify({
          format: 'tenplay-export',
          version: 1,
          kind: 'session',
          session: { id: 'broken' },
        }),
      ).ok,
    ).toBe(false);
  });

  it('encodes and decodes shareable transfer links including Unicode player names', () => {
    let session = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'independent',
        courtNames: ['Court 🎾'],
        playerNames: ['Budi Santoso', 'José García'],
      },
      { now: 1000, autoAssign: true, seed: 55 },
    );
    session = completeMatch(session, session.courts[0].id, {
      score: { teamA: 7, teamB: 5 },
      now: 2000,
    });

    const hash = encodeSessionToShareHash(session);
    const url = buildSessionShareUrl(
      session,
      'https://teguhash.github.io/tenplay/#old-hash',
    );
    expect(url.startsWith('https://teguhash.github.io/tenplay/#import=')).toBe(
      true,
    );

    const decoded = decodeSessionFromShareHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.players.map((p) => p.name)).toEqual([
      'Budi Santoso',
      'José García',
    ]);
    expect(decoded?.courts[0].name).toBe('Court 🎾');
    expect(decoded?.matchHistory[0].score).toEqual({ teamA: 7, teamB: 5 });
  });

  it('preserves optional session names across creation, rename, summary export, and filenames', () => {
    let session = createSession({
      name: '  Sunday Morning Club  ',
      mode: 'singles',
      partnerMode: 'random',
      courtFlow: 'independent',
      courtNames: ['Court 1'],
      playerNames: ['Alice', 'Bob'],
    });
    expect(session.name).toBe('Sunday Morning Club');
    expect(formatSessionSummary(session)).toContain('Sunday Morning Club');
    expect(
      formatExportFilename(
        'tenplay-session',
        Date.UTC(2026, 11, 1),
        session.name,
      ),
    ).toBe('tenplay-session-sunday-morning-club-2026-12-01.json');

    session = renameSession(session, 'Tuesday Night Tennis');
    expect(session.name).toBe('Tuesday Night Tennis');

    const cleared = renameSession(session, '   ');
    expect(cleared.name).toBeUndefined();
  });

  it('carries sparring club data across JSON export, transfer links, summaries, and defaults legacy sessions to regular', () => {
    let sparring = createSession(
      {
        name: 'Inter-Club Cup',
        sessionType: 'sparring',
        clubs: [
          { id: 'club_a', name: 'Ace Club' },
          { id: 'club_b', name: 'Baseline TC' },
        ],
        mode: 'doubles',
        partnerMode: 'fixed',
        courtFlow: 'independent',
        courtNames: ['Court 1'],
        playerNames: ['A1', 'A2', 'B1', 'B2'],
        playerClubIds: ['club_a', 'club_a', 'club_b', 'club_b'],
      },
      { now: 1000, autoAssign: true, seed: 77 },
    );
    sparring = completeMatch(sparring, sparring.courts[0].id, {
      score: { teamA: 6, teamB: 4 },
      now: 2000,
    });

    // Summary includes club vs club headline
    const summary = formatSessionSummary(sparring);
    expect(summary).toContain('Ace Club 1 – 0 Baseline TC');
    expect(summary).toContain('Sparring');

    // JSON round-trip preserves clubs and player/pair clubIds
    const exportedJson = serializeSessionExport(sparring, 3000);
    const parsed = parseImportJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.payload.kind === 'session') {
      expect(parsed.payload.session.sessionType).toBe('sparring');
      expect(parsed.payload.session.clubs).toEqual([
        { id: 'club_a', name: 'Ace Club' },
        { id: 'club_b', name: 'Baseline TC' },
      ]);
      expect(parsed.payload.session.players.map((p) => p.clubId)).toEqual([
        'club_a',
        'club_a',
        'club_b',
        'club_b',
      ]);
      expect(parsed.payload.session.pairs.map((p) => p.clubId)).toEqual([
        'club_a',
        'club_b',
      ]);
    }

    // Transfer link round-trip preserves club data
    const hash = encodeSessionToShareHash(sparring);
    const decoded = decodeSessionFromShareHash(hash);
    expect(decoded?.sessionType).toBe('sparring');
    expect(decoded?.clubs?.[0].name).toBe('Ace Club');
    expect(decoded?.clubs?.[1].name).toBe('Baseline TC');

    // Older session without sessionType or clubs loads as Regular
    const legacyRaw = {
      version: 1,
      id: 's_legacy',
      createdAt: 1000,
      status: 'finished',
      mode: 'singles',
      partnerMode: 'random',
      courtFlow: 'independent',
      autoAssignNext: true,
      scheduleSeed: 123,
      currentRound: 0,
      players: [
        { id: 'p1', name: 'Alice', status: 'active', joinedAt: 1000, schedulingOffset: 0 },
        { id: 'p2', name: 'Bob', status: 'active', joinedAt: 1000, schedulingOffset: 0 },
      ],
      pairs: [],
      courts: [{ id: 'c1', name: 'Court 1', currentMatch: null }],
      matchHistory: [],
    };
    const normalizedLegacy = normalizeSession(legacyRaw);
    expect(normalizedLegacy).not.toBeNull();
    expect(normalizedLegacy?.sessionType).toBe('regular');
    expect(normalizedLegacy?.clubs).toBeUndefined();
  });
});
