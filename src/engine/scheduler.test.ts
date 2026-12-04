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
  pairPlayers,
  pauseCourtMatch,
  removeCourt,
  reopenSession,
  rerollCourt,
  reshuffleUpcoming,
  resumePausedMatch,
  setCourtFlow,
  startNextRound,
  swapPlayerInMatch,
  togglePlayerStatus,
  undoLastMatch,
} from './session';
import {
  computeClubStandings,
  computePairRankings,
  computePlayerRankings,
  computePlayerStats,
  formatSparringHeadline,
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

  describe('Sparring sessions (Club A vs Club B)', () => {
    it('keeps 6 vs 4 singles players strictly cross-club and balanced within each club across 2 courts', () => {
      const rng = makeSeededRng(901);
      let session = createSession(
        {
          sessionType: 'sparring',
          clubs: [
            { id: 'club_a', name: 'North TC' },
            { id: 'club_b', name: 'South TC' },
          ],
          mode: 'singles',
          partnerMode: 'random',
          courtFlow: 'synchronized',
          autoAssignNext: false,
          courtNames: ['Court 1', 'Court 2'],
          playerNames: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B1', 'B2', 'B3', 'B4'],
          playerClubIds: [
            'club_a', 'club_a', 'club_a', 'club_a', 'club_a', 'club_a',
            'club_b', 'club_b', 'club_b', 'club_b',
          ],
        },
        { rng },
      );

      const clubById = new Map(session.players.map((p) => [p.id, p.clubId]));

      // Play 12 synchronized rounds (24 matches total: 24 appearances per club)
      for (let round = 0; round < 12; round++) {
        session = startNextRound(session, { rng });
        for (const court of session.courts) {
          const m = court.currentMatch!;
          expect(m).not.toBeNull();
          expect(m.teamA.every((id) => clubById.get(id) === 'club_a')).toBe(true);
          expect(m.teamB.every((id) => clubById.get(id) === 'club_b')).toBe(true);
          session = completeMatch(session, court.id, {
            score: { teamA: 6, teamB: 4 },
          });
        }
      }

      // 24 appearances / 6 players in Club A = 4 each; 24 / 4 players in Club B = 6 each
      const fairnessA = getFairnessSummary(session, 'club_a');
      const fairnessB = getFairnessSummary(session, 'club_b');
      expect(fairnessA.minGames).toBe(4);
      expect(fairnessA.maxGames).toBe(4);
      expect(fairnessA.spread).toBe(0);
      expect(fairnessB.minGames).toBe(6);
      expect(fairnessB.maxGames).toBe(6);
      expect(fairnessB.spread).toBe(0);
    });

    it('never mixes clubs for partners or opponents in randomized doubles (uneven clubs, 2 courts)', () => {
      const rng = makeSeededRng(902);
      let session = createSession(
        {
          sessionType: 'sparring',
          clubs: [
            { id: 'club_a', name: 'Club A' },
            { id: 'club_b', name: 'Club B' },
          ],
          mode: 'doubles',
          partnerMode: 'random',
          courtFlow: 'independent',
          autoAssignNext: false,
          courtNames: ['Court 1', 'Court 2'],
          playerNames: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B1', 'B2', 'B3', 'B4'],
          playerClubIds: [
            'club_a', 'club_a', 'club_a', 'club_a', 'club_a', 'club_a',
            'club_b', 'club_b', 'club_b', 'club_b',
          ],
        },
        { rng },
      );

      const clubById = new Map(session.players.map((p) => [p.id, p.clubId]));

      for (let step = 0; step < 15; step++) {
        session = assignAllOpenCourts(session, { rng });
        expect(session.courts[0].currentMatch).not.toBeNull();
        expect(session.courts[1].currentMatch).not.toBeNull();

        for (const court of session.courts) {
          const m = court.currentMatch!;
          expect(m.teamA).toHaveLength(2);
          expect(m.teamB).toHaveLength(2);
          expect(m.teamA.every((id) => clubById.get(id) === 'club_a')).toBe(true);
          expect(m.teamB.every((id) => clubById.get(id) === 'club_b')).toBe(true);
        }

        // Complete one court at a time in independent mode
        session = completeMatch(session, session.courts[step % 2].id, {
          score: step % 3 === 0 ? { teamA: 6, teamB: 3 } : { teamA: 4, teamB: 6 },
        });
      }

      // Finish remaining active court
      for (const court of session.courts) {
        if (court.currentMatch) {
          session = completeMatch(session, court.id);
        }
      }

      // Verify full history never mixed clubs
      for (const m of session.matchHistory) {
        expect(m.teamA.every((id) => clubById.get(id) === 'club_a')).toBe(true);
        expect(m.teamB.every((id) => clubById.get(id) === 'club_b')).toBe(true);
      }

      const fairnessA = getFairnessSummary(session, 'club_a');
      const fairnessB = getFairnessSummary(session, 'club_b');
      expect(fairnessA.spread).toBeLessThanOrEqual(1);
      expect(fairnessB.spread).toBeLessThanOrEqual(1);
      expect(fairnessB.minGames).toBeGreaterThan(fairnessA.maxGames);
    });

    it('keeps fixed doubles pairs within each club and blocks cross-club pairing', () => {
      const rng = makeSeededRng(903);
      let session = createSession(
        {
          sessionType: 'sparring',
          clubs: [
            { id: 'club_a', name: 'Eagles' },
            { id: 'club_b', name: 'Hawks' },
          ],
          mode: 'doubles',
          partnerMode: 'fixed',
          courtFlow: 'independent',
          autoAssignNext: false,
          courtNames: ['Court 1'],
          // Interleaved club players without explicit pairIndices should still pair within club
          playerNames: ['A1', 'B1', 'A2', 'B2', 'A3', 'A4', 'B3', 'B4'],
          playerClubIds: [
            'club_a', 'club_b', 'club_a', 'club_b',
            'club_a', 'club_a', 'club_b', 'club_b',
          ],
        },
        { rng },
      );

      expect(session.pairs).toHaveLength(4);
      const clubById = new Map(session.players.map((p) => [p.id, p.clubId]));
      for (const pair of session.pairs) {
        expect(clubById.get(pair.playerIds[0])).toBe(clubById.get(pair.playerIds[1]));
        expect(pair.clubId).toBe(clubById.get(pair.playerIds[0]));
      }

      // Adding unpaired players from opposite clubs cannot be paired together
      session = addPlayer(session, 'A5', 1000, 'club_a');
      session = addPlayer(session, 'B5', 1000, 'club_b');
      const a5 = session.players.find((p) => p.name === 'A5')!;
      const b5 = session.players.find((p) => p.name === 'B5')!;
      const blockedPair = pairPlayers(session, a5.id, b5.id);
      expect(blockedPair.pairs).toHaveLength(4);

      // Adding a same-club fixed pair works and tags clubId
      session = addFixedPair(session, 'B6', 'B7', 2000, 'club_b');
      expect(session.pairs).toHaveLength(5);
      expect(session.pairs[4].clubId).toBe('club_b');

      const updatedClubById = new Map(session.players.map((p) => [p.id, p.clubId]));

      // Run 8 matches and verify every match is Eagles pair vs Hawks pair
      for (let i = 0; i < 8; i++) {
        session = assignCourt(session, session.courts[0].id, { rng });
        const m = session.courts[0].currentMatch!;
        expect(m.teamA.every((id) => updatedClubById.get(id) === 'club_a')).toBe(true);
        expect(m.teamB.every((id) => updatedClubById.get(id) === 'club_b')).toBe(true);
        session = completeMatch(session, session.courts[0].id);
      }
    });

    it('enforces club constraints across mid-session add, swap, reroll, pause/resume, and previews', () => {
      let session = createSession(
        {
          sessionType: 'sparring',
          clubs: [
            { id: 'club_a', name: 'Club A' },
            { id: 'club_b', name: 'Club B' },
          ],
          mode: 'singles',
          partnerMode: 'random',
          courtFlow: 'independent',
          autoAssignNext: false,
          courtNames: ['Court 1'],
          playerNames: ['A1', 'A2', 'A3', 'B1', 'B2'],
          playerClubIds: ['club_a', 'club_a', 'club_a', 'club_b', 'club_b'],
        },
        { autoAssign: true, seed: 4242 },
      );

      // Play 6 matches so Club A averages 2 games each and Club B averages 3 games each
      for (let i = 0; i < 6; i++) {
        if (!session.courts[0].currentMatch) {
          session = assignCourt(session, session.courts[0].id);
        }
        session = completeMatch(session, session.courts[0].id, {
          score: i < 4 ? { teamA: 6, teamB: 4 } : { teamA: 3, teamB: 6 },
        });
      }

      // Latecomer offset is scoped per club
      session = addPlayer(session, 'A4', 5000, 'club_a');
      session = addPlayer(session, 'B3', 5000, 'club_b');
      const a4 = session.players.find((p) => p.name === 'A4')!;
      const b3 = session.players.find((p) => p.name === 'B3')!;
      expect(a4.clubId).toBe('club_a');
      expect(b3.clubId).toBe('club_b');
      expect(a4.schedulingOffset).toBe(2);
      expect(b3.schedulingOffset).toBe(3);

      // Assign court and test swap constraint
      session = assignCourt(session, session.courts[0].id);
      const match = session.courts[0].currentMatch!;
      const playerA = match.teamA[0];
      const playerB = match.teamB[0];
      const stats = computePlayerStats(session);
      const idleA = session.players.find(
        (p) => p.clubId === 'club_a' && !stats[p.id].isOnCourt,
      )!;
      const idleB = session.players.find(
        (p) => p.clubId === 'club_b' && !stats[p.id].isOnCourt,
      )!;

      // Cross-club swap (bench or opposite side) must be blocked
      const crossBenchSwap = swapPlayerInMatch(
        session,
        session.courts[0].id,
        playerA,
        idleB.id,
      );
      expect(crossBenchSwap.courts[0].currentMatch!.teamA).toEqual([playerA]);

      const crossSideSwap = swapPlayerInMatch(
        session,
        session.courts[0].id,
        playerA,
        playerB,
      );
      expect(crossSideSwap.courts[0].currentMatch!.teamA).toEqual([playerA]);

      // Same-club swap succeeds
      session = swapPlayerInMatch(session, session.courts[0].id, playerA, idleA.id);
      expect(session.courts[0].currentMatch!.teamA).toEqual([idleA.id]);

      // Reroll stays cross-club and changes lineup
      const beforeRerollSig = getMatchSignature(
        session.courts[0].currentMatch!.teamA,
        session.courts[0].currentMatch!.teamB,
      );
      session = rerollCourt(session, session.courts[0].id);
      const afterReroll = session.courts[0].currentMatch!;
      const clubById = new Map(session.players.map((p) => [p.id, p.clubId]));
      expect(clubById.get(afterReroll.teamA[0])).toBe('club_a');
      expect(clubById.get(afterReroll.teamB[0])).toBe('club_b');
      expect(getMatchSignature(afterReroll.teamA, afterReroll.teamB)).not.toBe(
        beforeRerollSig,
      );

      // Pause & resume preserves club teams
      session = pauseCourtMatch(session, session.courts[0].id);
      expect(session.pausedMatches).toHaveLength(1);
      session = resumePausedMatch(session, session.pausedMatches![0].id);
      expect(clubById.get(session.courts[0].currentMatch!.teamA[0])).toBe('club_a');
      expect(clubById.get(session.courts[0].currentMatch!.teamB[0])).toBe('club_b');

      // Upcoming previews strictly keep Club A vs Club B
      const upcoming = previewUpcomingMatches(session, 4);
      expect(upcoming).toHaveLength(4);
      for (const item of upcoming) {
        expect(item.teamA.every((id) => clubById.get(id) === 'club_a')).toBe(true);
        expect(item.teamB.every((id) => clubById.get(id) === 'club_b')).toBe(true);
      }

      const syncSession = setCourtFlow(session, 'synchronized');
      const rounds = previewUpcomingRounds(syncSession, 2);
      expect(rounds).toHaveLength(2);
      for (const round of rounds) {
        for (const item of round.matches) {
          expect(item.teamA.every((id) => clubById.get(id) === 'club_a')).toBe(true);
          expect(item.teamB.every((id) => clubById.get(id) === 'club_b')).toBe(true);
        }
      }

      // Club standings & per-club filtered rankings
      const clubStandings = computeClubStandings(session)!;
      expect(clubStandings[0].matchesWon).toBe(4);
      expect(clubStandings[1].matchesWon).toBe(2);
      expect(clubStandings[0].gamesFor).toBe(30); // 4*6 + 2*3
      expect(clubStandings[1].gamesFor).toBe(28); // 4*4 + 2*6
      expect(clubStandings[0].gamesDiff).toBe(2);
      expect(clubStandings[1].gamesDiff).toBe(-2);
      expect(formatSparringHeadline(session)).toBe('Club A 4 – 2 Club B');

      const clubARankings = computePlayerRankings(session, 'club_a');
      const clubBRankings = computePlayerRankings(session, 'club_b');
      expect(clubARankings.every((r) => r.clubId === 'club_a')).toBe(true);
      expect(clubBRankings.every((r) => r.clubId === 'club_b')).toBe(true);
      expect(clubARankings[0].rank).toBe(1);
      expect(clubBRankings[0].rank).toBe(1);
    });
  });
});
