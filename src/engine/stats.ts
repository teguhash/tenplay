import type {
  Club,
  ClubStanding,
  MatchMode,
  PlayerStats,
  RankedStanding,
  Session,
} from '../types';

export function isSparringSession(session: Session): boolean {
  return (
    session.sessionType === 'sparring' &&
    Array.isArray(session.clubs) &&
    session.clubs.length >= 2
  );
}

/** Short start time label, e.g. "Fri 4 Dec, 18:30". */
export function formatSessionStart(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Session name, or its start date and time when it has no name. */
export function getSessionLabel(session: Session): string {
  return session.name || formatSessionStart(session.createdAt);
}

export function getSessionClubs(session: Session): [Club, Club] | null {
  if (!isSparringSession(session) || !session.clubs) return null;
  return [session.clubs[0], session.clubs[1]];
}

export function getClubById(
  session: Session,
  clubId?: string,
): Club | undefined {
  if (!clubId || !session.clubs) return undefined;
  return session.clubs.find((c) => c.id === clubId);
}

export function getClubIndex(
  session: Session,
  clubId?: string,
): 0 | 1 | null {
  const clubs = getSessionClubs(session);
  if (!clubs || !clubId) return null;
  if (clubs[0].id === clubId) return 0;
  if (clubs[1].id === clubId) return 1;
  return null;
}

export function getCourtMode(session: Session, courtId: string): MatchMode {
  const court = session.courts.find((c) => c.id === courtId);
  return court?.modeOverride ?? session.mode;
}

export function playersRequiredForMode(mode: MatchMode): number {
  return mode === 'doubles' ? 4 : 2;
}

export function computePlayerStats(session: Session): Record<string, PlayerStats> {
  const statsMap: Record<string, PlayerStats> = {};

  for (const player of session.players) {
    statsMap[player.id] = {
      playerId: player.id,
      gamesPlayed: 0,
      effectiveGames: player.schedulingOffset,
      wins: 0,
      losses: 0,
      draws: 0,
      scoredGames: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDiff: 0,
      winRate: 0,
      lastPlayedSeq: 0,
      isOnCourt: false,
      currentCourtId: null,
      partnerCounts: {},
      opponentCounts: {},
      lastPartnerId: null,
      lastOpponentIds: [],
    };
  }

  // Ensure chronological order by sequence
  const orderedHistory = [...session.matchHistory].sort(
    (a, b) => a.sequence - b.sequence,
  );

  for (const match of orderedHistory) {
    const { teamA, teamB, sequence, winner, score } = match;

    const recordSide = (
      side: string[],
      opponents: string[],
      sideKey: 'teamA' | 'teamB',
    ) => {
      const ownPoints = score
        ? sideKey === 'teamA'
          ? score.teamA
          : score.teamB
        : 0;
      const oppPoints = score
        ? sideKey === 'teamA'
          ? score.teamB
          : score.teamA
        : 0;

      for (const pid of side) {
        const st = statsMap[pid];
        if (!st) continue;
        st.gamesPlayed += 1;
        st.effectiveGames += 1;
        st.lastPlayedSeq = sequence;
        st.lastOpponentIds = [...opponents];

        if (score) {
          st.pointsFor += ownPoints;
          st.pointsAgainst += oppPoints;
          st.pointDiff = st.pointsFor - st.pointsAgainst;
        }

        if (winner) {
          st.scoredGames += 1;
          if (winner === 'draw') {
            st.draws += 1;
          } else if (winner === sideKey) {
            st.wins += 1;
          } else {
            st.losses += 1;
          }
          st.winRate = st.scoredGames > 0 ? st.wins / st.scoredGames : 0;
        }

        // Partners
        const partners = side.filter((id) => id !== pid);
        if (partners.length === 1) {
          const partnerId = partners[0];
          st.partnerCounts[partnerId] = (st.partnerCounts[partnerId] ?? 0) + 1;
          st.lastPartnerId = partnerId;
        }

        // Opponents
        for (const oppId of opponents) {
          st.opponentCounts[oppId] = (st.opponentCounts[oppId] ?? 0) + 1;
        }
      }
    };

    recordSide(teamA, teamB, 'teamA');
    recordSide(teamB, teamA, 'teamB');
  }

  // Mark currently playing players
  for (const court of session.courts) {
    if (!court.currentMatch) continue;
    const allInMatch = [
      ...court.currentMatch.teamA,
      ...court.currentMatch.teamB,
    ];
    for (const pid of allInMatch) {
      const st = statsMap[pid];
      if (st) {
        st.isOnCourt = true;
        st.currentCourtId = court.id;
      }
    }
  }

  return statsMap;
}

function compareStandingMetrics(
  a: Omit<RankedStanding, 'rank'>,
  b: Omit<RankedStanding, 'rank'>,
  hasAnyScoredMatches: boolean,
): number {
  if (hasAnyScoredMatches) {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (Math.abs(b.winRate - a.winRate) > 1e-9) return b.winRate - a.winRate;
    if (b.pointDiff !== a.pointDiff) return b.pointDiff - a.pointDiff;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
  }
  if (b.gamesPlayed !== a.gamesPlayed) return b.gamesPlayed - a.gamesPlayed;
  return a.label.localeCompare(b.label);
}

function isTiedMetric(
  a: Omit<RankedStanding, 'rank'>,
  b: Omit<RankedStanding, 'rank'>,
  hasAnyScoredMatches: boolean,
): boolean {
  if (hasAnyScoredMatches) {
    return (
      a.wins === b.wins &&
      Math.abs(a.winRate - b.winRate) <= 1e-9 &&
      a.pointDiff === b.pointDiff &&
      a.pointsFor === b.pointsFor &&
      a.gamesPlayed === b.gamesPlayed
    );
  }
  return a.gamesPlayed === b.gamesPlayed;
}

function assignCompetitionRanks(
  entries: Array<Omit<RankedStanding, 'rank'>>,
  hasAnyScoredMatches: boolean,
): RankedStanding[] {
  const sorted = [...entries].sort((a, b) =>
    compareStandingMetrics(a, b, hasAnyScoredMatches),
  );

  const ranked: RankedStanding[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const prev = i > 0 ? sorted[i - 1] : null;
    const rank =
      prev && isTiedMetric(prev, sorted[i], hasAnyScoredMatches)
        ? ranked[i - 1].rank
        : i + 1;
    ranked.push({ ...sorted[i], rank });
  }
  return ranked;
}

export function hasScoredMatches(session: Session): boolean {
  return session.matchHistory.some((m) => m.winner !== undefined);
}

export function computePlayerRankings(
  session: Session,
  clubId?: string,
): RankedStanding[] {
  const stats = computePlayerStats(session);
  const scored = hasScoredMatches(session);
  const filteredPlayers = clubId
    ? session.players.filter((p) => p.clubId === clubId)
    : session.players;

  const entries: Array<Omit<RankedStanding, 'rank'>> = filteredPlayers.map(
    (p) => {
      const st = stats[p.id];
      return {
        id: p.id,
        label: p.name,
        playerIds: [p.id],
        clubId: p.clubId,
        gamesPlayed: st?.gamesPlayed ?? 0,
        wins: st?.wins ?? 0,
        losses: st?.losses ?? 0,
        draws: st?.draws ?? 0,
        scoredGames: st?.scoredGames ?? 0,
        winRate: st?.winRate ?? 0,
        pointsFor: st?.pointsFor ?? 0,
        pointsAgainst: st?.pointsAgainst ?? 0,
        pointDiff: st?.pointDiff ?? 0,
        isPaused: p.status === 'paused',
      };
    },
  );

  return assignCompetitionRanks(entries, scored);
}

export function computePairRankings(
  session: Session,
  clubId?: string,
): RankedStanding[] {
  if (session.mode !== 'doubles' || session.partnerMode !== 'fixed') {
    return [];
  }

  const playerById = new Map(session.players.map((p) => [p.id, p]));
  const scored = hasScoredMatches(session);

  const entries: Array<Omit<RankedStanding, 'rank'>> = [];

  for (const pair of session.pairs) {
    const [p1Id, p2Id] = pair.playerIds;
    const p1 = playerById.get(p1Id);
    const p2 = playerById.get(p2Id);
    if (!p1 || !p2) continue;

    const pairClubId = pair.clubId ?? p1.clubId;
    if (clubId && pairClubId !== clubId) continue;

    let gamesPlayed = 0;
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let scoredGames = 0;
    let pointsFor = 0;
    let pointsAgainst = 0;

    for (const match of session.matchHistory) {
      const onA =
        match.teamA.includes(p1Id) && match.teamA.includes(p2Id);
      const onB =
        match.teamB.includes(p1Id) && match.teamB.includes(p2Id);
      if (!onA && !onB) continue;

      const sideKey = onA ? 'teamA' : 'teamB';
      gamesPlayed += 1;

      if (match.score) {
        pointsFor += onA ? match.score.teamA : match.score.teamB;
        pointsAgainst += onA ? match.score.teamB : match.score.teamA;
      }

      if (match.winner) {
        scoredGames += 1;
        if (match.winner === 'draw') draws += 1;
        else if (match.winner === sideKey) wins += 1;
        else losses += 1;
      }
    }

    entries.push({
      id: pair.id,
      label: `${p1.name} & ${p2.name}`,
      playerIds: [p1Id, p2Id],
      clubId: pairClubId,
      gamesPlayed,
      wins,
      losses,
      draws,
      scoredGames,
      winRate: scoredGames > 0 ? wins / scoredGames : 0,
      pointsFor,
      pointsAgainst,
      pointDiff: pointsFor - pointsAgainst,
      isPaused: p1.status === 'paused' || p2.status === 'paused',
    });
  }

  return assignCompetitionRanks(entries, scored);
}

export function computeClubStandings(
  session: Session,
): [ClubStanding, ClubStanding] | null {
  const clubs = getSessionClubs(session);
  if (!clubs) return null;

  const [clubA, clubB] = clubs;
  const playerClubById = new Map(session.players.map((p) => [p.id, p.clubId]));

  const standingA: ClubStanding = {
    clubId: clubA.id,
    clubName: clubA.name,
    clubIndex: 0,
    matchesPlayed: 0,
    matchesWon: 0,
    matchesLost: 0,
    matchesDrawn: 0,
    scoredMatches: 0,
    gamesFor: 0,
    gamesAgainst: 0,
    gamesDiff: 0,
    winRate: 0,
  };

  const standingB: ClubStanding = {
    clubId: clubB.id,
    clubName: clubB.name,
    clubIndex: 1,
    matchesPlayed: 0,
    matchesWon: 0,
    matchesLost: 0,
    matchesDrawn: 0,
    scoredMatches: 0,
    gamesFor: 0,
    gamesAgainst: 0,
    gamesDiff: 0,
    winRate: 0,
  };

  for (const match of session.matchHistory) {
    // Detect which side belongs to clubA vs clubB (teamA is always clubA in sparring)
    const teamAClub = match.teamA.map((id) => playerClubById.get(id)).find(Boolean);
    const teamAIsClubB = teamAClub === clubB.id;
    const sideAStanding = teamAIsClubB ? standingB : standingA;
    const sideBStanding = teamAIsClubB ? standingA : standingB;

    sideAStanding.matchesPlayed += 1;
    sideBStanding.matchesPlayed += 1;

    if (match.score) {
      sideAStanding.gamesFor += match.score.teamA;
      sideAStanding.gamesAgainst += match.score.teamB;
      sideBStanding.gamesFor += match.score.teamB;
      sideBStanding.gamesAgainst += match.score.teamA;
    }

    if (match.winner) {
      sideAStanding.scoredMatches += 1;
      sideBStanding.scoredMatches += 1;
      if (match.winner === 'teamA') {
        sideAStanding.matchesWon += 1;
        sideBStanding.matchesLost += 1;
      } else if (match.winner === 'teamB') {
        sideBStanding.matchesWon += 1;
        sideAStanding.matchesLost += 1;
      } else if (match.winner === 'draw') {
        sideAStanding.matchesDrawn += 1;
        sideBStanding.matchesDrawn += 1;
      }
    }
  }

  for (const st of [standingA, standingB]) {
    st.gamesDiff = st.gamesFor - st.gamesAgainst;
    st.winRate = st.scoredMatches > 0 ? st.matchesWon / st.scoredMatches : 0;
  }

  return [standingA, standingB];
}

export function formatSparringHeadline(session: Session): string | null {
  const standings = computeClubStandings(session);
  if (!standings) return null;
  const [a, b] = standings;
  if (a.scoredMatches === 0) {
    return `${a.clubName} vs ${b.clubName}`;
  }
  return `${a.clubName} ${a.matchesWon} – ${b.matchesWon} ${b.clubName}`;
}

/**
 * Computes the equal-rate scheduling offset for a player joining mid-session.
 * Uses the minimum effective games (completed + existing offset) among existing
 * active players (scoped to the player's club in sparring sessions) so latecomers
 * enter the rotation smoothly at the same play rate.
 */
export function computeLatecomerOffset(
  session: Session,
  clubId?: string,
): number {
  const activePlayers = session.players.filter(
    (p) =>
      p.status === 'active' &&
      (!clubId || !isSparringSession(session) || p.clubId === clubId),
  );
  if (activePlayers.length === 0 || session.matchHistory.length === 0) {
    return 0;
  }

  const stats = computePlayerStats(session);
  let minEffective = Infinity;
  for (const player of activePlayers) {
    const eff = stats[player.id]?.effectiveGames ?? 0;
    if (eff < minEffective) {
      minEffective = eff;
    }
  }
  return Number.isFinite(minEffective) ? minEffective : 0;
}

export function getFairnessSummary(
  session: Session,
  clubId?: string,
): {
  minGames: number;
  maxGames: number;
  spread: number;
  minEffective: number;
  maxEffective: number;
  effectiveSpread: number;
} {
  const activePlayers = session.players.filter(
    (p) => p.status === 'active' && (!clubId || p.clubId === clubId),
  );
  if (activePlayers.length === 0) {
    return {
      minGames: 0,
      maxGames: 0,
      spread: 0,
      minEffective: 0,
      maxEffective: 0,
      effectiveSpread: 0,
    };
  }

  const stats = computePlayerStats(session);
  const games = activePlayers.map((p) => stats[p.id]?.gamesPlayed ?? 0);
  const effective = activePlayers.map((p) => stats[p.id]?.effectiveGames ?? 0);

  const minGames = Math.min(...games);
  const maxGames = Math.max(...games);
  const minEffective = Math.min(...effective);
  const maxEffective = Math.max(...effective);

  return {
    minGames,
    maxGames,
    spread: maxGames - minGames,
    minEffective,
    maxEffective,
    effectiveSpread: maxEffective - minEffective,
  };
}
