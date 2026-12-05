import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileJson,
  Home,
  Medal,
  PauseCircle,
  PlusCircle,
  Radio,
  Scale,
  Share2,
  Swords,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { MatchScore, MatchWinner, Session } from '../types';
import {
  computeClubStandings,
  computePairRankings,
  computePlayerRankings,
  getClubById,
  getClubIndex,
  getFairnessSummary,
  getSessionClubs,
  hasScoredMatches,
} from '../engine/stats';
import { formatLivePointLabel } from '../engine/scoring';
import { formatSessionSummary } from '../engine/export';
import { HistoryPanel } from './HistoryPanel';

interface SessionResultsViewProps {
  session: Session;
  isArchivedView?: boolean;
  onGoHome: () => void;
  onBackOrResume: () => void;
  onNewSession: () => void;
  onExportJson: () => void;
  onOpenTransfer: (tab?: 'transfer' | 'past') => void;
  onOpenShare?: () => void;
  isLiveSharing?: boolean;
  onUndoLastMatch: () => void;
  onUpdateMatchResult: (
    matchId: string,
    result: { score?: MatchScore; winner?: MatchWinner },
  ) => void;
  onCompletePausedMatch?: (pausedMatchId: string) => void;
  onDiscardPausedMatch?: (pausedMatchId: string) => void;
}

function formatSessionDuration(startMs: number, endMs: number): string {
  const totalMins = Math.max(1, Math.round((endMs - startMs) / 60000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export function SessionResultsView({
  session,
  isArchivedView = false,
  onGoHome,
  onBackOrResume,
  onNewSession,
  onExportJson,
  onOpenTransfer,
  onOpenShare,
  isLiveSharing = false,
  onUndoLastMatch,
  onUpdateMatchResult,
  onCompletePausedMatch,
  onDiscardPausedMatch,
}: SessionResultsViewProps) {
  const isFixedDoubles =
    session.mode === 'doubles' && session.partnerMode === 'fixed';
  const [rankingView, setRankingView] = useState<'pairs' | 'players'>(
    isFixedDoubles ? 'pairs' : 'players',
  );
  const [clubFilter, setClubFilter] = useState<string>('all');
  const [copied, setCopied] = useState(false);

  const clubs = useMemo(() => getSessionClubs(session), [session]);
  const clubStandings = useMemo(
    () => computeClubStandings(session),
    [session],
  );
  const activeClubFilter =
    clubs && clubFilter !== 'all' && clubs.some((c) => c.id === clubFilter)
      ? clubFilter
      : undefined;

  const playerById = useMemo(
    () => new Map(session.players.map((p) => [p.id, p])),
    [session.players],
  );
  const scored = useMemo(() => hasScoredMatches(session), [session]);
  const fairness = useMemo(() => getFairnessSummary(session), [session]);
  const sparringFairness = useMemo(
    () =>
      clubs
        ? ([
            getFairnessSummary(session, clubs[0].id),
            getFairnessSummary(session, clubs[1].id),
          ] as const)
        : null,
    [session, clubs],
  );

  const playerRankings = useMemo(
    () => computePlayerRankings(session, activeClubFilter),
    [session, activeClubFilter],
  );
  const pairRankings = useMemo(
    () => computePairRankings(session, activeClubFilter),
    [session, activeClubFilter],
  );

  const allPlayerRankings = useMemo(
    () => computePlayerRankings(session),
    [session],
  );
  const allPairRankings = useMemo(
    () => computePairRankings(session),
    [session],
  );

  const standings =
    isFixedDoubles && rankingView === 'pairs' ? pairRankings : playerRankings;
  const overallStandings =
    isFixedDoubles && rankingView === 'pairs'
      ? allPairRankings
      : allPlayerRankings;

  const champions = useMemo(() => {
    if (session.matchHistory.length === 0) return [];
    return overallStandings.filter((s) => s.rank === 1);
  }, [overallStandings, session.matchHistory.length]);

  const podiumTop = useMemo(() => {
    if (session.matchHistory.length === 0) return [];
    return overallStandings.filter((s) => s.rank <= 3).slice(0, 6);
  }, [overallStandings, session.matchHistory.length]);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(formatSessionSummary(session));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission issues
    }
  };

  const durationText = formatSessionDuration(
    session.createdAt,
    session.finishedAt ?? Date.now(),
  );

  const baseModeLabel =
    session.mode === 'singles'
      ? 'Singles'
      : `Doubles · ${session.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'}`;
  const modeLabel = clubs ? `Sparring · ${baseModeLabel}` : baseModeLabel;

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      {/* Header */}
      <header className="bg-emerald-950 pt-[env(safe-area-inset-top)] text-white shadow-sm">
        <div className="mx-auto max-w-4xl px-4 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-300 text-emerald-950 shadow-sm">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">
                  {session.name
                    ? session.name
                    : isArchivedView
                      ? 'Past Session Results'
                      : 'Session Final Results'}
                </h1>
                <p className="text-xs text-emerald-200">
                  {session.name
                    ? `${isArchivedView ? 'Past Session' : 'Final Results'} · `
                    : ''}
                  {modeLabel} · {session.matchHistory.length} match
                  {session.matchHistory.length === 1 ? '' : 'es'} ·{' '}
                  {durationText}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3.5 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
              >
                <Home className="h-3.5 w-3.5 text-lime-300" />
                Home
              </button>
              <button
                type="button"
                onClick={onBackOrResume}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3.5 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {isArchivedView ? 'Past Sessions' : 'Resume Play'}
              </button>
              <button
                type="button"
                onClick={onExportJson}
                title="Download this session as JSON"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
              >
                <Download className="h-3.5 w-3.5 text-lime-300" />
                <span className="hidden sm:inline">Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTransfer('past')}
                title="Import, export, or browse past sessions"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
              >
                <FileJson className="h-3.5 w-3.5 text-lime-300" />
                <span className="hidden sm:inline">Sessions</span>
              </button>
              {onOpenShare && (
                <button
                  type="button"
                  onClick={onOpenShare}
                  title={
                    isLiveSharing
                      ? 'Live link is active — tap to copy or manage'
                      : 'Share link with players'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    isLiveSharing
                      ? 'bg-emerald-800 text-lime-200 ring-1 ring-lime-300/60 hover:bg-emerald-700'
                      : 'bg-emerald-900 text-emerald-100 hover:bg-emerald-800'
                  }`}
                >
                  {isLiveSharing ? (
                    <>
                      <span className="h-2 w-2 animate-pulse rounded-full bg-lime-300" />
                      <Radio className="h-3.5 w-3.5 text-lime-300" />
                      <span className="hidden sm:inline">Live Link</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5 text-lime-300" />
                      <span className="hidden sm:inline">Share Link</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 rounded-xl bg-lime-300 px-3.5 py-2 text-xs font-extrabold text-emerald-950 transition hover:bg-lime-200"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Share Results
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-6">
        {/* Sparring Club vs Club Scoreboard */}
        {clubs && clubStandings && (() => {
          const [clubA, clubB] = clubStandings;
          const hasGames = clubA.gamesFor > 0 || clubB.gamesFor > 0;
          const clubWinner =
            clubA.scoredMatches === 0
              ? null
              : clubA.matchesWon > clubB.matchesWon
                ? clubA
                : clubB.matchesWon > clubA.matchesWon
                  ? clubB
                  : 'draw';

          return (
            <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-sky-50/70 p-5 shadow-xs">
              <div className="flex flex-col items-center text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-lime-200">
                  <Swords className="h-3.5 w-3.5" />
                  {clubWinner === null
                    ? 'Sparring Result'
                    : clubWinner === 'draw'
                      ? 'Sparring Draw'
                      : `${clubWinner.clubName} Wins!`}
                </span>

                <div className="mt-4 grid w-full max-w-xl grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-center">
                    <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                      <span className="h-2 w-2 rounded-full bg-emerald-600" />
                      <span className="truncate">{clubA.clubName}</span>
                    </div>
                    <div className="mt-1 font-mono text-3xl font-black text-emerald-950 sm:text-4xl">
                      {clubA.matchesWon}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-emerald-800/80">
                      {clubA.matchesWon === 1 ? 'match won' : 'matches won'}
                    </div>
                    {hasGames && (
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-900">
                        {clubA.gamesFor}g (
                        {clubA.gamesDiff >= 0
                          ? `+${clubA.gamesDiff}`
                          : clubA.gamesDiff}
                        )
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-center">
                    <span className="text-lg font-black text-stone-400">–</span>
                    {clubA.matchesDrawn > 0 && (
                      <span className="mt-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                        {clubA.matchesDrawn}D
                      </span>
                    )}
                  </div>

                  <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-center">
                    <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-800">
                      <span className="h-2 w-2 rounded-full bg-sky-600" />
                      <span className="truncate">{clubB.clubName}</span>
                    </div>
                    <div className="mt-1 font-mono text-3xl font-black text-sky-950 sm:text-4xl">
                      {clubB.matchesWon}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-sky-800/80">
                      {clubB.matchesWon === 1 ? 'match won' : 'matches won'}
                    </div>
                    {hasGames && (
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-900">
                        {clubB.gamesFor}g (
                        {clubB.gamesDiff >= 0
                          ? `+${clubB.gamesDiff}`
                          : clubB.gamesDiff}
                        )
                      </div>
                    )}
                  </div>
                </div>

                {clubA.scoredMatches === 0 && session.matchHistory.length > 0 && (
                  <p className="mt-3 text-xs text-stone-500">
                    Add scores or winners in the match log below to compute the
                    club score.
                  </p>
                )}
              </div>
            </section>
          );
        })()}

        {/* Winners / Champion Banner */}
        {champions.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-lime-50 p-5 shadow-xs">
            <div className="flex flex-col items-center text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-900">
                <Trophy className="h-3.5 w-3.5 text-amber-600" />
                {scored
                  ? champions.length > 1
                    ? 'Co-Champions'
                    : 'Session Winner'
                  : 'Most Games Played'}
              </span>

              <h2 className="mt-3 text-2xl font-black tracking-tight text-emerald-950 sm:text-3xl">
                {champions.map((c) => c.label).join(' & ')}
              </h2>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs font-bold text-stone-600">
                {scored && champions[0].scoredGames > 0 && (
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-900">
                    {champions[0].wins}W – {champions[0].losses}L
                    {champions[0].draws > 0 ? ` – ${champions[0].draws}D` : ''} (
                    {Math.round(champions[0].winRate * 100)}%)
                  </span>
                )}
                <span className="rounded-full bg-stone-100 px-3 py-1 text-stone-700">
                  {champions[0].gamesPlayed}{' '}
                  {champions[0].gamesPlayed === 1 ? 'game' : 'games'}
                </span>
                {(champions[0].pointsFor > 0 ||
                  champions[0].pointsAgainst > 0) && (
                  <span className="rounded-full bg-sky-100 px-3 py-1 text-sky-900">
                    Point Diff:{' '}
                    {champions[0].pointDiff >= 0
                      ? `+${champions[0].pointDiff}`
                      : champions[0].pointDiff}
                  </span>
                )}
              </div>

              {/* Top 3 Podium Strip */}
              {podiumTop.length > 1 && (
                <div className="mt-5 grid w-full grid-cols-1 gap-2.5 border-t border-amber-200/70 pt-4 sm:grid-cols-3">
                  {podiumTop.slice(0, 3).map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-xl border p-3 text-left ${
                        entry.rank === 1
                          ? 'border-amber-300 bg-amber-50/80'
                          : entry.rank === 2
                            ? 'border-stone-200 bg-white'
                            : 'border-orange-200 bg-orange-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-extrabold">
                        <span
                          className={
                            entry.rank === 1
                              ? 'text-amber-800'
                              : entry.rank === 2
                                ? 'text-stone-600'
                                : 'text-orange-800'
                          }
                        >
                          {entry.rank === 1
                            ? '🥇 1st'
                            : entry.rank === 2
                              ? '🥈 2nd'
                              : '🥉 3rd'}
                        </span>
                        <span className="text-stone-500">
                          {entry.gamesPlayed}g
                        </span>
                      </div>
                      <div className="mt-1 truncate text-sm font-bold text-stone-900">
                        {entry.label}
                      </div>
                      {scored && entry.scoredGames > 0 && (
                        <div className="mt-0.5 text-xs text-stone-500">
                          {entry.wins}W–{entry.losses}L
                          {entry.draws > 0 ? `–${entry.draws}D` : ''} ·{' '}
                          {Math.round(entry.winRate * 100)}%
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center">
            <p className="text-sm font-semibold text-stone-700">
              No completed matches were recorded in this session.
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Click Resume Play to finish matches or start a new session below.
            </p>
          </section>
        )}

        {/* Session Quick Stats */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Matches
            </div>
            <div className="mt-1 text-xl font-black text-stone-900">
              {session.matchHistory.length}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Players
            </div>
            <div className="mt-1 text-xl font-black text-stone-900">
              {session.players.length}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Duration
            </div>
            <div className="mt-1 text-xl font-black text-stone-900">
              {durationText}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
              <Scale className="h-3 w-3" />
              Game Balance
            </div>
            <div className="mt-1 text-xl font-black text-emerald-900">
              {session.matchHistory.length === 0
                ? '—'
                : sparringFairness
                  ? `${
                      sparringFairness[0].minGames === sparringFairness[0].maxGames
                        ? `${sparringFairness[0].minGames}`
                        : `${sparringFairness[0].minGames}–${sparringFairness[0].maxGames}`
                    } / ${
                      sparringFairness[1].minGames === sparringFairness[1].maxGames
                        ? `${sparringFairness[1].minGames}`
                        : `${sparringFairness[1].minGames}–${sparringFairness[1].maxGames}`
                    }`
                  : fairness.minGames === fairness.maxGames
                    ? `${fairness.minGames} each`
                    : `${fairness.minGames}–${fairness.maxGames}`}
            </div>
          </div>
        </section>

        {/* Full Rankings Table */}
        <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-4 py-3">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
              <Medal className="h-4 w-4 text-emerald-800" />
              Final Rankings
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              {clubs && (
                <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setClubFilter('all')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      clubFilter === 'all'
                        ? 'bg-white text-emerald-950 shadow-2xs'
                        : 'text-stone-600'
                    }`}
                  >
                    All
                  </button>
                  {clubs.map((club, idx) => (
                    <button
                      key={club.id}
                      type="button"
                      onClick={() => setClubFilter(club.id)}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                        clubFilter === club.id
                          ? idx === 0
                            ? 'bg-emerald-900 text-lime-200 shadow-2xs'
                            : 'bg-sky-900 text-sky-100 shadow-2xs'
                          : 'text-stone-600'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          idx === 0 ? 'bg-emerald-500' : 'bg-sky-500'
                        }`}
                      />
                      {club.name}
                    </button>
                  ))}
                </div>
              )}

              {isFixedDoubles && (
                <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setRankingView('pairs')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      rankingView === 'pairs'
                        ? 'bg-white text-emerald-950 shadow-2xs'
                        : 'text-stone-600'
                    }`}
                  >
                    Pairs
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankingView('players')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      rankingView === 'players'
                        ? 'bg-white text-emerald-950 shadow-2xs'
                        : 'text-stone-600'
                    }`}
                  >
                    Players
                  </button>
                </div>
              )}
            </div>
          </div>

          {!scored && session.matchHistory.length > 0 && (
            <div className="border-b border-amber-100 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
              No scores or winners were logged, so standings are ordered by
              games played. You can add scores to any match below to compute
              winners.
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-100 bg-stone-50/50 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">
                    {isFixedDoubles && rankingView === 'pairs'
                      ? 'Pair'
                      : 'Player'}
                  </th>
                  <th className="px-4 py-2.5 text-right">Games</th>
                  {scored && (
                    <>
                      <th className="px-4 py-2.5 text-right">W–L</th>
                      <th className="px-4 py-2.5 text-right">Win %</th>
                      <th className="px-4 py-2.5 text-right">Diff</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {standings.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.rank === 1 && session.matchHistory.length > 0
                        ? 'bg-amber-50/40'
                        : ''
                    }
                  >
                    <td className="px-4 py-3 font-black text-stone-700">
                      {session.matchHistory.length === 0
                        ? '—'
                        : row.rank === 1
                          ? '🥇 1'
                          : row.rank === 2
                            ? '🥈 2'
                            : row.rank === 3
                              ? '🥉 3'
                              : `#${row.rank}`}
                    </td>
                    <td className="px-4 py-3 font-bold text-stone-900">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>{row.label}</span>
                        {clubs && row.clubId && (() => {
                          const club = getClubById(session, row.clubId);
                          const idx = getClubIndex(session, row.clubId);
                          if (!club) return null;
                          return (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                idx === 0
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-sky-100 text-sky-900'
                              }`}
                            >
                              {club.name}
                            </span>
                          );
                        })()}
                        {row.isPaused && (
                          <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                            Paused
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-stone-700">
                      {row.gamesPlayed}
                    </td>
                    {scored && (
                      <>
                        <td className="px-4 py-3 text-right font-bold text-stone-900">
                          {row.wins}–{row.losses}
                          {row.draws > 0 ? `–${row.draws}` : ''}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-900">
                          {row.scoredGames > 0
                            ? `${Math.round(row.winRate * 100)}%`
                            : '—'}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs font-bold ${
                            row.pointDiff > 0
                              ? 'text-emerald-700'
                              : row.pointDiff < 0
                                ? 'text-red-600'
                                : 'text-stone-400'
                          }`}
                        >
                          {row.pointsFor > 0 || row.pointsAgainst > 0
                            ? row.pointDiff >= 0
                              ? `+${row.pointDiff}`
                              : row.pointDiff
                            : '—'}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Unfinished / On-Hold Matches with Temporary Scores */}
        {(session.pausedMatches?.length ?? 0) > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
              <PauseCircle className="h-4 w-4 text-amber-700" />
              Unfinished Matches ({session.pausedMatches!.length})
            </h2>
            <p className="mt-0.5 text-xs text-amber-800">
              Saved with their temporary scores. Record them into match history
              or resume play to finish them.
            </p>
            <ul className="mt-3 space-y-2">
              {session.pausedMatches!.map((pm) => {
                const nameOf = (id: string) =>
                  playerById.get(id)?.name ?? 'Unknown';
                return (
                  <li
                    key={pm.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-stone-900">
                        {pm.teamA.map(nameOf).join(' & ')}{' '}
                        <span className="text-xs font-black text-stone-400">
                          vs
                        </span>{' '}
                        {pm.teamB.map(nameOf).join(' & ')}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs">
                        <span className="rounded-md bg-emerald-950 px-2 py-0.5 font-mono font-black text-lime-300">
                          {pm.liveScore.gamesA} – {pm.liveScore.gamesB}
                        </span>
                        <span className="font-mono font-bold text-stone-600">
                          {formatLivePointLabel(pm.liveScore)}
                        </span>
                        <span className="text-stone-400">· {pm.courtName}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onCompletePausedMatch && (
                        <button
                          type="button"
                          onClick={() => onCompletePausedMatch(pm.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-bold text-lime-200 hover:bg-emerald-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Record Temp Score
                        </button>
                      )}
                      {onDiscardPausedMatch && (
                        <button
                          type="button"
                          onClick={() => onDiscardPausedMatch(pm.id)}
                          title="Discard unfinished match"
                          className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Match Log (Editable scores) */}
        <section>
          <HistoryPanel
            session={session}
            playerById={playerById}
            onUndoLast={onUndoLastMatch}
            onUpdateMatchResult={onUpdateMatchResult}
          />
        </section>

        {/* Bottom Navigation Actions */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-stone-900">
            What&apos;s Next?
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Return to the home page or start a fresh session — previous players
            will appear as suggestions while you type.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-800 transition hover:bg-stone-100"
            >
              <Home className="h-4 w-4 text-emerald-800" />
              Back to Home
            </button>
            <button
              type="button"
              onClick={onNewSession}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-4 py-3 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
            >
              <PlusCircle className="h-4 w-4" />
              Start New Session
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
