import { describe, expect, it } from 'vitest';
import {
  adjustLiveGames,
  awardTennisPoint,
  createInitialLiveScore,
  formatLivePointLabel,
  getLivePointStatusLabel,
  normalizeLiveScore,
  resetLivePoints,
  setLivePointDirect,
  stepDownTennisPoint,
  toggleLiveNoAd,
  undoLiveScore,
} from './scoring';
import {
  completePausedMatch,
  createSession,
  finishSession,
  pauseCourtMatch,
  resumePausedMatch,
  updateCourtLiveScore,
} from './session';
import {
  collectKnownPlayerNames,
  filterPlayerSuggestions,
  rememberPlayerNames,
} from './storage';

describe('Live tennis scoring (0, 15, 30, 40, AD)', () => {
  it('progresses points 0 -> 15 -> 30 -> 40 -> game with standard deuce/advantage', () => {
    let s = createInitialLiveScore(false);
    s = awardTennisPoint(s, 'teamA'); // 15-0
    expect([s.pointsA, s.pointsB]).toEqual(['15', '0']);
    s = awardTennisPoint(s, 'teamA'); // 30-0
    expect([s.pointsA, s.pointsB]).toEqual(['30', '0']);
    s = awardTennisPoint(s, 'teamA'); // 40-0
    expect([s.pointsA, s.pointsB]).toEqual(['40', '0']);

    // Team B catches up to Deuce (40-40)
    s = awardTennisPoint(s, 'teamB');
    s = awardTennisPoint(s, 'teamB');
    s = awardTennisPoint(s, 'teamB');
    expect([s.pointsA, s.pointsB]).toEqual(['40', '40']);
    expect(formatLivePointLabel(s)).toBe('Deuce (40–40)');

    // Team A takes Advantage, then Team B brings it back to Deuce
    s = awardTennisPoint(s, 'teamA');
    expect([s.pointsA, s.pointsB]).toEqual(['AD', '40']);
    s = awardTennisPoint(s, 'teamB');
    expect([s.pointsA, s.pointsB]).toEqual(['40', '40']);

    // Team B takes Advantage and wins the game
    s = awardTennisPoint(s, 'teamB');
    expect([s.pointsA, s.pointsB]).toEqual(['40', 'AD']);
    s = awardTennisPoint(s, 'teamB');
    expect(s.gamesA).toBe(0);
    expect(s.gamesB).toBe(1);
    expect([s.pointsA, s.pointsB]).toEqual(['0', '0']);

    // Undo steps back into the game at 40-AD
    s = undoLiveScore(s);
    expect(s.gamesB).toBe(0);
    expect([s.pointsA, s.pointsB]).toEqual(['40', 'AD']);
  });

  it('supports No-Ad sudden death at 40-40 and direct point setting', () => {
    let s = createInitialLiveScore(true);
    s = setLivePointDirect(s, 'teamA', '40');
    s = setLivePointDirect(s, 'teamB', '40');
    expect(formatLivePointLabel(s)).toBe('Deciding Pt (40–40)');

    s = awardTennisPoint(s, 'teamA');
    expect(s.gamesA).toBe(1);
    expect([s.pointsA, s.pointsB]).toEqual(['0', '0']);

    // Direct AD normalizes opponent to 40 and disables noAd
    s = setLivePointDirect(s, 'teamB', 'AD');
    expect([s.pointsA, s.pointsB]).toEqual(['40', 'AD']);
    expect(s.noAd).toBe(false);

    // Toggling noAd back on normalizes AD -> 40
    s = toggleLiveNoAd(s);
    expect(s.noAd).toBe(true);
    expect([s.pointsA, s.pointsB]).toEqual(['40', '40']);

    s = resetLivePoints(s);
    expect([s.pointsA, s.pointsB]).toEqual(['0', '0']);

    s = adjustLiveGames(s, 'teamA', 2);
    expect(s.gamesA).toBe(3);

    // Step down points cleanly (AD -> 40 -> 30 -> 15 -> 0)
    s = setLivePointDirect(s, 'teamA', 'AD');
    s = stepDownTennisPoint(s, 'teamA');
    expect(s.pointsA).toBe('40');
    s = stepDownTennisPoint(s, 'teamA');
    expect(s.pointsA).toBe('30');
    s = stepDownTennisPoint(s, 'teamA');
    expect(s.pointsA).toBe('15');
    s = stepDownTennisPoint(s, 'teamA');
    expect(s.pointsA).toBe('0');
  });

  it('normalizes missing or partial live scores and formats team-aware status labels', () => {
    expect(normalizeLiveScore(undefined)).toEqual({
      gamesA: 0,
      gamesB: 0,
      pointsA: '0',
      pointsB: '0',
      noAd: false,
      history: [],
    });

    expect(
      normalizeLiveScore({
        gamesA: -2,
        gamesB: 3.9,
        pointsA: 'AD',
        pointsB: 'invalid' as unknown as '0',
        noAd: true,
      }),
    ).toEqual({
      gamesA: 0,
      gamesB: 3,
      pointsA: '40',
      pointsB: '0',
      noAd: true,
      history: [],
    });

    const normal = setLivePointDirect(createInitialLiveScore(false), 'teamA', '30');
    expect(getLivePointStatusLabel(normal)).toBeNull();

    const deuce = setLivePointDirect(
      setLivePointDirect(createInitialLiveScore(false), 'teamA', '40'),
      'teamB',
      '40',
    );
    expect(getLivePointStatusLabel(deuce)).toBe('Deuce');
    expect(getLivePointStatusLabel({ ...deuce, noAd: true })).toBe('Deciding Point');

    const advA = setLivePointDirect(createInitialLiveScore(false), 'teamA', 'AD');
    expect(getLivePointStatusLabel(advA, { teamA: 'Alice & Bob' })).toBe(
      'Adv Alice & Bob',
    );
    expect(formatLivePointLabel(advA, { teamA: 'Alice & Bob' })).toBe(
      'Adv Alice & Bob',
    );
  });
});

describe('Temporary scores on unfinished / paused matches', () => {
  it('pauses an unfinished match with its temporary score and resumes or completes it cleanly', () => {
    let session = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob'],
      },
      { autoAssign: true, seed: 42 },
    );

    const courtId = session.courts[0].id;
    session = updateCourtLiveScore(session, courtId, (sc) =>
      setLivePointDirect(adjustLiveGames(sc, 'teamA', 2), 'teamA', '30'),
    );
    session = updateCourtLiveScore(session, courtId, (sc) =>
      setLivePointDirect(adjustLiveGames(sc, 'teamB', 1), 'teamB', '15'),
    );

    // Pause match mid-game
    session = pauseCourtMatch(session, courtId, 5000);
    expect(session.courts[0].currentMatch).toBeNull();
    expect(session.pausedMatches).toHaveLength(1);
    expect(session.pausedMatches![0].liveScore.gamesA).toBe(2);
    expect(session.pausedMatches![0].liveScore.pointsA).toBe('30');
    expect(session.pausedMatches![0].liveScore.pointsB).toBe('15');

    // Resume back on Court 1 preserving exact temporary score
    const pausedId = session.pausedMatches![0].id;
    session = resumePausedMatch(session, pausedId, courtId);
    expect(session.pausedMatches).toHaveLength(0);
    expect(session.courts[0].currentMatch?.liveScore?.gamesA).toBe(2);
    expect(session.courts[0].currentMatch?.liveScore?.pointsA).toBe('30');

    // Finishing the session while a court has a temporary score preserves it in pausedMatches
    const finished = finishSession(session, 9000);
    expect(finished.pausedMatches).toHaveLength(1);
    expect(finished.pausedMatches![0].liveScore.gamesA).toBe(2);

    // Can also record a paused match directly into history as unfinished with partial points
    const recorded = completePausedMatch(finished, finished.pausedMatches![0].id, {
      now: 9500,
    });
    expect(recorded.pausedMatches).toHaveLength(0);
    expect(recorded.matchHistory).toHaveLength(1);
    expect(recorded.matchHistory[0].score).toEqual({ teamA: 2, teamB: 1 });
    expect(recorded.matchHistory[0].partialPoints).toEqual({
      teamA: '30',
      teamB: '15',
    });
    expect(recorded.matchHistory[0].unfinished).toBe(true);
  });
});

describe('Player name suggestions from previous sessions', () => {
  it('deduplicates, ranks prefix matches first, and excludes players already in roster', () => {
    const known = rememberPlayerNames(
      ['Alice', 'Sam', 'Alex', 'Maya', 'Samantha'],
      ['bob', 'ALICE'],
    );
    expect(known[0]).toBe('bob');
    expect(known[1]).toBe('ALICE');
    expect(known.filter((n) => n.toLowerCase() === 'alice')).toHaveLength(1);

    const archived = createSession({
      mode: 'singles',
      partnerMode: 'random',
      courtFlow: 'independent',
      courtNames: ['Court 1'],
      playerNames: ['Zara', 'Sam'],
    });
    const merged = collectKnownPlayerNames(known, [archived]);
    expect(merged).toContain('Zara');

    const matches = filterPlayerSuggestions(merged, 'sa', ['Sam']);
    expect(matches).toEqual(['Samantha']);

    const alMatches = filterPlayerSuggestions(merged, 'al', []);
    expect(alMatches).toEqual(['ALICE', 'Alex']);
  });
});
