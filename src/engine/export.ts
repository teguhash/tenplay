import type { Session } from '../types';
import {
  computePairRankings,
  computePlayerRankings,
  hasScoredMatches,
} from './stats';

export function formatSessionSummary(session: Session): string {
  const nameById = new Map(session.players.map((p) => [p.id, p.name]));
  const nameOf = (id: string) => nameById.get(id) ?? 'Unknown';
  const scored = hasScoredMatches(session);
  const isFixedDoubles =
    session.mode === 'doubles' && session.partnerMode === 'fixed';

  const standings = isFixedDoubles
    ? computePairRankings(session)
    : computePlayerRankings(session);

  const modeLabel =
    session.mode === 'singles'
      ? 'Singles'
      : `Doubles (${session.partnerMode === 'fixed' ? 'Fixed Partners' : 'Randomized Partners'})`;

  const title = session.name
    ? `🎾 ${session.name} (${session.status === 'finished' ? 'Final Results' : 'Tenplay'})`
    : `🎾 Tenplay ${session.status === 'finished' ? 'Final Results' : 'Session Summary'}`;

  const lines: string[] = [
    title,
    `Mode: ${modeLabel} · ${session.courts.length} Court${session.courts.length === 1 ? '' : 's'} · ${session.matchHistory.length} Matches`,
    '',
    isFixedDoubles ? 'Pair Rankings:' : 'Rankings:',
  ];

  for (const row of standings) {
    const medal =
      row.rank === 1 ? '🥇 ' : row.rank === 2 ? '🥈 ' : row.rank === 3 ? '🥉 ' : `#${row.rank} `;
    const record =
      scored && row.scoredGames > 0
        ? ` · ${row.wins}W-${row.losses}L${row.draws > 0 ? `-${row.draws}D` : ''}`
        : '';
    const diff =
      row.pointsFor > 0 || row.pointsAgainst > 0
        ? ` (${row.pointDiff >= 0 ? '+' : ''}${row.pointDiff})`
        : '';
    const paused = row.isPaused ? ' [Paused]' : '';
    lines.push(
      `${medal}${row.label}: ${row.gamesPlayed}g${record}${diff}${paused}`,
    );
  }

  if (session.matchHistory.length > 0) {
    lines.push('', 'Matches:');
    for (const match of session.matchHistory) {
      const teamA = match.teamA.map(nameOf).join(' & ');
      const teamB = match.teamB.map(nameOf).join(' & ');
      const ptsSuffix = match.partialPoints
        ? ` (${match.partialPoints.teamA}-${match.partialPoints.teamB})`
        : '';
      const unfinishedTag = match.unfinished ? ' [Unfinished]' : '';
      const scoreText = match.score
        ? ` [${match.score.teamA}-${match.score.teamB}${ptsSuffix}]${unfinishedTag}`
        : match.partialPoints
          ? ` [${match.partialPoints.teamA}-${match.partialPoints.teamB}]${unfinishedTag}`
          : match.winner === 'teamA'
            ? ` (Winner: ${teamA})`
            : match.winner === 'teamB'
              ? ` (Winner: ${teamB})`
              : '';
      const roundPrefix = match.roundNumber ? `R${match.roundNumber} · ` : '';
      lines.push(
        `${match.sequence}. ${roundPrefix}${match.courtName}: ${teamA} vs ${teamB}${scoreText}`,
      );
    }
  }

  return lines.join('\n');
}
