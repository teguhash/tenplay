import { describe, expect, it } from 'vitest';
import type { Session } from '../types';
import {
  assignCourt,
  completeMatch,
  createSession,
  rerollCourt,
  startNextRound,
} from './session';
import { computePlayerStats, getFairnessSummary } from './stats';
import { getGroupKey, getMatchSignature, makeSeededRng } from './scheduler';

const names = (n: number) => Array.from({ length: n }, (_, i) => `P${i + 1}`);

const groupOf = (session: Session, courtIndex: number) => {
  const m = session.courts[courtIndex].currentMatch!;
  return getGroupKey([...m.teamA, ...m.teamB]);
};

function playIndependent(playerCount: number, matches: number, seed: number) {
  const rng = makeSeededRng(seed);
  let session = createSession(
    {
      mode: 'doubles',
      partnerMode: 'random',
      courtFlow: 'independent',
      autoAssignNext: false,
      courtNames: ['Court 1'],
      playerNames: names(playerCount),
    },
    { rng },
  );
  const groups: string[] = [];
  for (let i = 0; i < matches; i++) {
    session = assignCourt(session, session.courts[0].id, { rng });
    groups.push(groupOf(session, 0));
    session = completeMatch(session, session.courts[0].id);
    const spread = getFairnessSummary(session).spread;
    expect(spread).toBeLessThanOrEqual(1);
  }
  return { session, groups };
}

describe('randomized doubles group variety', () => {
  it('does not alternate the same two groups with 8 players on 1 court', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { session, groups } = playIndependent(8, 12, seed);
      expect(getFairnessSummary(session).spread).toBe(0);
      // Old behavior produced exactly 2 distinct groups (A, B, A, B, ...).
      expect(new Set(groups).size).toBeGreaterThanOrEqual(8);
      // Never the same 4 twice in a row.
      for (let i = 1; i < groups.length; i++) {
        expect(groups[i]).not.toBe(groups[i - 1]);
      }
    }
  });

  it('mixes groups with 12 players on 1 court', () => {
    for (const seed of [11, 12, 13]) {
      const { session, groups } = playIndependent(12, 12, seed);
      expect(getFairnessSummary(session).spread).toBe(0);
      // Old behavior cycled 3 fixed groups.
      expect(new Set(groups).size).toBeGreaterThanOrEqual(10);
    }
  });

  it('mixes groups across courts in synchronized rounds (8 players, 2 courts)', () => {
    const rng = makeSeededRng(21);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'synchronized',
        autoAssignNext: false,
        courtNames: ['Court 1', 'Court 2'],
        playerNames: names(8),
      },
      { rng, autoAssign: true },
    );
    const groups: string[] = [];
    for (let round = 0; round < 6; round++) {
      groups.push(groupOf(session, 0), groupOf(session, 1));
      session = completeMatch(session, session.courts[0].id);
      session = completeMatch(session, session.courts[1].id);
      session = startNextRound(session, { rng });
    }
    expect(new Set(groups).size).toBeGreaterThanOrEqual(8);
  });
});

describe('reroll swaps players, not just the split', () => {
  function eightPlayersAfterTwoMatches() {
    const rng = makeSeededRng(31);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: names(8),
      },
      { rng },
    );
    for (let i = 0; i < 2; i++) {
      session = assignCourt(session, session.courts[0].id, { rng });
      session = completeMatch(session, session.courts[0].id);
    }
    // Everyone has played once: all 8 are tied.
    session = assignCourt(session, session.courts[0].id, { rng });
    return { session, rng };
  }

  it('brings in different players when idle players have equal games', () => {
    let { session, rng } = eightPlayersAfterTwoMatches();
    const seen = new Set([groupOf(session, 0)]);
    for (let i = 0; i < 5; i++) {
      const before = groupOf(session, 0);
      session = rerollCourt(session, session.courts[0].id, { rng });
      const after = groupOf(session, 0);
      expect(after).not.toBe(before);
      // Repeated rerolls never bounce back to an earlier set.
      expect(seen.has(after)).toBe(false);
      seen.add(after);
    }
  });

  it('keeps the same players (new split) when only they have the fewest games', () => {
    const rng = makeSeededRng(41);
    let session = createSession(
      {
        mode: 'doubles',
        partnerMode: 'random',
        courtFlow: 'independent',
        autoAssignNext: false,
        courtNames: ['Court 1'],
        playerNames: names(8),
      },
      { rng },
    );
    session = assignCourt(session, session.courts[0].id, { rng });
    session = completeMatch(session, session.courts[0].id);
    // The 4 players with 0 games are now on court; the 4 idle players have 1 game.
    session = assignCourt(session, session.courts[0].id, { rng });
    const match = session.courts[0].currentMatch!;
    const stats = computePlayerStats(session);
    for (const pid of [...match.teamA, ...match.teamB]) {
      expect(stats[pid].gamesPlayed).toBe(0);
    }

    const beforeGroup = groupOf(session, 0);
    const beforeSig = getMatchSignature(match.teamA, match.teamB);
    session = rerollCourt(session, session.courts[0].id, { rng });
    const after = session.courts[0].currentMatch!;
    expect(groupOf(session, 0)).toBe(beforeGroup);
    expect(getMatchSignature(after.teamA, after.teamB)).not.toBe(beforeSig);
  });
});
