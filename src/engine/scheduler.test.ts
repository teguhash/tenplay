import { describe, expect, it } from 'vitest';
import {
  addCourt,
  addFixedPair,
  addPlayer,
  assignAllOpenCourts,
  assignCourt,
  completeMatch,
  createSession,
  finishSession,
  removeCourt,
  reopenSession,
  rerollCourt,
  reshuffleUpcoming,
  setCourtFlow,
  startNextRound,
  swapPlayerInMatch,
  togglePlayerStatus,
  undoLastMatch,
} from './session';
import {
  computePairRankings,
  computePlayerRankings,
  computePlayerStats,
  getFairnessSummary,
} from './stats';
import {
  getMatchSignature,
  makeSeededRng,
  previewUpcomingMatches,
  previewUpcomingRounds,
} from './scheduler';

describe('Tenplay scheduling & fairness engine', () => {
  it('equalizes games played in singles across 5 players over 20 matches', () => {
    const rng = makeSeededRng(101);
    let session = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['Alice', 'Bob', 'Cara', 'Dan', 'Eli'],
      },
      { rng },
    );

    for (let i = 0; i < 20; i++) {
      session = assignCourt(session, session.courts[0].id, { rng });
      expect(session.courts[0].currentMatch).not.toBeNull();
      session = completeMatch(session, session.courts[0].id);
    }

    const fairness = getFairnessSummary(session);
    expect(fairness.minGames).toBe(8);
    expect(fairness.maxGames).toBe(8);
    expect(fairness.spread).toBe(0);
  });

  it('equalizes games and minimizes repeat partners in randomized doubles across 6 players', () => {
    const rng = makeSeededRng(202);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
      },
      { rng },
    );

    for (let i = 0; i < 15; i++) {
      session = assignCourt(session, session.courts[0].id, { rng });
      expect(session.courts[0].currentMatch).not.toBeNull();
      session = completeMatch(session, session.courts[0].id, {
        score: { teamA: 6, teamB: 4 },
      });
    }

    const fairness = getFairnessSummary(session);
    expect(fairness.minGames).toBe(10);
    expect(fairness.maxGames).toBe(10);
    expect(fairness.spread).toBe(0);

    const stats = computePlayerStats(session);
    for (const p of session.players) {
      const counts = Object.values(stats[p.id].partnerCounts);
      expect(Math.max(...counts)).toBeLessThanOrEqual(3);
    }
  });

  it('keeps fixed partners together and equalizes games across pairs', () => {
    const rng = makeSeededRng(303);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'fixed',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
      },
      { rng },
    );

    expect(session.pairs).toHaveLength(3);
    const pairSignatures = new Set(
      session.pairs.map((pair) => [...pair.playerIds].sort().join('+')),
    );

    for (let i = 0; i < 9; i++) {
      session = assignCourt(session, session.courts[0].id, { rng });
      const match = session.courts[0].currentMatch!;
      expect(pairSignatures.has([...match.teamA].sort().join('+'))).toBe(true);
      expect(pairSignatures.has([...match.teamB].sort().join('+'))).toBe(true);
      session = completeMatch(session, session.courts[0].id);
    }

    const fairness = getFairnessSummary(session);
    expect(fairness.minGames).toBe(6);
    expect(fairness.maxGames).toBe(6);
  });

  it('applies equal-rate baseline for latecomers added mid-session', () => {
    const rng = makeSeededRng(404);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['P1', 'P2', 'P3', 'P4'],
      },
      { rng },
    );

    for (let i = 0; i < 4; i++) {
      session = assignCourt(session, session.courts[0].id, { rng });
      session = completeMatch(session, session.courts[0].id);
    }

    session = addPlayer(session, 'Latecomer');
    const latecomer = session.players.find((p) => p.name === 'Latecomer')!;
    expect(latecomer.schedulingOffset).toBe(4);

    for (let i = 0; i < 5; i++) {
      session = assignCourt(session, session.courts[0].id, { rng });
      session = completeMatch(session, session.courts[0].id);
    }

    const stats = computePlayerStats(session);
    expect(stats[latecomer.id].gamesPlayed).toBe(4);
    expect(stats[latecomer.id].effectiveGames).toBe(8);
    expect(getFairnessSummary(session).effectiveSpread).toBe(0);
  });

  it('supports adding courts during play and prevents overlapping player assignments', () => {
    const rng = makeSeededRng(505);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'],
      },
      { rng, autoAssign: true },
    );

    expect(session.courts).toHaveLength(1);
    expect(session.courts[0].currentMatch).not.toBeNull();

    session = addCourt(session);
    expect(session.courts).toHaveLength(2);
    session = assignCourt(session, session.courts[1].id, { rng });
    expect(session.courts[1].currentMatch).not.toBeNull();

    const c1 = session.courts[0].currentMatch!;
    const c2 = session.courts[1].currentMatch!;
    const allAssigned = [...c1.teamA, ...c1.teamB, ...c2.teamA, ...c2.teamB];
    expect(new Set(allAssigned).size).toBe(8);

    const unchanged = removeCourt(session, session.courts[1].id);
    expect(unchanged.courts).toHaveLength(2);

    session = completeMatch(session, session.courts[1].id);
    session = removeCourt(session, session.courts[1].id);
    expect(session.courts).toHaveLength(1);
  });

  it('enforces synchronized rounds when courtFlow is synchronized and allows switching to independent', () => {
    const rng = makeSeededRng(606);
    let session = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'synchronized',
        autoAssignNext: false,
        courtNames: ['Court 1', 'Court 2'],
        playerNames: ['A', 'B', 'C', 'D', 'E', 'F'],
      },
      { rng, autoAssign: true },
    );

    expect(session.currentRound).toBe(1);
    expect(session.courts[0].currentMatch?.roundNumber).toBe(1);
    expect(session.courts[1].currentMatch?.roundNumber).toBe(1);

    session = completeMatch(session, session.courts[0].id);
    expect(session.courts[0].currentMatch).toBeNull();
    expect(session.courts[0].completedRoundNumber).toBe(1);

    const blocked = assignCourt(session, session.courts[0].id, { rng });
    expect(blocked.courts[0].currentMatch).toBeNull();

    session = completeMatch(session, session.courts[1].id);
    session = startNextRound(session, { rng });
    expect(session.currentRound).toBe(2);
    expect(session.courts[0].currentMatch?.roundNumber).toBe(2);
    expect(session.courts[1].currentMatch?.roundNumber).toBe(2);

    session = setCourtFlow(session, 'independent');
    session = completeMatch(session, session.courts[0].id);
    session = assignCourt(session, session.courts[0].id, { rng });
    expect(session.courts[0].currentMatch).not.toBeNull();
  });

  it('supports pause/resume, reroll, manual swap, fixed pair addition, and undo', () => {
    const rng = makeSeededRng(707);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['P1', 'P2', 'P3', 'P4', 'P5'],
      },
      { rng, autoAssign: true },
    );

    const initialMatch = session.courts[0].currentMatch!;
    const initialSig = getMatchSignature(initialMatch.teamA, initialMatch.teamB);

    session = rerollCourt(session, session.courts[0].id, { rng });
    const rerolled = session.courts[0].currentMatch!;
    expect(getMatchSignature(rerolled.teamA, rerolled.teamB)).not.toBe(initialSig);

    const stats = computePlayerStats(session);
    const benchPlayer = session.players.find((p) => !stats[p.id].isOnCourt)!;
    const outPlayer = rerolled.teamA[0];
    session = swapPlayerInMatch(session, session.courts[0].id, outPlayer, benchPlayer.id);
    expect(session.courts[0].currentMatch!.teamA).toContain(benchPlayer.id);
    expect(session.courts[0].currentMatch!.teamA).not.toContain(outPlayer);

    session = togglePlayerStatus(session, outPlayer);
    expect(session.players.find((p) => p.id === outPlayer)?.status).toBe('paused');

    session = completeMatch(session, session.courts[0].id, {
      score: { teamA: 6, teamB: 3 },
    });
    const afterWin = computePlayerStats(session);
    expect(afterWin[benchPlayer.id].wins).toBe(1);
    expect(afterWin[benchPlayer.id].gamesPlayed).toBe(1);

    session = undoLastMatch(session);
    expect(session.matchHistory).toHaveLength(0);
    expect(computePlayerStats(session)[benchPlayer.id].gamesPlayed).toBe(0);

    session = assignAllOpenCourts(session, { rng });
    const nextMatch = session.courts[0].currentMatch!;
    expect([...nextMatch.teamA, ...nextMatch.teamB]).not.toContain(outPlayer);

    let fixedSession = createSession({
      mode: 'doubles',
      partnerMode: 'fixed',
      courtFlow: 'independent',
      courtNames: ['Court 1'],
      playerNames: ['A1', 'A2', 'B1', 'B2'],
    });
    fixedSession = addFixedPair(fixedSession, 'C1', 'C2');
    expect(fixedSession.players).toHaveLength(6);
    expect(fixedSession.pairs).toHaveLength(3);
  });

  it('previews upcoming matches deterministically and auto-assigns the exact previewed match on completion', () => {
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: true,
        courtNames: ['Court 1'],
        playerNames: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
      },
      { autoAssign: true, seed: 12345 },
    );

    const preview = previewUpcomingMatches(session, 4);
    expect(preview).toHaveLength(4);

    // Completing Court 1 with autoAssignNext=true should immediately deal Up Next #1
    const expectedNextSig = getMatchSignature(preview[0].teamA, preview[0].teamB);
    session = completeMatch(session, session.courts[0].id, {
      score: { teamA: 6, teamB: 2 },
    });

    const actualNext = session.courts[0].currentMatch!;
    expect(actualNext).not.toBeNull();
    expect(getMatchSignature(actualNext.teamA, actualNext.teamB)).toBe(
      expectedNextSig,
    );

    // Reshuffling upcoming changes the scheduleSeed without disturbing the active court
    const beforeSeed = session.scheduleSeed;
    session = reshuffleUpcoming(session);
    expect(session.scheduleSeed).not.toBe(beforeSeed);
    expect(session.courts[0].currentMatch?.id).toBe(actualNext.id);
  });

  it('previews upcoming synchronized rounds accurately and auto-starts next round when last court finishes', () => {
    let session = createSession(
      {
        mode: 'singles',
        partnerMode: 'random',
        courtFlow: 'synchronized',
        autoAssignNext: true,
        courtNames: ['Court 1', 'Court 2'],
        playerNames: ['A', 'B', 'C', 'D', 'E'],
      },
      { autoAssign: true, seed: 777 },
    );

    const upcomingRounds = previewUpcomingRounds(session, 3);
    expect(upcomingRounds).toHaveLength(3);
    expect(upcomingRounds[0].roundNumber).toBe(2);
    expect(upcomingRounds[0].matches).toHaveLength(2);
    expect(upcomingRounds[0].restingPlayerIds).toHaveLength(1);

    const expectedRound2Sigs = upcomingRounds[0].matches
      .map((m) => getMatchSignature(m.teamA, m.teamB))
      .sort();

    // Finish Court 1 -> waits for Court 2
    session = completeMatch(session, session.courts[0].id);
    expect(session.currentRound).toBe(1);
    expect(session.courts[0].currentMatch).toBeNull();

    // Finish Court 2 -> auto-starts Round 2 matching the preview!
    session = completeMatch(session, session.courts[1].id);
    expect(session.currentRound).toBe(2);
    const actualRound2Sigs = session.courts
      .map((c) => getMatchSignature(c.currentMatch!.teamA, c.currentMatch!.teamB))
      .sort();
    expect(actualRound2Sigs).toEqual(expectedRound2Sigs);
  });

  it('finishes a session and computes tie-aware rankings, point diff, and fixed-pair standings', () => {
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'fixed',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
      },
      { seed: 888 },
    );

    const [pA1, pA2, pB1, pB2, pC1, pC2] = session.players;

    // Manually simulate 3 completed matches with known outcomes
    session = {
      ...session,
      matchHistory: [
        {
          id: 'm1',
          sequence: 1,
          courtId: session.courts[0].id,
          courtName: 'Court 1',
          mode: 'doubles',
          teamA: [pA1.id, pA2.id],
          teamB: [pB1.id, pB2.id],
          score: { teamA: 6, teamB: 2 },
          winner: 'teamA',
          startedAt: 1000,
          completedAt: 2000,
        },
        {
          id: 'm2',
          sequence: 2,
          courtId: session.courts[0].id,
          courtName: 'Court 1',
          mode: 'doubles',
          teamA: [pA1.id, pA2.id],
          teamB: [pC1.id, pC2.id],
          score: { teamA: 6, teamB: 4 },
          winner: 'teamA',
          startedAt: 3000,
          completedAt: 4000,
        },
        {
          id: 'm3',
          sequence: 3,
          courtId: session.courts[0].id,
          courtName: 'Court 1',
          mode: 'doubles',
          teamA: [pB1.id, pB2.id],
          teamB: [pC1.id, pC2.id],
          score: { teamA: 6, teamB: 3 },
          winner: 'teamA',
          startedAt: 5000,
          completedAt: 6000,
        },
      ],
    };

    session = finishSession(session, 9000);
    expect(session.status).toBe('finished');
    expect(session.finishedAt).toBe(9000);

    const pairRankings = computePairRankings(session);
    expect(pairRankings).toHaveLength(3);
    expect(pairRankings[0].label).toBe('A1 & A2');
    expect(pairRankings[0].rank).toBe(1);
    expect(pairRankings[0].wins).toBe(2);
    expect(pairRankings[0].pointDiff).toBe(6); // +4 and +2

    expect(pairRankings[1].label).toBe('B1 & B2');
    expect(pairRankings[1].rank).toBe(2);
    expect(pairRankings[1].wins).toBe(1);
    expect(pairRankings[1].pointDiff).toBe(-1); // -4 and +3

    expect(pairRankings[2].label).toBe('C1 & C2');
    expect(pairRankings[2].rank).toBe(3);
    expect(pairRankings[2].wins).toBe(0);

    // Individual rankings should give co-#1 to A1 and A2
    const playerRankings = computePlayerRankings(session);
    expect(playerRankings[0].rank).toBe(1);
    expect(playerRankings[1].rank).toBe(1);
    expect(playerRankings[2].rank).toBe(3);

    // Reopening returns session to active
    const reopened = reopenSession(session);
    expect(reopened.status).toBe('active');
    expect(reopened.finishedAt).toBeUndefined();
  });
});
