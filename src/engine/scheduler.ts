import type {
  ActiveMatch,
  CompletedMatch,
  FixedPair,
  MatchMode,
  PlayerStats,
  Session,
  UpcomingMatchPreview,
  UpcomingRoundPreview,
} from '../types';
import { computePlayerStats, getCourtMode } from './stats';

export type Rng = () => number;

export interface MatchProposal {
  courtId: string;
  mode: MatchMode;
  teamA: string[];
  teamB: string[];
}

export function makeSeededRng(seed: number): Rng {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function hashSeed(baseSeed: number, step: number): number {
  let h = (baseSeed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function getNextMatchStep(session: Session): number {
  const activeCount = session.courts.filter((c) => c.currentMatch !== null).length;
  return session.matchHistory.length + activeCount + 1;
}

export function getMatchSignature(teamA: string[], teamB: string[]): string {
  const sideA = [...teamA].sort().join('+');
  const sideB = [...teamB].sort().join('+');
  return [sideA, sideB].sort().join(' vs ');
}

function shuffleWithRng<T>(items: T[], rng: Rng): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Order-independent key for a set of players (e.g. the 4 players of a doubles match). */
export function getGroupKey(playerIds: string[]): string {
  return [...playerIds].sort().join('|');
}

/** Per prior shared match (as partners or opponents) between two players in a group. */
const GROUP_REPEAT_PENALTY = 50;
/** Per player who also played the most recently completed match. */
const BACK_TO_BACK_PENALTY = 20;
/** A group the court was already rerolled away from. */
const REROLLED_GROUP_PENALTY = 10000;
/** The group currently on the court being rerolled (worse than any rerolled-away group). */
const CURRENT_GROUP_PENALTY = 20000;
/** Upper bound on candidate groups scored per selection. */
const MAX_GROUP_CANDIDATES = 3000;

function sharedMatchCount(
  a: string,
  b: string,
  stats: Record<string, PlayerStats>,
): number {
  return (stats[a]?.partnerCounts[b] ?? 0) + (stats[a]?.opponentCounts[b] ?? 0);
}

function groupRepeatCost(
  group: string[],
  stats: Record<string, PlayerStats>,
): number {
  let cost = 0;
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) {
      cost += sharedMatchCount(group[i], group[j], stats) * GROUP_REPEAT_PENALTY;
    }
  }
  return cost;
}

/** n choose k, or Infinity once it exceeds MAX_GROUP_CANDIDATES. */
function boundedBinomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i++) {
    result = (result * (n - k + i)) / i;
    if (result > MAX_GROUP_CANDIDATES) return Infinity;
  }
  return Math.round(result);
}

function allCombinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const walk = (start: number) => {
    if (pick.length === k) {
      out.push([...pick]);
      return;
    }
    for (let i = start; i <= items.length - (k - pick.length); i++) {
      pick.push(items[i]);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return out;
}

/**
 * Selects `count` players for randomized doubles.
 *
 * Hard rule (fairness): players with the fewest effectiveGames always play.
 * Remaining slots are filled from the next tied tier by scoring every candidate
 * group (or a random sample when there are too many) on:
 * - how often members already shared a match (variety: avoids recycling the same 4)
 * - members who played the most recent match (soft rest preference)
 * - reroll avoidance (current / previously rerolled-away groups)
 * - a tiny random jitter
 */
function selectVariedDoublesPlayers(
  candidateIds: string[],
  count: number,
  stats: Record<string, PlayerStats>,
  rng: Rng,
  lastSequence: number,
  avoid?: { currentGroupKey?: string; rerolledGroupKeys?: Set<string> },
): string[] {
  if (candidateIds.length < count) {
    return [];
  }

  const decorated = candidateIds
    .map((id) => ({
      id,
      effectiveGames: stats[id]?.effectiveGames ?? 0,
      tie: rng(),
    }))
    .sort((a, b) =>
      a.effectiveGames !== b.effectiveGames
        ? a.effectiveGames - b.effectiveGames
        : a.tie - b.tie,
    );

  const cutoff = decorated[count - 1].effectiveGames;
  const mandatory = decorated
    .filter((d) => d.effectiveGames < cutoff)
    .map((d) => d.id);
  const tier = decorated
    .filter((d) => d.effectiveGames === cutoff)
    .map((d) => d.id);
  const slots = count - mandatory.length;

  if (tier.length === slots) {
    return [...mandatory, ...tier];
  }

  let candidates: string[][];
  if (boundedBinomial(tier.length, slots) <= MAX_GROUP_CANDIDATES) {
    candidates = allCombinations(tier, slots);
  } else {
    candidates = [];
    for (let i = 0; i < MAX_GROUP_CANDIDATES; i++) {
      candidates.push(shuffleWithRng(tier, rng).slice(0, slots));
    }
  }

  const playedLast = (id: string) =>
    lastSequence > 0 && (stats[id]?.lastPlayedSeq ?? 0) === lastSequence;

  let best: string[] = [];
  let bestScore = Infinity;
  for (const subset of candidates) {
    const group = [...mandatory, ...subset];
    let score = groupRepeatCost(group, stats);
    for (const id of subset) {
      if (playedLast(id)) score += BACK_TO_BACK_PENALTY;
    }
    if (avoid?.currentGroupKey || avoid?.rerolledGroupKeys) {
      const key = getGroupKey(group);
      if (key === avoid.currentGroupKey) score += CURRENT_GROUP_PENALTY;
      else if (avoid.rerolledGroupKeys?.has(key)) score += REROLLED_GROUP_PENALTY;
    }
    score += rng() * 0.01;
    if (score < bestScore) {
      bestScore = score;
      best = group;
    }
  }

  return best;
}

function getLastSequence(session: Session): number {
  return session.matchHistory.reduce((m, item) => Math.max(m, item.sequence), 0);
}

function scoreDoublesSplit(
  teamA: [string, string],
  teamB: [string, string],
  stats: Record<string, PlayerStats>,
  rng: Rng,
): number {
  const [a1, a2] = teamA;
  const [b1, b2] = teamB;
  const stA1 = stats[a1];
  const stA2 = stats[a2];
  const stB1 = stats[b1];
  const stB2 = stats[b2];

  let penalty = 0;

  // Heavy penalty for repeating partners
  penalty += (stA1?.partnerCounts[a2] ?? 0) * 100;
  penalty += (stB1?.partnerCounts[b2] ?? 0) * 100;

  // Extra penalty for back-to-back identical partners
  if (stA1?.lastPartnerId === a2 || stA2?.lastPartnerId === a1) {
    penalty += 60;
  }
  if (stB1?.lastPartnerId === b2 || stB2?.lastPartnerId === b1) {
    penalty += 60;
  }

  // Moderate penalty for repeating opponents
  for (const a of teamA) {
    for (const b of teamB) {
      penalty += (stats[a]?.opponentCounts[b] ?? 0) * 15;
      if (stats[a]?.lastOpponentIds.includes(b)) {
        penalty += 8;
      }
    }
  }

  // Tiny random jitter to break exact ties
  return penalty + rng() * 0.01;
}

function bestDoublesSplitForFour(
  four: [string, string, string, string],
  stats: Record<string, PlayerStats>,
  rng: Rng,
  excludeSignature?: string,
): { teamA: [string, string]; teamB: [string, string]; score: number } {
  const [a, b, c, d] = four;
  const splits: Array<{ teamA: [string, string]; teamB: [string, string] }> = [
    { teamA: [a, b], teamB: [c, d] },
    { teamA: [a, c], teamB: [b, d] },
    { teamA: [a, d], teamB: [b, c] },
  ];

  const scored = splits.map((s) => {
    const sig = getMatchSignature(s.teamA, s.teamB);
    const excludePenalty = excludeSignature && sig === excludeSignature ? 10000 : 0;
    return {
      ...s,
      score: scoreDoublesSplit(s.teamA, s.teamB, stats, rng) + excludePenalty,
    };
  });

  scored.sort((x, y) => x.score - y.score);
  return scored[0];
}

function scoreSinglesMatch(
  p1: string,
  p2: string,
  stats: Record<string, PlayerStats>,
  rng: Rng,
  excludeSignature?: string,
): number {
  let penalty = 0;
  penalty += (stats[p1]?.opponentCounts[p2] ?? 0) * 40;
  if (stats[p1]?.lastOpponentIds.includes(p2)) {
    penalty += 50;
  }
  if (excludeSignature && getMatchSignature([p1], [p2]) === excludeSignature) {
    penalty += 10000;
  }
  return penalty + rng() * 0.01;
}

function getEligibleIdlePlayers(
  session: Session,
  stats: Record<string, PlayerStats>,
  extraExcludedIds: Set<string> = new Set(),
): string[] {
  return session.players
    .filter(
      (p) =>
        p.status === 'active' &&
        !stats[p.id]?.isOnCourt &&
        !extraExcludedIds.has(p.id),
    )
    .map((p) => p.id);
}

function getEligibleIdlePairs(
  session: Session,
  stats: Record<string, PlayerStats>,
  extraExcludedIds: Set<string> = new Set(),
): FixedPair[] {
  const playerMap = new Map(session.players.map((p) => [p.id, p]));
  return session.pairs.filter((pair) => {
    const [p1, p2] = pair.playerIds;
    const pl1 = playerMap.get(p1);
    const pl2 = playerMap.get(p2);
    if (!pl1 || !pl2) return false;
    if (pl1.status !== 'active' || pl2.status !== 'active') return false;
    if (stats[p1]?.isOnCourt || stats[p2]?.isOnCourt) return false;
    if (extraExcludedIds.has(p1) || extraExcludedIds.has(p2)) return false;
    return true;
  });
}

function scorePairMatchup(
  pairA: FixedPair,
  pairB: FixedPair,
  stats: Record<string, PlayerStats>,
  rng: Rng,
  excludeSignature?: string,
): number {
  let penalty = 0;
  for (const a of pairA.playerIds) {
    for (const b of pairB.playerIds) {
      penalty += (stats[a]?.opponentCounts[b] ?? 0) * 20;
      if (stats[a]?.lastOpponentIds.includes(b)) {
        penalty += 20;
      }
    }
  }
  if (
    excludeSignature &&
    getMatchSignature(pairA.playerIds, pairB.playerIds) === excludeSignature
  ) {
    penalty += 10000;
  }
  return penalty + rng() * 0.01;
}

function pairPriority(
  pair: FixedPair,
  stats: Record<string, PlayerStats>,
): { effectiveGames: number; lastPlayedSeq: number } {
  const [p1, p2] = pair.playerIds;
  const eff1 = stats[p1]?.effectiveGames ?? 0;
  const eff2 = stats[p2]?.effectiveGames ?? 0;
  const seq1 = stats[p1]?.lastPlayedSeq ?? 0;
  const seq2 = stats[p2]?.lastPlayedSeq ?? 0;
  return {
    effectiveGames: (eff1 + eff2) / 2,
    lastPlayedSeq: Math.max(seq1, seq2),
  };
}

/**
 * Propose a single match for a specific court from currently idle active players.
 * If `rerollCurrent` is true, players currently on `courtId` are treated as available
 * and the current matchup signature is penalized so a different pairing is chosen if possible.
 */
export function proposeMatchForCourt(
  session: Session,
  courtId: string,
  options?: {
    rng?: Rng;
    rerollCurrent?: boolean;
    excludedPlayerIds?: Set<string>;
  },
): MatchProposal | null {
  const rng = options?.rng ?? Math.random;
  const court = session.courts.find((c) => c.id === courtId);
  if (!court) return null;

  const mode = getCourtMode(session, courtId);
  const stats = computePlayerStats(session);

  let excludeSignature: string | undefined;
  let currentGroupKey: string | undefined;
  let rerolledGroupKeys: Set<string> | undefined;
  if (options?.rerollCurrent && court.currentMatch) {
    excludeSignature = getMatchSignature(
      court.currentMatch.teamA,
      court.currentMatch.teamB,
    );
    currentGroupKey = getGroupKey([
      ...court.currentMatch.teamA,
      ...court.currentMatch.teamB,
    ]);
    rerolledGroupKeys = new Set(court.currentMatch.rerolledAwayGroups ?? []);
    // Free players currently on this court so they can be re-evaluated
    for (const pid of [...court.currentMatch.teamA, ...court.currentMatch.teamB]) {
      if (stats[pid]) {
        stats[pid].isOnCourt = false;
        stats[pid].currentCourtId = null;
      }
    }
  }

  const excluded = options?.excludedPlayerIds ?? new Set<string>();

  if (mode === 'singles') {
    const eligible = getEligibleIdlePlayers(session, stats, excluded);
    if (eligible.length < 2) return null;

    // Pick player 1 by strict fairness
    const sorted = eligible
      .map((id) => ({
        id,
        effectiveGames: stats[id]?.effectiveGames ?? 0,
        lastPlayedSeq: stats[id]?.lastPlayedSeq ?? 0,
        tie: rng(),
      }))
      .sort((a, b) => {
        if (a.effectiveGames !== b.effectiveGames) {
          return a.effectiveGames - b.effectiveGames;
        }
        if (a.lastPlayedSeq !== b.lastPlayedSeq) {
          return a.lastPlayedSeq - b.lastPlayedSeq;
        }
        return a.tie - b.tie;
      });

    const p1 = sorted[0].id;
    const remaining = sorted.slice(1);
    const minRemainingEff = remaining[0].effectiveGames;

    let p2Pool = remaining.filter((r) => r.effectiveGames === minRemainingEff);
    if (
      excludeSignature &&
      p2Pool.length === 1 &&
      remaining.length > 1 &&
      getMatchSignature([p1], [p2Pool[0].id]) === excludeSignature
    ) {
      const nextEff = remaining[1].effectiveGames;
      p2Pool = remaining.filter((r) => r.effectiveGames <= nextEff);
    }

    p2Pool.sort((a, b) => {
      const scoreA =
        scoreSinglesMatch(p1, a.id, stats, rng, excludeSignature) +
        a.lastPlayedSeq * 0.5;
      const scoreB =
        scoreSinglesMatch(p1, b.id, stats, rng, excludeSignature) +
        b.lastPlayedSeq * 0.5;
      return scoreA - scoreB;
    });

    return {
      courtId,
      mode: 'singles',
      teamA: [p1],
      teamB: [p2Pool[0].id],
    };
  }

  // Doubles mode
  if (session.partnerMode === 'fixed') {
    const eligiblePairs = getEligibleIdlePairs(session, stats, excluded);
    if (eligiblePairs.length < 2) return null;

    const sortedPairs = eligiblePairs
      .map((pair) => ({
        pair,
        ...pairPriority(pair, stats),
        tie: rng(),
      }))
      .sort((a, b) => {
        if (a.effectiveGames !== b.effectiveGames) {
          return a.effectiveGames - b.effectiveGames;
        }
        if (a.lastPlayedSeq !== b.lastPlayedSeq) {
          return a.lastPlayedSeq - b.lastPlayedSeq;
        }
        return a.tie - b.tie;
      });

    const pair1 = sortedPairs[0].pair;
    const remaining = sortedPairs.slice(1);
    const minRemainingEff = remaining[0].effectiveGames;

    let pair2Pool = remaining.filter((r) => r.effectiveGames === minRemainingEff);
    if (
      excludeSignature &&
      pair2Pool.length === 1 &&
      remaining.length > 1 &&
      getMatchSignature(pair1.playerIds, pair2Pool[0].pair.playerIds) ===
        excludeSignature
    ) {
      const nextEff = remaining[1].effectiveGames;
      pair2Pool = remaining.filter((r) => r.effectiveGames <= nextEff);
    }

    pair2Pool.sort((a, b) => {
      const sA =
        scorePairMatchup(pair1, a.pair, stats, rng, excludeSignature) +
        a.lastPlayedSeq * 0.5;
      const sB =
        scorePairMatchup(pair1, b.pair, stats, rng, excludeSignature) +
        b.lastPlayedSeq * 0.5;
      return sA - sB;
    });

    return {
      courtId,
      mode: 'doubles',
      teamA: [...pair1.playerIds],
      teamB: [...pair2Pool[0].pair.playerIds],
    };
  }

  // Randomized Doubles
  const eligible = getEligibleIdlePlayers(session, stats, excluded);
  if (eligible.length < 4) return null;

  const chosen = selectVariedDoublesPlayers(
    eligible,
    4,
    stats,
    rng,
    getLastSequence(session),
    { currentGroupKey, rerolledGroupKeys },
  ) as [string, string, string, string];
  const best = bestDoublesSplitForFour(chosen, stats, rng, excludeSignature);

  return {
    courtId,
    mode: 'doubles',
    teamA: [...best.teamA],
    teamB: [...best.teamB],
  };
}

/**
 * Propose matches for multiple open courts simultaneously.
 * For multi-court randomized doubles, jointly optimizes court partitions
 * among the selected fair player pool to minimize repeat partners & opponents.
 */
export function proposeMatchesForOpenCourts(
  session: Session,
  courtIds: string[],
  rng: Rng = Math.random,
): MatchProposal[] {
  if (courtIds.length === 0) return [];

  const stats = computePlayerStats(session);
  const allDoublesRandom =
    session.partnerMode === 'random' &&
    courtIds.every((id) => getCourtMode(session, id) === 'doubles');

  if (allDoublesRandom && courtIds.length >= 2) {
    const eligible = getEligibleIdlePlayers(session, stats);
    const maxCourts = Math.min(courtIds.length, Math.floor(eligible.length / 4));
    if (maxCourts === 0) return [];

    const selected = selectVariedDoublesPlayers(
      eligible,
      maxCourts * 4,
      stats,
      rng,
      getLastSequence(session),
    );

    const iterations = maxCourts === 2 ? 80 : 200;
    let bestCost = Infinity;
    let bestProposals: MatchProposal[] = [];

    for (let iter = 0; iter < iterations; iter++) {
      const perm = iter === 0 ? selected : shuffleWithRng(selected, rng);
      let totalCost = 0;
      const proposals: MatchProposal[] = [];

      for (let i = 0; i < maxCourts; i++) {
        const four = perm.slice(i * 4, i * 4 + 4) as [
          string,
          string,
          string,
          string,
        ];
        const split = bestDoublesSplitForFour(four, stats, rng);
        totalCost += split.score + groupRepeatCost(four, stats);
        proposals.push({
          courtId: courtIds[i],
          mode: 'doubles',
          teamA: [...split.teamA],
          teamB: [...split.teamB],
        });
      }

      if (totalCost < bestCost) {
        bestCost = totalCost;
        bestProposals = proposals;
      }
    }

    return bestProposals;
  }

  const proposals: MatchProposal[] = [];
  const usedPlayers = new Set<string>();

  for (const courtId of courtIds) {
    const proposal = proposeMatchForCourt(session, courtId, {
      rng,
      excludedPlayerIds: usedPlayers,
    });
    if (!proposal) continue;
    proposals.push(proposal);
    for (const pid of [...proposal.teamA, ...proposal.teamB]) {
      usedPlayers.add(pid);
    }
  }

  return proposals;
}

export function createActiveMatchFromProposal(
  proposal: MatchProposal,
  id: string,
  now: number,
  roundNumber?: number,
): ActiveMatch {
  return {
    id,
    courtId: proposal.courtId,
    mode: proposal.mode,
    teamA: [...proposal.teamA],
    teamB: [...proposal.teamB],
    startedAt: now,
    roundNumber,
  };
}

function cloneForSimulation(session: Session): Session {
  return {
    ...session,
    courts: session.courts.map((c) => ({
      ...c,
      currentMatch: c.currentMatch
        ? {
            ...c.currentMatch,
            teamA: [...c.currentMatch.teamA],
            teamB: [...c.currentMatch.teamB],
          }
        : null,
    })),
    matchHistory: [...session.matchHistory],
  };
}

function simulateCompleteCourt(sim: Session, courtId: string, syntheticTime: number): void {
  const court = sim.courts.find((c) => c.id === courtId);
  if (!court || !court.currentMatch) return;
  const match = court.currentMatch;
  const maxSeq = sim.matchHistory.reduce((m, item) => Math.max(m, item.sequence), 0);

  const completed: CompletedMatch = {
    id: match.id,
    sequence: maxSeq + 1,
    courtId: court.id,
    courtName: court.name,
    mode: match.mode,
    teamA: [...match.teamA],
    teamB: [...match.teamB],
    startedAt: match.startedAt,
    completedAt: syntheticTime,
    roundNumber: match.roundNumber,
  };

  sim.matchHistory.push(completed);
  court.currentMatch = null;
}

/**
 * Forecasts the next `count` matches in Independent Court mode using the session's
 * deterministic `scheduleSeed`, so Up Next #1 matches what will actually be assigned next.
 */
export function previewUpcomingMatches(
  session: Session,
  count: number = 4,
): UpcomingMatchPreview[] {
  const sim = cloneForSimulation(session);
  const realStats = computePlayerStats(session);
  const previews: UpcomingMatchPreview[] = [];
  let syntheticClock = Date.now() + 1000;

  for (let order = 1; order <= count; order++) {
    let targetCourt = sim.courts.find((c) => c.currentMatch === null) ?? null;
    let proposal: MatchProposal | null = null;
    let triggerNote = 'Ready now';

    // First try an already-idle court if enough idle players exist
    if (targetCourt) {
      const step = getNextMatchStep(sim);
      const rng = makeSeededRng(hashSeed(sim.scheduleSeed, step));
      proposal = proposeMatchForCourt(sim, targetCourt.id, { rng });
    }

    // Otherwise simulate the earliest-started active court finishing first
    if (!proposal) {
      const activeCourts = sim.courts
        .filter((c) => c.currentMatch !== null)
        .sort(
          (a, b) =>
            (a.currentMatch?.startedAt ?? 0) - (b.currentMatch?.startedAt ?? 0),
        );

      if (activeCourts.length === 0) {
        break;
      }

      const finishingCourt = activeCourts[0];
      simulateCompleteCourt(sim, finishingCourt.id, syntheticClock);
      syntheticClock += 1000;

      targetCourt = targetCourt ?? finishingCourt;
      const step = getNextMatchStep(sim);
      const rng = makeSeededRng(hashSeed(sim.scheduleSeed, step));
      proposal = proposeMatchForCourt(sim, targetCourt.id, { rng });
      triggerNote =
        order === 1
          ? `After ${finishingCourt.name}`
          : `Projected #${order}`;

      if (!proposal && targetCourt.id !== finishingCourt.id) {
        targetCourt = finishingCourt;
        proposal = proposeMatchForCourt(sim, finishingCourt.id, { rng });
      }
    } else if (order > 1) {
      triggerNote = `Projected #${order}`;
    }

    if (!proposal || !targetCourt) {
      break;
    }

    const allInProposal = [...proposal.teamA, ...proposal.teamB];
    const readyNow = allInProposal.every(
      (pid) => !realStats[pid]?.isOnCourt,
    );

    previews.push({
      order,
      courtId: targetCourt.id,
      courtName: targetCourt.name,
      mode: proposal.mode,
      teamA: [...proposal.teamA],
      teamB: [...proposal.teamB],
      readyNow,
      note: readyNow && order === 1 ? 'Ready now' : triggerNote,
    });

    // Place the projected match onto targetCourt in the simulation so subsequent previews advance
    targetCourt.currentMatch = createActiveMatchFromProposal(
      proposal,
      `sim_${order}`,
      syntheticClock,
    );
    syntheticClock += 1000;
  }

  return previews;
}

/**
 * Forecasts the next `roundsCount` full rounds in Synchronized Rounds mode using
 * the session's deterministic `scheduleSeed`.
 */
export function previewUpcomingRounds(
  session: Session,
  roundsCount: number = 3,
): UpcomingRoundPreview[] {
  const sim = cloneForSimulation(session);
  const realStats = computePlayerStats(session);
  let syntheticClock = Date.now() + 1000;

  // Complete any in-progress courts of the current round in the simulation
  const activeCourts = sim.courts
    .filter((c) => c.currentMatch !== null)
    .sort(
      (a, b) =>
        (a.currentMatch?.startedAt ?? 0) - (b.currentMatch?.startedAt ?? 0),
    );
  for (const c of activeCourts) {
    simulateCompleteCourt(sim, c.id, syntheticClock);
    syntheticClock += 1000;
  }

  const rounds: UpcomingRoundPreview[] = [];
  const activePlayers = sim.players.filter((p) => p.status === 'active');

  for (let i = 0; i < roundsCount; i++) {
    const nextRound = sim.currentRound + 1;
    const rng = makeSeededRng(hashSeed(sim.scheduleSeed, nextRound * 997));
    const proposals = proposeMatchesForOpenCourts(
      sim,
      sim.courts.map((c) => c.id),
      rng,
    );
    if (proposals.length === 0) break;

    const assignedSet = new Set<string>();
    const courtNameById = new Map(sim.courts.map((c) => [c.id, c.name]));

    const matches: UpcomingMatchPreview[] = proposals.map((prop, idx) => {
      const all = [...prop.teamA, ...prop.teamB];
      for (const pid of all) assignedSet.add(pid);
      const readyNow =
        i === 0 &&
        activeCourts.length === 0 &&
        all.every((pid) => !realStats[pid]?.isOnCourt);
      return {
        order: idx + 1,
        courtId: prop.courtId,
        courtName: courtNameById.get(prop.courtId) ?? 'Court',
        mode: prop.mode,
        teamA: [...prop.teamA],
        teamB: [...prop.teamB],
        readyNow,
        note: readyNow ? 'Ready now' : `Round ${nextRound}`,
        roundNumber: nextRound,
      };
    });

    const restingPlayerIds = activePlayers
      .filter((p) => !assignedSet.has(p.id))
      .map((p) => p.id);

    rounds.push({
      roundNumber: nextRound,
      matches,
      restingPlayerIds,
    });

    // Advance simulation through this round so the following round forecast is accurate
    sim.currentRound = nextRound;
    for (const prop of proposals) {
      const court = sim.courts.find((c) => c.id === prop.courtId);
      if (!court) continue;
      court.currentMatch = createActiveMatchFromProposal(
        prop,
        `sim_r${nextRound}_${prop.courtId}`,
        syntheticClock,
        nextRound,
      );
      syntheticClock += 1000;
      simulateCompleteCourt(sim, court.id, syntheticClock);
      syntheticClock += 1000;
    }
  }

  return rounds;
}
