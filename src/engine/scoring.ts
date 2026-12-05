import type { LiveMatchScore, LiveScoreSnapshot, TennisPoint } from '../types';

export const TENNIS_POINTS: TennisPoint[] = ['0', '15', '30', '40', 'AD'];

const MAX_SCORE_HISTORY = 40;

const TENNIS_POINT_SET = new Set<string>(TENNIS_POINTS);

function sanitizeTennisPoint(raw: unknown): TennisPoint {
  return typeof raw === 'string' && TENNIS_POINT_SET.has(raw)
    ? (raw as TennisPoint)
    : '0';
}

function sanitizeGames(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

export function createInitialLiveScore(noAd = false): LiveMatchScore {
  return {
    gamesA: 0,
    gamesB: 0,
    pointsA: '0',
    pointsB: '0',
    noAd,
    history: [],
  };
}

/**
 * Normalizes a potentially partial or missing live score object (for example
 * from a newly started match or a serialized live-share payload) into a valid
 * LiveMatchScore so spectators always have concrete games and points to render.
 */
export function normalizeLiveScore(
  raw?: Partial<LiveMatchScore> | null,
): LiveMatchScore {
  if (!raw || typeof raw !== 'object') {
    return createInitialLiveScore();
  }
  const noAd = Boolean(raw.noAd);
  let pointsA = sanitizeTennisPoint(raw.pointsA);
  let pointsB = sanitizeTennisPoint(raw.pointsB);
  if (noAd) {
    if (pointsA === 'AD') pointsA = '40';
    if (pointsB === 'AD') pointsB = '40';
  }
  const history = Array.isArray(raw.history)
    ? raw.history
        .filter((snap): snap is LiveScoreSnapshot => Boolean(snap) && typeof snap === 'object')
        .map((snap) => ({
          gamesA: sanitizeGames(snap.gamesA),
          gamesB: sanitizeGames(snap.gamesB),
          pointsA: sanitizeTennisPoint(snap.pointsA),
          pointsB: sanitizeTennisPoint(snap.pointsB),
        }))
    : [];

  return {
    gamesA: sanitizeGames(raw.gamesA),
    gamesB: sanitizeGames(raw.gamesB),
    pointsA,
    pointsB,
    noAd,
    history,
  };
}

function pushSnapshot(score: LiveMatchScore): LiveScoreSnapshot[] {
  const snap: LiveScoreSnapshot = {
    gamesA: score.gamesA,
    gamesB: score.gamesB,
    pointsA: score.pointsA,
    pointsB: score.pointsB,
  };
  return [...score.history.slice(-(MAX_SCORE_HISTORY - 1)), snap];
}

function nextStandardPoint(p: TennisPoint): TennisPoint {
  switch (p) {
    case '0':
      return '15';
    case '15':
      return '30';
    case '30':
      return '40';
    default:
      return p;
  }
}

export function awardTennisPoint(
  current: LiveMatchScore,
  side: 'teamA' | 'teamB',
): LiveMatchScore {
  const history = pushSnapshot(current);
  const myPts = side === 'teamA' ? current.pointsA : current.pointsB;
  const oppPts = side === 'teamA' ? current.pointsB : current.pointsA;

  let nextGamesA = current.gamesA;
  let nextGamesB = current.gamesB;
  let nextMyPts: TennisPoint = myPts;
  let nextOppPts: TennisPoint = oppPts;

  if (myPts === '0' || myPts === '15' || myPts === '30') {
    nextMyPts = nextStandardPoint(myPts);
  } else if (myPts === '40') {
    if (oppPts === 'AD') {
      // Opponent loses advantage -> back to Deuce (40 - 40)
      nextMyPts = '40';
      nextOppPts = '40';
    } else if (oppPts === '40') {
      if (current.noAd) {
        // Sudden-death deciding point wins the game
        if (side === 'teamA') nextGamesA += 1;
        else nextGamesB += 1;
        nextMyPts = '0';
        nextOppPts = '0';
      } else {
        // Advantage
        nextMyPts = 'AD';
        nextOppPts = '40';
      }
    } else {
      // Won game cleanly (40 vs 0/15/30)
      if (side === 'teamA') nextGamesA += 1;
      else nextGamesB += 1;
      nextMyPts = '0';
      nextOppPts = '0';
    }
  } else if (myPts === 'AD') {
    // Advantage wins the game
    if (side === 'teamA') nextGamesA += 1;
    else nextGamesB += 1;
    nextMyPts = '0';
    nextOppPts = '0';
  }

  return {
    ...current,
    gamesA: nextGamesA,
    gamesB: nextGamesB,
    pointsA: side === 'teamA' ? nextMyPts : nextOppPts,
    pointsB: side === 'teamA' ? nextOppPts : nextMyPts,
    history,
  };
}

export function setLivePointDirect(
  current: LiveMatchScore,
  side: 'teamA' | 'teamB',
  point: TennisPoint,
): LiveMatchScore {
  const currentSidePoint = side === 'teamA' ? current.pointsA : current.pointsB;
  if (currentSidePoint === point) return current;

  const history = pushSnapshot(current);
  let nextA = side === 'teamA' ? point : current.pointsA;
  let nextB = side === 'teamB' ? point : current.pointsB;

  // Keep Advantage valid (opponent must be at 40, never both AD)
  if (point === 'AD') {
    if (side === 'teamA') {
      nextB = '40';
    } else {
      nextA = '40';
    }
  } else if (side === 'teamA' && current.pointsB === 'AD' && point !== '40') {
    nextB = '40';
  } else if (side === 'teamB' && current.pointsA === 'AD' && point !== '40') {
    nextA = '40';
  }

  return {
    ...current,
    pointsA: nextA,
    pointsB: nextB,
    noAd: point === 'AD' ? false : current.noAd,
    history,
  };
}

export function stepDownTennisPoint(
  current: LiveMatchScore,
  side: 'teamA' | 'teamB',
): LiveMatchScore {
  const pt = side === 'teamA' ? current.pointsA : current.pointsB;
  switch (pt) {
    case 'AD':
      return setLivePointDirect(current, side, '40');
    case '40':
      return setLivePointDirect(current, side, '30');
    case '30':
      return setLivePointDirect(current, side, '15');
    case '15':
      return setLivePointDirect(current, side, '0');
    default:
      return current;
  }
}

export function adjustLiveGames(
  current: LiveMatchScore,
  side: 'teamA' | 'teamB',
  delta: number,
): LiveMatchScore {
  const nextVal = Math.max(
    0,
    (side === 'teamA' ? current.gamesA : current.gamesB) + delta,
  );
  if (
    (side === 'teamA' && nextVal === current.gamesA) ||
    (side === 'teamB' && nextVal === current.gamesB)
  ) {
    return current;
  }

  return {
    ...current,
    gamesA: side === 'teamA' ? nextVal : current.gamesA,
    gamesB: side === 'teamB' ? nextVal : current.gamesB,
    history: pushSnapshot(current),
  };
}

export function toggleLiveNoAd(current: LiveMatchScore): LiveMatchScore {
  const nextNoAd = !current.noAd;
  return {
    ...current,
    noAd: nextNoAd,
    pointsA: nextNoAd && current.pointsA === 'AD' ? '40' : current.pointsA,
    pointsB: nextNoAd && current.pointsB === 'AD' ? '40' : current.pointsB,
  };
}

export function resetLivePoints(current: LiveMatchScore): LiveMatchScore {
  if (current.pointsA === '0' && current.pointsB === '0') return current;
  return {
    ...current,
    pointsA: '0',
    pointsB: '0',
    history: pushSnapshot(current),
  };
}

export function undoLiveScore(current: LiveMatchScore): LiveMatchScore {
  if (current.history.length === 0) return current;
  const prev = current.history[current.history.length - 1];
  return {
    ...current,
    gamesA: prev.gamesA,
    gamesB: prev.gamesB,
    pointsA: prev.pointsA,
    pointsB: prev.pointsB,
    history: current.history.slice(0, -1),
  };
}

export function hasNonZeroLiveScore(score?: LiveMatchScore): boolean {
  if (!score) return false;
  return (
    score.gamesA > 0 ||
    score.gamesB > 0 ||
    score.pointsA !== '0' ||
    score.pointsB !== '0'
  );
}

export function hasNonZeroLivePoints(score?: LiveMatchScore): boolean {
  if (!score) return false;
  return score.pointsA !== '0' || score.pointsB !== '0';
}

export interface LiveScoreTeamLabels {
  teamA?: string;
  teamB?: string;
}

export function getLivePointStatusLabel(
  score: LiveMatchScore,
  teamLabels?: LiveScoreTeamLabels,
): string | null {
  if (score.pointsA === '40' && score.pointsB === '40') {
    return score.noAd ? 'Deciding Point' : 'Deuce';
  }
  if (score.pointsA === 'AD') {
    return `Adv ${teamLabels?.teamA?.trim() || 'Team A'}`;
  }
  if (score.pointsB === 'AD') {
    return `Adv ${teamLabels?.teamB?.trim() || 'Team B'}`;
  }
  return null;
}

export function formatLivePointLabel(
  score: LiveMatchScore,
  teamLabels?: LiveScoreTeamLabels,
): string {
  if (score.pointsA === '40' && score.pointsB === '40') {
    return score.noAd ? 'Deciding Pt (40–40)' : 'Deuce (40–40)';
  }
  if (score.pointsA === 'AD') {
    return `Adv ${teamLabels?.teamA?.trim() || 'Team A'}`;
  }
  if (score.pointsB === 'AD') {
    return `Adv ${teamLabels?.teamB?.trim() || 'Team B'}`;
  }
  return `${score.pointsA} – ${score.pointsB}`;
}
