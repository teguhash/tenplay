export type SessionType = 'regular' | 'sparring';

export type MatchMode = 'singles' | 'doubles';

export type PartnerMode = 'fixed' | 'random';

export type CourtFlowMode = 'independent' | 'synchronized';

export type PlayerStatus = 'active' | 'paused';

export type SessionStatus = 'active' | 'finished';

export type MatchWinner = 'teamA' | 'teamB' | 'draw';

export interface Club {
  id: string;
  name: string;
}

export type TennisPoint = '0' | '15' | '30' | '40' | 'AD';

export interface LiveScoreSnapshot {
  gamesA: number;
  gamesB: number;
  pointsA: TennisPoint;
  pointsB: TennisPoint;
}

export interface LiveMatchScore extends LiveScoreSnapshot {
  noAd: boolean;
  history: LiveScoreSnapshot[];
}

export interface Player {
  id: string;
  name: string;
  status: PlayerStatus;
  joinedAt: number;
  /**
   * Equal-rate baseline offset for players joining mid-session.
   * Effective games for scheduling = completedGames + schedulingOffset.
   */
  schedulingOffset: number;
  /**
   * Club membership for sparring sessions.
   */
  clubId?: string;
}

export interface FixedPair {
  id: string;
  playerIds: [string, string];
  /**
   * Club membership for sparring sessions (both players share this club).
   */
  clubId?: string;
}

export interface MatchScore {
  teamA: number;
  teamB: number;
}

export interface PartialPoints {
  teamA: TennisPoint;
  teamB: TennisPoint;
}

export interface ActiveMatch {
  id: string;
  courtId: string;
  mode: MatchMode;
  teamA: string[];
  teamB: string[];
  startedAt: number;
  roundNumber?: number;
  /**
   * Live / temporary tennis score tracked while the match is in progress.
   */
  liveScore?: LiveMatchScore;
  /**
   * Player groups (see getGroupKey) this court was rerolled away from, so repeated
   * rerolls keep offering new sets of players instead of bouncing back.
   */
  rerolledAwayGroups?: string[];
}

export interface PausedMatch {
  id: string;
  mode: MatchMode;
  teamA: string[];
  teamB: string[];
  startedAt: number;
  pausedAt: number;
  courtName: string;
  roundNumber?: number;
  liveScore: LiveMatchScore;
}

export interface CompletedMatch {
  id: string;
  sequence: number;
  courtId: string;
  courtName: string;
  mode: MatchMode;
  teamA: string[];
  teamB: string[];
  score?: MatchScore;
  partialPoints?: PartialPoints;
  unfinished?: boolean;
  winner?: MatchWinner;
  startedAt: number;
  completedAt: number;
  roundNumber?: number;
}

export interface Court {
  id: string;
  name: string;
  currentMatch: ActiveMatch | null;
  /**
   * Reserved for future per-court singles/doubles override support.
   * When omitted, the court inherits session.mode.
   */
  modeOverride?: MatchMode;
  /**
   * In synchronized mode, tracks the latest round this court already completed
   * so it waits until the next round starts.
   */
  completedRoundNumber?: number;
}

export interface Session {
  version: number;
  id: string;
  name?: string;
  sessionType: SessionType;
  clubs?: Club[];
  createdAt: number;
  status: SessionStatus;
  finishedAt?: number;
  mode: MatchMode;
  partnerMode: PartnerMode;
  courtFlow: CourtFlowMode;
  autoAssignNext: boolean;
  scheduleSeed: number;
  currentRound: number;
  players: Player[];
  pairs: FixedPair[];
  courts: Court[];
  pausedMatches?: PausedMatch[];
  matchHistory: CompletedMatch[];
  /**
   * Host-computed Up Next forecast, attached only to live/snapshot share payloads
   * so spectators show exactly what the host sees (even on a different app build).
   */
  sharedUpcoming?: SharedUpcoming;
}

export interface SharedUpcoming {
  matches: UpcomingMatchPreview[];
  rounds: UpcomingRoundPreview[];
}

export interface PlayerStats {
  playerId: string;
  gamesPlayed: number;
  effectiveGames: number;
  wins: number;
  losses: number;
  draws: number;
  scoredGames: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  winRate: number;
  lastPlayedSeq: number;
  isOnCourt: boolean;
  currentCourtId: string | null;
  partnerCounts: Record<string, number>;
  opponentCounts: Record<string, number>;
  lastPartnerId: string | null;
  lastOpponentIds: string[];
}

export interface RankedStanding {
  rank: number;
  id: string;
  label: string;
  playerIds: string[];
  clubId?: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  scoredGames: number;
  winRate: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  isPaused: boolean;
}

export interface ClubStanding {
  clubId: string;
  clubName: string;
  clubIndex: 0 | 1;
  matchesPlayed: number;
  matchesWon: number;
  matchesLost: number;
  matchesDrawn: number;
  scoredMatches: number;
  gamesFor: number;
  gamesAgainst: number;
  gamesDiff: number;
  winRate: number;
}

export interface UpcomingMatchPreview {
  order: number;
  courtId: string;
  courtName: string;
  mode: MatchMode;
  teamA: string[];
  teamB: string[];
  /**
   * True when all players in this upcoming match are currently idle on the bench.
   */
  readyNow: boolean;
  /**
   * Optional human label explaining when this match will start (e.g., "Ready now" or "After Court 1").
   */
  note: string;
  roundNumber?: number;
}

export interface UpcomingRoundPreview {
  roundNumber: number;
  matches: UpcomingMatchPreview[];
  restingPlayerIds: string[];
}

export interface SetupConfig {
  name?: string;
  sessionType?: SessionType;
  clubs?: Club[];
  mode: MatchMode;
  partnerMode: PartnerMode;
  courtFlow: CourtFlowMode;
  autoAssignNext?: boolean;
  courtNames: string[];
  playerNames: string[];
  /**
   * Optional club assignment per player (parallel to playerNames) for sparring sessions.
   */
  playerClubIds?: string[];
  /**
   * Optional explicit pairs by index into playerNames for fixed doubles.
   */
  pairIndices?: Array<[number, number]>;
}
