import type {
  ActiveMatch,
  Club,
  CompletedMatch,
  CourtFlowMode,
  FixedPair,
  LiveMatchScore,
  MatchScore,
  MatchWinner,
  PartialPoints,
  PausedMatch,
  Player,
  Session,
  SessionType,
  SetupConfig,
} from '../types';
import {
  createActiveMatchFromProposal,
  getGroupKey,
  getNextMatchStep,
  hashSeed,
  makeSeededRng,
  proposeMatchesForOpenCourts,
  proposeMatchForCourt,
  type Rng,
} from './scheduler';
import { createInitialLiveScore, hasNonZeroLiveScore } from './scoring';
import {
  computeLatecomerOffset,
  computePlayerStats,
  getSessionClubs,
  isSparringSession,
} from './stats';

export const SESSION_SCHEMA_VERSION = 1;

let idCounter = 0;

export function createId(prefix: string): string {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function deriveWinnerFromScore(
  score?: MatchScore,
  explicitWinner?: MatchWinner,
): MatchWinner | undefined {
  if (score) {
    if (score.teamA > score.teamB) return 'teamA';
    if (score.teamB > score.teamA) return 'teamB';
    return 'draw';
  }
  return explicitWinner;
}

export function createSession(
  config: SetupConfig,
  options?: { now?: number; autoAssign?: boolean; rng?: Rng; seed?: number },
): Session {
  const now = options?.now ?? Date.now();
  const scheduleSeed =
    options?.seed ?? ((Math.floor(Math.random() * 0x7fffffff) ^ now) >>> 0);
  const sessionType: SessionType =
    config.sessionType === 'sparring' ? 'sparring' : 'regular';

  const clubs: Club[] | undefined =
    sessionType === 'sparring'
      ? [
          {
            id: config.clubs?.[0]?.id?.trim() || 'club_a',
            name: config.clubs?.[0]?.name?.trim() || 'Club A',
          },
          {
            id: config.clubs?.[1]?.id?.trim() || 'club_b',
            name: config.clubs?.[1]?.name?.trim() || 'Club B',
          },
        ]
      : undefined;

  const players: Player[] = [];
  const origIdxToPlayerIdx = new Map<number, number>();
  for (let idx = 0; idx < config.playerNames.length; idx++) {
    const name = config.playerNames[idx].trim();
    if (!name) continue;
    const rawClubId = config.playerClubIds?.[idx];
    const clubId = clubs
      ? rawClubId === clubs[1].id
        ? clubs[1].id
        : clubs[0].id
      : undefined;
    origIdxToPlayerIdx.set(idx, players.length);
    players.push({
      id: createId('p'),
      name,
      status: 'active',
      joinedAt: now,
      schedulingOffset: 0,
      ...(clubId ? { clubId } : {}),
    });
  }

  const pairs: FixedPair[] = [];
  if (config.mode === 'doubles' && config.partnerMode === 'fixed') {
    if (config.pairIndices && config.pairIndices.length > 0) {
      const used = new Set<number>();
      for (const [origI, origJ] of config.pairIndices) {
        const i = origIdxToPlayerIdx.get(origI);
        const j = origIdxToPlayerIdx.get(origJ);
        if (
          i !== undefined &&
          j !== undefined &&
          i !== j &&
          !used.has(i) &&
          !used.has(j)
        ) {
          // In sparring mode, partners must belong to the same club
          if (clubs && players[i].clubId !== players[j].clubId) {
            continue;
          }
          used.add(i);
          used.add(j);
          pairs.push({
            id: createId('pair'),
            playerIds: [players[i].id, players[j].id],
            ...(players[i].clubId ? { clubId: players[i].clubId } : {}),
          });
        }
      }
    } else if (clubs) {
      // Pair players sequentially within each club
      for (const club of clubs) {
        const clubPlayers = players.filter((p) => p.clubId === club.id);
        for (let i = 0; i + 1 < clubPlayers.length; i += 2) {
          pairs.push({
            id: createId('pair'),
            playerIds: [clubPlayers[i].id, clubPlayers[i + 1].id],
            clubId: club.id,
          });
        }
      }
    } else {
      for (let i = 0; i + 1 < players.length; i += 2) {
        pairs.push({
          id: createId('pair'),
          playerIds: [players[i].id, players[i + 1].id],
        });
      }
    }
  }

  const courtNames =
    config.courtNames.length > 0
      ? config.courtNames.map((n, idx) => n.trim() || `Court ${idx + 1}`)
      : ['Court 1'];

  const courts = courtNames.map((name) => ({
    id: createId('c'),
    name,
    currentMatch: null,
  }));

  const trimmedSessionName = config.name?.trim();
  const session: Session = {
    version: SESSION_SCHEMA_VERSION,
    id: createId('s'),
    ...(trimmedSessionName ? { name: trimmedSessionName } : {}),
    sessionType,
    ...(clubs ? { clubs } : {}),
    createdAt: now,
    status: 'active',
    mode: config.mode,
    partnerMode: config.partnerMode,
    courtFlow: config.courtFlow,
    autoAssignNext: config.autoAssignNext ?? true,
    scheduleSeed,
    currentRound: 0,
    players,
    pairs,
    courts,
    matchHistory: [],
  };

  if (options?.autoAssign) {
    if (session.courtFlow === 'synchronized') {
      return startNextRound(session, { now, rng: options.rng });
    }
    return assignAllOpenCourts(session, { now, rng: options.rng });
  }

  return session;
}

function resolveClubIdForSession(
  session: Session,
  requestedClubId?: string,
): string | undefined {
  const clubs = getSessionClubs(session);
  if (!clubs) return undefined;
  if (requestedClubId === clubs[1].id) return clubs[1].id;
  return clubs[0].id;
}

export function addPlayer(
  session: Session,
  name: string,
  now: number = Date.now(),
  clubId?: string,
): Session {
  const trimmed = name.trim();
  if (!trimmed) return session;

  const resolvedClubId = resolveClubIdForSession(session, clubId);
  const offset = computeLatecomerOffset(session, resolvedClubId);
  const newPlayer: Player = {
    id: createId('p'),
    name: trimmed,
    status: 'active',
    joinedAt: now,
    schedulingOffset: offset,
    ...(resolvedClubId ? { clubId: resolvedClubId } : {}),
  };

  return {
    ...session,
    players: [...session.players, newPlayer],
  };
}

export function addFixedPair(
  session: Session,
  nameA: string,
  nameB: string,
  now: number = Date.now(),
  clubId?: string,
): Session {
  const trimmedA = nameA.trim();
  const trimmedB = nameB.trim();
  if (!trimmedA || !trimmedB) return session;

  const resolvedClubId = resolveClubIdForSession(session, clubId);
  const offset = computeLatecomerOffset(session, resolvedClubId);
  const playerA: Player = {
    id: createId('p'),
    name: trimmedA,
    status: 'active',
    joinedAt: now,
    schedulingOffset: offset,
    ...(resolvedClubId ? { clubId: resolvedClubId } : {}),
  };
  const playerB: Player = {
    id: createId('p'),
    name: trimmedB,
    status: 'active',
    joinedAt: now,
    schedulingOffset: offset,
    ...(resolvedClubId ? { clubId: resolvedClubId } : {}),
  };

  const pair: FixedPair = {
    id: createId('pair'),
    playerIds: [playerA.id, playerB.id],
    ...(resolvedClubId ? { clubId: resolvedClubId } : {}),
  };

  return {
    ...session,
    players: [...session.players, playerA, playerB],
    pairs: [...session.pairs, pair],
  };
}

export function pairPlayers(
  session: Session,
  playerIdA: string,
  playerIdB: string,
): Session {
  if (playerIdA === playerIdB) return session;
  const playerA = session.players.find((p) => p.id === playerIdA);
  const playerB = session.players.find((p) => p.id === playerIdB);
  if (!playerA || !playerB) return session;

  if (isSparringSession(session) && playerA.clubId !== playerB.clubId) {
    return session;
  }

  const stats = computePlayerStats(session);
  if (stats[playerIdA]?.isOnCourt || stats[playerIdB]?.isOnCourt) {
    return session;
  }

  const filteredPairs = session.pairs.filter(
    (pair) =>
      !pair.playerIds.includes(playerIdA) &&
      !pair.playerIds.includes(playerIdB),
  );

  return {
    ...session,
    pairs: [
      ...filteredPairs,
      {
        id: createId('pair'),
        playerIds: [playerIdA, playerIdB],
        ...(playerA.clubId ? { clubId: playerA.clubId } : {}),
      },
    ],
  };
}

export function unpairPlayers(session: Session, pairId: string): Session {
  const pair = session.pairs.find((p) => p.id === pairId);
  if (!pair) return session;

  const stats = computePlayerStats(session);
  if (
    stats[pair.playerIds[0]]?.isOnCourt ||
    stats[pair.playerIds[1]]?.isOnCourt
  ) {
    return session;
  }

  return {
    ...session,
    pairs: session.pairs.filter((p) => p.id !== pairId),
  };
}

export function togglePlayerStatus(
  session: Session,
  playerId: string,
): Session {
  const stats = computePlayerStats(session);
  if (stats[playerId]?.isOnCourt) {
    return session;
  }

  return {
    ...session,
    players: session.players.map((p) =>
      p.id === playerId
        ? { ...p, status: p.status === 'active' ? 'paused' : 'active' }
        : p,
    ),
  };
}

export function renamePlayer(
  session: Session,
  playerId: string,
  newName: string,
): Session {
  const trimmed = newName.trim();
  if (!trimmed) return session;

  return {
    ...session,
    players: session.players.map((p) =>
      p.id === playerId ? { ...p, name: trimmed } : p,
    ),
  };
}

export function removePlayer(session: Session, playerId: string): Session {
  const stats = computePlayerStats(session);
  if (stats[playerId]?.isOnCourt || (stats[playerId]?.gamesPlayed ?? 0) > 0) {
    return session;
  }

  return {
    ...session,
    players: session.players.filter((p) => p.id !== playerId),
    pairs: session.pairs.filter((pair) => !pair.playerIds.includes(playerId)),
  };
}

export function addCourt(session: Session, customName?: string): Session {
  const existingNames = new Set(
    session.courts.map((c) => c.name.toLowerCase()),
  );
  let name = customName?.trim() ?? '';
  if (!name) {
    let num = session.courts.length + 1;
    while (existingNames.has(`court ${num}`)) {
      num += 1;
    }
    name = `Court ${num}`;
  }

  return {
    ...session,
    courts: [
      ...session.courts,
      {
        id: createId('c'),
        name,
        currentMatch: null,
      },
    ],
  };
}

export function removeCourt(session: Session, courtId: string): Session {
  if (session.courts.length <= 1) return session;
  const target = session.courts.find((c) => c.id === courtId);
  if (!target || target.currentMatch !== null) return session;

  return {
    ...session,
    courts: session.courts.filter((c) => c.id !== courtId),
  };
}

export function renameCourt(
  session: Session,
  courtId: string,
  newName: string,
): Session {
  const trimmed = newName.trim();
  if (!trimmed) return session;

  return {
    ...session,
    courts: session.courts.map((c) =>
      c.id === courtId ? { ...c, name: trimmed } : c,
    ),
  };
}

export function setCourtFlow(
  session: Session,
  courtFlow: CourtFlowMode,
): Session {
  if (session.courtFlow === courtFlow) return session;

  if (courtFlow === 'independent') {
    return {
      ...session,
      courtFlow,
      courts: session.courts.map((c) => ({
        ...c,
        completedRoundNumber: undefined,
      })),
    };
  }

  const hasActiveMatches = session.courts.some((c) => c.currentMatch !== null);
  const nextRound = hasActiveMatches
    ? Math.max(1, session.currentRound)
    : session.currentRound;

  return {
    ...session,
    courtFlow,
    currentRound: nextRound,
    courts: session.courts.map((c) => ({
      ...c,
      completedRoundNumber: undefined,
      currentMatch: c.currentMatch
        ? { ...c.currentMatch, roundNumber: nextRound }
        : null,
    })),
  };
}

export function renameSession(session: Session, newName: string): Session {
  const trimmed = newName.trim();
  return {
    ...session,
    name: trimmed || undefined,
  };
}

export function setAutoAssignNext(
  session: Session,
  autoAssignNext: boolean,
): Session {
  return {
    ...session,
    autoAssignNext,
  };
}

export function reshuffleUpcoming(session: Session): Session {
  return {
    ...session,
    scheduleSeed: (session.scheduleSeed + 1) >>> 0,
  };
}

export function finishSession(
  session: Session,
  now: number = Date.now(),
): Session {
  // Preserve any active matches that already have a temporary score so nothing is lost
  const newlyPaused: PausedMatch[] = [];
  for (const court of session.courts) {
    if (court.currentMatch && hasNonZeroLiveScore(court.currentMatch.liveScore)) {
      newlyPaused.push({
        id: court.currentMatch.id,
        mode: court.currentMatch.mode,
        teamA: [...court.currentMatch.teamA],
        teamB: [...court.currentMatch.teamB],
        startedAt: court.currentMatch.startedAt,
        pausedAt: now,
        courtName: court.name,
        roundNumber: court.currentMatch.roundNumber,
        liveScore: court.currentMatch.liveScore!,
      });
    }
  }

  const existingPaused = session.pausedMatches ?? [];
  const mergedPaused = [
    ...newlyPaused,
    ...existingPaused.filter((p) => !newlyPaused.some((n) => n.id === p.id)),
  ];

  return {
    ...session,
    status: 'finished',
    finishedAt: now,
    pausedMatches: mergedPaused,
    courts: session.courts.map((c) => ({
      ...c,
      currentMatch: null,
      completedRoundNumber: undefined,
    })),
  };
}

export function reopenSession(session: Session): Session {
  return {
    ...session,
    status: 'active',
    finishedAt: undefined,
  };
}

export function isRoundInProgress(session: Session): boolean {
  return (
    session.courtFlow === 'synchronized' &&
    session.courts.some((c) => c.currentMatch !== null)
  );
}

export function assignCourt(
  session: Session,
  courtId: string,
  options?: { now?: number; rng?: Rng },
): Session {
  const court = session.courts.find((c) => c.id === courtId);
  if (!court || court.currentMatch !== null) return session;

  if (
    session.courtFlow === 'synchronized' &&
    isRoundInProgress(session) &&
    court.completedRoundNumber === session.currentRound
  ) {
    return session;
  }

  const now = options?.now ?? Date.now();
  const step = getNextMatchStep(session);
  const rng =
    options?.rng ?? makeSeededRng(hashSeed(session.scheduleSeed, step));

  const proposal = proposeMatchForCourt(session, courtId, { rng });
  if (!proposal) return session;

  const roundNumber =
    session.courtFlow === 'synchronized'
      ? Math.max(1, session.currentRound)
      : undefined;

  const activeMatch = createActiveMatchFromProposal(
    proposal,
    createId('m'),
    now,
    roundNumber,
  );

  return {
    ...session,
    currentRound:
      session.courtFlow === 'synchronized'
        ? Math.max(1, session.currentRound)
        : session.currentRound,
    courts: session.courts.map((c) =>
      c.id === courtId
        ? { ...c, currentMatch: activeMatch, completedRoundNumber: undefined }
        : c,
    ),
  };
}

export function assignAllOpenCourts(
  session: Session,
  options?: { now?: number; rng?: Rng },
): Session {
  const now = options?.now ?? Date.now();
  const openCourtIds = session.courts
    .filter((c) => {
      if (c.currentMatch !== null) return false;
      if (
        session.courtFlow === 'synchronized' &&
        isRoundInProgress(session) &&
        c.completedRoundNumber === session.currentRound
      ) {
        return false;
      }
      return true;
    })
    .map((c) => c.id);

  if (openCourtIds.length === 0) return session;

  const step = getNextMatchStep(session);
  const rng =
    options?.rng ?? makeSeededRng(hashSeed(session.scheduleSeed, step));

  const proposals = proposeMatchesForOpenCourts(session, openCourtIds, rng);
  if (proposals.length === 0) return session;

  const proposalByCourt = new Map(proposals.map((p) => [p.courtId, p]));
  const roundNumber =
    session.courtFlow === 'synchronized'
      ? Math.max(1, session.currentRound)
      : undefined;

  return {
    ...session,
    currentRound:
      session.courtFlow === 'synchronized'
        ? Math.max(1, session.currentRound)
        : session.currentRound,
    courts: session.courts.map((c) => {
      const prop = proposalByCourt.get(c.id);
      if (!prop) return c;
      return {
        ...c,
        currentMatch: createActiveMatchFromProposal(
          prop,
          createId('m'),
          now,
          roundNumber,
        ),
        completedRoundNumber: undefined,
      };
    }),
  };
}

export function startNextRound(
  session: Session,
  options?: { now?: number; rng?: Rng },
): Session {
  if (session.courts.some((c) => c.currentMatch !== null)) {
    return session;
  }

  const now = options?.now ?? Date.now();
  const nextRound = session.currentRound + 1;
  const openCourtIds = session.courts.map((c) => c.id);
  const rng =
    options?.rng ??
    makeSeededRng(hashSeed(session.scheduleSeed, nextRound * 997));

  const proposals = proposeMatchesForOpenCourts(session, openCourtIds, rng);
  if (proposals.length === 0) return session;

  const proposalByCourt = new Map(proposals.map((p) => [p.courtId, p]));

  return {
    ...session,
    currentRound: nextRound,
    courts: session.courts.map((c) => {
      const prop = proposalByCourt.get(c.id);
      return {
        ...c,
        completedRoundNumber: undefined,
        currentMatch: prop
          ? createActiveMatchFromProposal(prop, createId('m'), now, nextRound)
          : null,
      };
    }),
  };
}

export function rerollCourt(
  session: Session,
  courtId: string,
  options?: { now?: number; rng?: Rng },
): Session {
  const court = session.courts.find((c) => c.id === courtId);
  if (!court || !court.currentMatch) return session;

  const nextSeed = (session.scheduleSeed + 1) >>> 0;
  const rng =
    options?.rng ??
    makeSeededRng(hashSeed(nextSeed, getNextMatchStep(session)));

  const proposal = proposeMatchForCourt(session, courtId, {
    rng,
    rerollCurrent: true,
  });
  if (!proposal) return session;

  const now = options?.now ?? Date.now();
  const previousGroupKey = getGroupKey([
    ...court.currentMatch.teamA,
    ...court.currentMatch.teamB,
  ]);
  const rerolledAwayGroups = [
    ...new Set([...(court.currentMatch.rerolledAwayGroups ?? []), previousGroupKey]),
  ];
  const newMatch: ActiveMatch = {
    ...createActiveMatchFromProposal(
      proposal,
      createId('m'),
      now,
      court.currentMatch.roundNumber,
    ),
    rerolledAwayGroups,
  };

  return {
    ...session,
    scheduleSeed: nextSeed,
    courts: session.courts.map((c) =>
      c.id === courtId ? { ...c, currentMatch: newMatch } : c,
    ),
  };
}

export function swapPlayerInMatch(
  session: Session,
  courtId: string,
  outPlayerId: string,
  inPlayerId: string,
): Session {
  if (outPlayerId === inPlayerId) return session;
  const court = session.courts.find((c) => c.id === courtId);
  if (!court || !court.currentMatch) return session;

  const match = court.currentMatch;
  const inMatchIds = [...match.teamA, ...match.teamB];
  if (!inMatchIds.includes(outPlayerId)) return session;

  const stats = computePlayerStats(session);
  const outgoingPlayer = session.players.find((p) => p.id === outPlayerId);
  const incomingPlayer = session.players.find((p) => p.id === inPlayerId);
  if (!outgoingPlayer || !incomingPlayer || incomingPlayer.status !== 'active') {
    return session;
  }

  if (isSparringSession(session) && outgoingPlayer.clubId !== incomingPlayer.clubId) {
    return session;
  }

  if (inMatchIds.includes(inPlayerId)) {
    const swapInSide = (side: string[]) =>
      side.map((id) => {
        if (id === outPlayerId) return inPlayerId;
        if (id === inPlayerId) return outPlayerId;
        return id;
      });

    return {
      ...session,
      courts: session.courts.map((c) =>
        c.id === courtId && c.currentMatch
          ? {
              ...c,
              currentMatch: {
                ...c.currentMatch,
                teamA: swapInSide(c.currentMatch.teamA),
                teamB: swapInSide(c.currentMatch.teamB),
              },
            }
          : c,
      ),
    };
  }

  if (stats[inPlayerId]?.isOnCourt) return session;

  const replaceInSide = (side: string[]) =>
    side.map((id) => (id === outPlayerId ? inPlayerId : id));

  return {
    ...session,
    courts: session.courts.map((c) =>
      c.id === courtId && c.currentMatch
        ? {
            ...c,
            currentMatch: {
              ...c.currentMatch,
              teamA: replaceInSide(c.currentMatch.teamA),
              teamB: replaceInSide(c.currentMatch.teamB),
            },
          }
        : c,
    ),
  };
}

export function cancelCourtMatch(session: Session, courtId: string): Session {
  return {
    ...session,
    courts: session.courts.map((c) =>
      c.id === courtId ? { ...c, currentMatch: null } : c,
    ),
  };
}

export function updateCourtLiveScore(
  session: Session,
  courtId: string,
  updater: (current: LiveMatchScore) => LiveMatchScore,
): Session {
  const court = session.courts.find((c) => c.id === courtId);
  if (!court || !court.currentMatch) return session;

  const baseScore = court.currentMatch.liveScore ?? createInitialLiveScore();
  const nextScore = updater(baseScore);
  if (nextScore === baseScore) return session;

  return {
    ...session,
    courts: session.courts.map((c) =>
      c.id === courtId && c.currentMatch
        ? {
            ...c,
            currentMatch: {
              ...c.currentMatch,
              liveScore: nextScore,
            },
          }
        : c,
    ),
  };
}

export function pauseCourtMatch(
  session: Session,
  courtId: string,
  now: number = Date.now(),
): Session {
  const court = session.courts.find((c) => c.id === courtId);
  if (!court || !court.currentMatch) return session;

  const match = court.currentMatch;
  const paused: PausedMatch = {
    id: match.id,
    mode: match.mode,
    teamA: [...match.teamA],
    teamB: [...match.teamB],
    startedAt: match.startedAt,
    pausedAt: now,
    courtName: court.name,
    roundNumber: match.roundNumber,
    liveScore: match.liveScore ?? createInitialLiveScore(),
  };

  const existingPaused = session.pausedMatches ?? [];

  return {
    ...session,
    pausedMatches: [
      paused,
      ...existingPaused.filter((p) => p.id !== paused.id),
    ],
    courts: session.courts.map((c) =>
      c.id === courtId ? { ...c, currentMatch: null } : c,
    ),
  };
}

export function resumePausedMatch(
  session: Session,
  pausedMatchId: string,
  targetCourtId?: string,
): Session {
  const pausedList = session.pausedMatches ?? [];
  const paused = pausedList.find((p) => p.id === pausedMatchId);
  if (!paused) return session;

  // Pick requested open court or first open court
  const targetCourt = targetCourtId
    ? session.courts.find((c) => c.id === targetCourtId && c.currentMatch === null)
    : session.courts.find((c) => c.currentMatch === null);
  if (!targetCourt) return session;

  // Ensure all players in the paused match are currently active and not on another court
  const stats = computePlayerStats(session);
  const playerMap = new Map(session.players.map((p) => [p.id, p]));
  const allIds = [...paused.teamA, ...paused.teamB];
  const allAvailable = allIds.every((id) => {
    const pl = playerMap.get(id);
    return pl && pl.status === 'active' && !stats[id]?.isOnCourt;
  });
  if (!allAvailable) return session;

  const restored: ActiveMatch = {
    id: paused.id,
    courtId: targetCourt.id,
    mode: paused.mode,
    teamA: [...paused.teamA],
    teamB: [...paused.teamB],
    startedAt: paused.startedAt,
    roundNumber: paused.roundNumber,
    liveScore: paused.liveScore,
  };

  return {
    ...session,
    pausedMatches: pausedList.filter((p) => p.id !== pausedMatchId),
    courts: session.courts.map((c) =>
      c.id === targetCourt.id
        ? { ...c, currentMatch: restored, completedRoundNumber: undefined }
        : c,
    ),
  };
}

export function discardPausedMatch(
  session: Session,
  pausedMatchId: string,
): Session {
  const pausedList = session.pausedMatches ?? [];
  return {
    ...session,
    pausedMatches: pausedList.filter((p) => p.id !== pausedMatchId),
  };
}

export function completePausedMatch(
  session: Session,
  pausedMatchId: string,
  options?: { now?: number; unfinished?: boolean },
): Session {
  const pausedList = session.pausedMatches ?? [];
  const paused = pausedList.find((p) => p.id === pausedMatchId);
  if (!paused) return session;

  const now = options?.now ?? Date.now();
  const maxSeq = session.matchHistory.reduce(
    (max, item) => Math.max(max, item.sequence),
    0,
  );
  const ls = paused.liveScore;
  const hasGames = ls.gamesA > 0 || ls.gamesB > 0;
  const hasPts = ls.pointsA !== '0' || ls.pointsB !== '0';
  const score: MatchScore | undefined =
    hasGames || hasPts ? { teamA: ls.gamesA, teamB: ls.gamesB } : undefined;
  const partialPoints: PartialPoints | undefined = hasPts
    ? { teamA: ls.pointsA, teamB: ls.pointsB }
    : undefined;

  const completed: CompletedMatch = {
    id: paused.id,
    sequence: maxSeq + 1,
    courtId: session.courts[0]?.id ?? 'paused',
    courtName: paused.courtName,
    mode: paused.mode,
    teamA: [...paused.teamA],
    teamB: [...paused.teamB],
    score,
    partialPoints,
    unfinished: options?.unfinished ?? hasPts,
    winner: deriveWinnerFromScore(score),
    startedAt: paused.startedAt,
    completedAt: now,
    roundNumber: paused.roundNumber,
  };

  return {
    ...session,
    pausedMatches: pausedList.filter((p) => p.id !== pausedMatchId),
    matchHistory: [...session.matchHistory, completed],
  };
}

export function completeMatch(
  session: Session,
  courtId: string,
  result?: {
    score?: MatchScore;
    partialPoints?: PartialPoints;
    unfinished?: boolean;
    winner?: MatchWinner;
    now?: number;
    skipAutoAssign?: boolean;
    rng?: Rng;
  },
): Session {
  const court = session.courts.find((c) => c.id === courtId);
  if (!court || !court.currentMatch) return session;

  const now = result?.now ?? Date.now();
  const match = court.currentMatch;
  const maxSeq = session.matchHistory.reduce(
    (max, item) => Math.max(max, item.sequence),
    0,
  );

  const completed: CompletedMatch = {
    id: match.id,
    sequence: maxSeq + 1,
    courtId: court.id,
    courtName: court.name,
    mode: match.mode,
    teamA: [...match.teamA],
    teamB: [...match.teamB],
    score: result?.score,
    partialPoints: result?.partialPoints,
    unfinished: result?.unfinished,
    winner: deriveWinnerFromScore(result?.score, result?.winner),
    startedAt: match.startedAt,
    completedAt: now,
    roundNumber: match.roundNumber,
  };

  let nextSession: Session = {
    ...session,
    courts: session.courts.map((c) =>
      c.id === courtId
        ? {
            ...c,
            currentMatch: null,
            completedRoundNumber:
              session.courtFlow === 'synchronized'
                ? (match.roundNumber ?? session.currentRound)
                : undefined,
          }
        : c,
    ),
    matchHistory: [...session.matchHistory, completed],
  };

  if (nextSession.autoAssignNext && !result?.skipAutoAssign) {
    if (nextSession.courtFlow === 'independent') {
      nextSession = assignCourt(nextSession, courtId, {
        now,
        rng: result?.rng,
      });
    } else if (
      nextSession.courtFlow === 'synchronized' &&
      nextSession.courts.every((c) => c.currentMatch === null)
    ) {
      nextSession = startNextRound(nextSession, {
        now,
        rng: result?.rng,
      });
    }
  }

  return nextSession;
}

export function undoLastMatch(session: Session): Session {
  if (session.matchHistory.length === 0) return session;
  const last = session.matchHistory[session.matchHistory.length - 1];

  return {
    ...session,
    matchHistory: session.matchHistory.slice(0, -1),
    courts: session.courts.map((c) =>
      c.id === last.courtId &&
      c.currentMatch === null &&
      c.completedRoundNumber === last.roundNumber
        ? { ...c, completedRoundNumber: undefined }
        : c,
    ),
  };
}

export function updateMatchResult(
  session: Session,
  matchId: string,
  result: { score?: MatchScore; winner?: MatchWinner },
): Session {
  return {
    ...session,
    matchHistory: session.matchHistory.map((m) =>
      m.id === matchId
        ? {
            ...m,
            score: result.score,
            winner: deriveWinnerFromScore(result.score, result.winner),
          }
        : m,
    ),
  };
}
