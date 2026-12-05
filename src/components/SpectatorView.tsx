import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Camera,
  Check,
  Clock,
  Copy,
  Eye,
  History,
  Home,
  LayoutGrid,
  Loader2,
  PauseCircle,
  Radio,
  RefreshCw,
  Scale,
  Swords,
  Trophy,
  Users,
  WifiOff,
} from 'lucide-react';
import type { Club, Court, Session } from '../types';
import {
  computeClubStandings,
  computePairRankings,
  computePlayerRankings,
  computePlayerStats,
  getClubById,
  getClubIndex,
  getFairnessSummary,
  getSessionClubs,
  getSessionLabel,
  hasScoredMatches,
} from '../engine/stats';
import {
  previewUpcomingMatches,
  previewUpcomingRounds,
} from '../engine/scheduler';
import {
  formatLivePointLabel,
  getLivePointStatusLabel,
  normalizeLiveScore,
} from '../engine/scoring';
import { formatSessionSummary } from '../engine/export';
import {
  decodeSessionSnapshot,
  fetchLiveSession,
  subscribeToLiveSession,
  type LiveConnectionStatus,
  type LiveEndedReason,
  type SpectatorRoute,
} from '../engine/liveShare';
import { TenplayLogo } from './TenplayLogo';

type SpectatorTab = 'courts' | 'rankings' | 'history';

interface SpectatorViewProps {
  route: SpectatorRoute;
  defaultRelayUrl: string | null;
  onExitSpectator: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatUpdatedAgo(updatedAt: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface SpectatorCourtCardProps {
  court: Court;
  session: Session;
  clubs: [Club, Club] | null;
  now: number;
  nameOf: (id: string) => string;
}

export function SpectatorCourtCard({
  court,
  session,
  clubs,
  now,
  nameOf,
}: SpectatorCourtCardProps) {
  const match = court.currentMatch;
  const liveScore = normalizeLiveScore(match?.liveScore);
  const teamALabel = match ? match.teamA.map(nameOf).join(' & ') : '';
  const teamBLabel = match ? match.teamB.map(nameOf).join(' & ') : '';
  const pointStatus = match
    ? getLivePointStatusLabel(liveScore, {
        teamA: teamALabel,
        teamB: teamBLabel,
      })
    : null;

  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              match ? 'bg-emerald-500' : 'bg-stone-300'
            }`}
          />
          <h2 className="truncate text-sm font-extrabold text-stone-900">
            {court.name}
          </h2>
          {match?.roundNumber && (
            <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
              Round {match.roundNumber}
            </span>
          )}
          {match && liveScore.noAd && (
            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
              No-Ad
            </span>
          )}
        </div>

        {match ? (
          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold tabular-nums text-stone-500">
            <Clock className="h-3.5 w-3.5" />
            {formatElapsed(now - match.startedAt)}
          </span>
        ) : (
          <span className="shrink-0 text-xs font-semibold text-stone-400">
            Open
          </span>
        )}
      </div>

      {match ? (
        <div className="p-3.5 sm:p-4">
          {/* Scoreboard column headers */}
          <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_3.25rem_3.25rem] items-center gap-2 px-2.5 text-[10px] font-extrabold uppercase tracking-wider text-stone-400 sm:grid-cols-[minmax(0,1fr)_3.75rem_3.75rem] sm:px-3">
            <span>Matchup</span>
            <span className="text-center">Games</span>
            <span className="text-center">Points</span>
          </div>

          <div className="space-y-2">
            {(
              [
                {
                  side: 'teamA' as const,
                  playerIds: match.teamA,
                  teamLabel: teamALabel,
                  clubName: clubs?.[0].name,
                  games: liveScore.gamesA,
                  points: liveScore.pointsA,
                  rowCls: 'border-emerald-200/80 bg-emerald-50/55',
                  clubBadgeCls: 'bg-emerald-100 text-emerald-900',
                  clubDotCls: 'bg-emerald-600',
                  playerTextCls: 'text-emerald-950',
                  gamesTileCls: 'bg-emerald-950 text-lime-300',
                  pointsTileCls:
                    liveScore.pointsA === 'AD'
                      ? 'border-amber-300 bg-amber-100 text-amber-950'
                      : 'border-emerald-200 bg-white text-emerald-950',
                },
                {
                  side: 'teamB' as const,
                  playerIds: match.teamB,
                  teamLabel: teamBLabel,
                  clubName: clubs?.[1].name,
                  games: liveScore.gamesB,
                  points: liveScore.pointsB,
                  rowCls: 'border-sky-200/80 bg-sky-50/55',
                  clubBadgeCls: 'bg-sky-100 text-sky-900',
                  clubDotCls: 'bg-sky-600',
                  playerTextCls: 'text-sky-950',
                  gamesTileCls: 'bg-sky-950 text-sky-100',
                  pointsTileCls:
                    liveScore.pointsB === 'AD'
                      ? 'border-amber-300 bg-amber-100 text-amber-950'
                      : 'border-sky-200 bg-white text-sky-950',
                },
              ] as const
            ).map((row) => (
              <div
                key={row.side}
                className={`grid grid-cols-[minmax(0,1fr)_3.25rem_3.25rem] items-center gap-2 rounded-xl border px-2.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_3.75rem_3.75rem] sm:px-3 ${row.rowCls}`}
              >
                <div className="min-w-0">
                  {row.clubName && (
                    <span
                      className={`mb-1 inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${row.clubBadgeCls}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${row.clubDotCls}`}
                      />
                      <span className="truncate">{row.clubName}</span>
                    </span>
                  )}
                  <div className="space-y-0.5">
                    {row.playerIds.map((pid) => (
                      <div
                        key={pid}
                        className={`truncate text-sm font-extrabold leading-snug ${row.playerTextCls}`}
                      >
                        {nameOf(pid)}
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  aria-label={`${row.teamLabel} games`}
                  className={`flex h-10 items-center justify-center rounded-xl font-mono text-lg font-black tabular-nums shadow-2xs sm:h-11 sm:text-xl ${row.gamesTileCls}`}
                >
                  {row.games}
                </div>

                <div
                  aria-label={`${row.teamLabel} points`}
                  className={`flex h-10 items-center justify-center rounded-xl border font-mono text-base font-black tabular-nums shadow-2xs sm:h-11 sm:text-lg ${row.pointsTileCls}`}
                >
                  {row.points}
                </div>
              </div>
            ))}
          </div>

          {pointStatus && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 ring-1 ring-amber-200/80">
              <span className="truncate">{pointStatus}</span>
              <span className="shrink-0 font-mono text-[11px] font-extrabold tabular-nums text-amber-800">
                {liveScore.pointsA} – {liveScore.pointsB}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="px-4 py-7 text-center text-xs text-stone-400">
          {session.courtFlow === 'synchronized' &&
          court.completedRoundNumber === session.currentRound &&
          session.courts.some((c) => c.currentMatch !== null)
            ? `Finished Round ${session.currentRound} — waiting for other courts`
            : 'No match currently on this court'}
        </div>
      )}
    </section>
  );
}

export function SpectatorView({
  route,
  defaultRelayUrl,
  onExitSpectator,
}: SpectatorViewProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [viewers, setViewers] = useState<number>(0);
  const [status, setStatus] = useState<LiveConnectionStatus>('connecting');
  const [endedReason, setEndedReason] = useState<LiveEndedReason | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [activeTab, setActiveTab] = useState<SpectatorTab>('courts');
  const [clubFilter, setClubFilter] = useState<string>('all');
  const [rankingView, setRankingView] = useState<'pairs' | 'players'>('players');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const relayUrl =
    route.kind === 'live' ? route.relayOverride ?? defaultRelayUrl : null;

  // Live clock for active match timers & "Updated Xs ago"
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Load snapshot or subscribe to live session
  useEffect(() => {
    let cancelled = false;
    setSession(null);
    setUpdatedAt(null);
    setViewers(0);
    setEndedReason(null);
    setErrorMessage(null);
    setStatus('connecting');

    if (route.kind === 'snapshot') {
      void decodeSessionSnapshot(route.encoded).then((decoded) => {
        if (cancelled) return;
        if (!decoded) {
          setErrorMessage('This snapshot link appears invalid or incomplete.');
          setStatus('error');
          return;
        }
        setSession(decoded.session);
        setUpdatedAt(decoded.capturedAt);
        setRankingView(
          decoded.session.mode === 'doubles' &&
            decoded.session.partnerMode === 'fixed'
            ? 'pairs'
            : 'players',
        );
        setStatus('live');
      });
      return () => {
        cancelled = true;
      };
    }

    if (!relayUrl) {
      setErrorMessage(
        'Live sharing server is not configured for this Tenplay deployment.',
      );
      setStatus('error');
      return () => {
        cancelled = true;
      };
    }

    const unsubscribe = subscribeToLiveSession({
      relayUrl,
      shareId: route.shareId,
      onSnapshot: (data) => {
        if (cancelled) return;
        setSession((prev) => {
          if (!prev) {
            setRankingView(
              data.session.mode === 'doubles' &&
                data.session.partnerMode === 'fixed'
                ? 'pairs'
                : 'players',
            );
          }
          return data.session;
        });
        setUpdatedAt(data.updatedAt);
        setViewers(data.viewers);
        setErrorMessage(null);
      },
      onViewers: (count) => {
        if (!cancelled) setViewers(count);
      },
      onStatus: (nextStatus) => {
        if (!cancelled) setStatus(nextStatus);
      },
      onEnded: (reason) => {
        if (!cancelled) {
          setEndedReason(reason);
          setStatus('error');
        }
      },
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [route, relayUrl]);

  const handleManualRefresh = async () => {
    if (route.kind !== 'live' || !relayUrl) return;
    setRefreshing(true);
    const res = await fetchLiveSession({ relayUrl, shareId: route.shareId });
    setRefreshing(false);
    if (res.ok) {
      setSession(res.data.session);
      setUpdatedAt(res.data.updatedAt);
      setViewers(res.data.viewers);
      setEndedReason(null);
      setErrorMessage(null);
    } else if (res.notFound) {
      setEndedReason('not_found');
    } else {
      setErrorMessage(res.error);
    }
  };

  const clubs = useMemo(
    () => (session ? getSessionClubs(session) : null),
    [session],
  );
  const clubStandings = useMemo(
    () => (session ? computeClubStandings(session) : null),
    [session],
  );
  const stats = useMemo(
    () => (session ? computePlayerStats(session) : {}),
    [session],
  );
  const playerById = useMemo(
    () => new Map((session?.players ?? []).map((p) => [p.id, p])),
    [session?.players],
  );
  const courtNameById = useMemo(
    () => new Map((session?.courts ?? []).map((c) => [c.id, c.name])),
    [session?.courts],
  );

  const isFixedDoubles =
    session?.mode === 'doubles' && session?.partnerMode === 'fixed';

  const activeClubFilter =
    clubs && clubFilter !== 'all' && clubs.some((c) => c.id === clubFilter)
      ? clubFilter
      : undefined;

  const scored = useMemo(
    () => (session ? hasScoredMatches(session) : false),
    [session],
  );
  const fairness = useMemo(
    () => (session ? getFairnessSummary(session, activeClubFilter) : null),
    [session, activeClubFilter],
  );
  const playerRankings = useMemo(
    () => (session ? computePlayerRankings(session, activeClubFilter) : []),
    [session, activeClubFilter],
  );
  const pairRankings = useMemo(
    () => (session ? computePairRankings(session, activeClubFilter) : []),
    [session, activeClubFilter],
  );
  const standings =
    isFixedDoubles && rankingView === 'pairs' ? pairRankings : playerRankings;

  // Prefer the host's own forecast so Up Next always matches the host screen,
  // even if this device runs a different app build. Older hosts don't send it.
  const shared = session?.sharedUpcoming;
  const hasShared =
    !!shared && Array.isArray(shared.matches) && Array.isArray(shared.rounds);

  const upcomingMatches = useMemo(() => {
    if (!session || session.status === 'finished' || session.courtFlow !== 'independent') {
      return [];
    }
    if (hasShared) return shared!.matches;
    return previewUpcomingMatches(session, 4);
  }, [session, shared, hasShared]);

  const upcomingRounds = useMemo(() => {
    if (!session || session.status === 'finished' || session.courtFlow !== 'synchronized') {
      return [];
    }
    if (hasShared) return shared!.rounds;
    return previewUpcomingRounds(session, 3);
  }, [session, shared, hasShared]);

  const waitingPlayers = useMemo(() => {
    if (!session || session.status === 'finished') return [];
    return session.players
      .filter((p) => p.status === 'active' && !stats[p.id]?.isOnCourt)
      .sort((a, b) => {
        const sa = stats[a.id];
        const sb = stats[b.id];
        if ((sa?.effectiveGames ?? 0) !== (sb?.effectiveGames ?? 0)) {
          return (sa?.effectiveGames ?? 0) - (sb?.effectiveGames ?? 0);
        }
        if ((sa?.lastPlayedSeq ?? 0) !== (sb?.lastPlayedSeq ?? 0)) {
          return (sa?.lastPlayedSeq ?? 0) - (sb?.lastPlayedSeq ?? 0);
        }
        return a.name.localeCompare(b.name);
      });
  }, [session, stats]);

  const nameOf = (id: string) => playerById.get(id)?.name ?? 'Unknown';

  const handleCopySummary = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(formatSessionSummary(session));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Loading state (before first session arrives)
  if (!session && !endedReason && !errorMessage) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4">
        <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-950 text-lime-300">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-stone-900">
            {route.kind === 'live'
              ? 'Connecting to live session…'
              : 'Opening shared snapshot…'}
          </h1>
          <p className="mt-1 text-xs text-stone-500">
            Loading current courts, upcoming matches, and rankings.
          </p>
          <button
            type="button"
            onClick={onExitSpectator}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
          >
            <Home className="h-3.5 w-3.5" />
            Open Tenplay Home
          </button>
        </div>
      </div>
    );
  }

  // Error / Ended / Invalid link screen (when no session loaded)
  if (!session) {
    const title =
      endedReason === 'stopped'
        ? 'Live sharing ended'
        : endedReason === 'expired'
          ? 'Live link expired'
          : endedReason === 'not_found'
            ? 'Session link not found'
            : 'Could not open shared link';
    const description =
      endedReason === 'stopped'
        ? 'The match manager stopped sharing this session.'
        : endedReason === 'expired'
          ? 'Live links automatically expire after 48 hours of inactivity.'
          : errorMessage ??
            'This link may have expired, been stopped, or been copied incompletely.';

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4">
        <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-stone-900">{title}</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
            {description}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            {route.kind === 'live' && relayUrl && (
              <button
                type="button"
                onClick={() => void handleManualRefresh()}
                disabled={refreshing}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-xs font-extrabold text-lime-200 hover:bg-emerald-800 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                />
                Try Again
              </button>
            )}
            <button
              type="button"
              onClick={onExitSpectator}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
            >
              <Home className="h-3.5 w-3.5" />
              Open Tenplay
            </button>
          </div>
        </div>
      </div>
    );
  }

  const modeSummary =
    session.mode === 'singles'
      ? 'Singles'
      : `Doubles · ${session.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'}`;
  const isFinished = session.status === 'finished';
  const champions =
    isFinished && session.matchHistory.length > 0
      ? standings.filter((s) => s.rank === 1)
      : [];
  const reversedHistory = [...session.matchHistory].reverse();

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      {/* Sticky Spectator Header */}
      <header className="sticky top-0 z-20 bg-emerald-950 text-white shadow-sm">
        <div className="mx-auto max-w-5xl px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-900 ring-1 ring-emerald-700/70">
                <TenplayLogo className="h-7 w-7" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-base font-bold leading-tight">
                    {getSessionLabel(session)}
                  </h1>
                </div>
                <p className="truncate text-xs text-emerald-200">
                  {clubs
                    ? `Sparring · ${clubs[0].name} vs ${clubs[1].name} · ${modeSummary}`
                    : `${modeSummary} · ${session.players.length} players`}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {route.kind === 'live' && relayUrl && (
                <button
                  type="button"
                  onClick={() => void handleManualRefresh()}
                  disabled={refreshing}
                  title="Refresh now"
                  className="inline-flex items-center justify-center rounded-xl bg-emerald-900 p-2 text-emerald-100 transition hover:bg-emerald-800 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              )}
              <button
                type="button"
                onClick={onExitSpectator}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
              >
                <Home className="h-3.5 w-3.5 text-lime-300" />
                <span className="hidden sm:inline">Open Tenplay</span>
                <span className="sm:hidden">App</span>
              </button>
            </div>
          </div>

          {/* Status Strip */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-900/70 px-3 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              {route.kind === 'snapshot' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-800/80 px-2 py-0.5 font-bold text-stone-100">
                  <Camera className="h-3 w-3 text-lime-300" />
                  Snapshot
                </span>
              ) : endedReason ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-bold text-amber-200">
                  <WifiOff className="h-3 w-3" />
                  {endedReason === 'stopped' ? 'Sharing ended' : 'Link expired'}
                </span>
              ) : status === 'live' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-300/20 px-2 py-0.5 font-extrabold text-lime-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-lime-300" />
                  {isFinished ? 'Final · Live' : 'LIVE'}
                </span>
              ) : status === 'polling' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-800 px-2 py-0.5 font-bold text-emerald-100">
                  <Radio className="h-3 w-3 text-lime-300" />
                  Auto-refresh
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 font-bold text-amber-200">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Reconnecting…
                </span>
              )}

              <span className="text-emerald-200/90">Read-only spectator view</span>
            </div>

            <div className="flex items-center gap-2.5 text-emerald-200/85">
              {route.kind === 'live' && viewers > 0 && (
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Eye className="h-3 w-3" />
                  {viewers}
                </span>
              )}
              {updatedAt && (
                <span>
                  {route.kind === 'snapshot'
                    ? `Captured ${formatClockTime(updatedAt)}`
                    : `Updated ${formatUpdatedAgo(updatedAt, now)}`}
                </span>
              )}
            </div>
          </div>

          {/* Tab Bar */}
          <nav className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-emerald-900/80 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('courts')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                activeTab === 'courts'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-emerald-100 hover:bg-emerald-800/60'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Courts ({session.courts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rankings')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                activeTab === 'rankings'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-emerald-100 hover:bg-emerald-800/60'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Rankings ({session.players.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                activeTab === 'history'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-emerald-100 hover:bg-emerald-800/60'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              History ({session.matchHistory.length})
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        {endedReason && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
            <span>
              {endedReason === 'stopped'
                ? 'Live updates were stopped by the match manager. Showing the last received state.'
                : 'This live link expired. Showing the last received state.'}
            </span>
          </div>
        )}

        {activeTab === 'courts' && (
          <div className="space-y-4">
            {/* Final Results Banner when session is finished */}
            {isFinished && (
              <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-lime-50 p-5 text-center shadow-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-900">
                  <Trophy className="h-3.5 w-3.5 text-amber-600" />
                  Session Finished
                </span>
                {champions.length > 0 && (
                  <>
                    <h2 className="mt-2.5 text-2xl font-black tracking-tight text-emerald-950">
                      {champions.map((c) => c.label).join(' & ')}
                    </h2>
                    <p className="mt-1 text-xs font-semibold text-stone-600">
                      {scored
                        ? `${champions[0].wins}W–${champions[0].losses}L${
                            champions[0].draws > 0 ? `–${champions[0].draws}D` : ''
                          } · ${Math.round(champions[0].winRate * 100)}%`
                        : `${champions[0].gamesPlayed} games played`}
                    </p>
                  </>
                )}
              </section>
            )}

            {/* Sparring Club Scoreboard Strip */}
            {clubs && clubStandings && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-stone-500">
                  <Swords className="h-4 w-4 text-emerald-800" />
                  <span className="uppercase tracking-wider">Club Score</span>
                </div>
                <div className="flex items-center gap-2.5 text-sm font-black">
                  <span className="inline-flex items-center gap-1.5 text-emerald-900">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    {clubStandings[0].clubName}
                  </span>
                  <span className="rounded-lg bg-stone-100 px-2.5 py-0.5 font-mono text-stone-900">
                    <span className="text-emerald-900">
                      {clubStandings[0].matchesWon}
                    </span>
                    <span className="mx-1.5 text-stone-400">–</span>
                    <span className="text-sky-900">
                      {clubStandings[1].matchesWon}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sky-900">
                    {clubStandings[1].clubName}
                    <span className="h-2 w-2 rounded-full bg-sky-600" />
                  </span>
                </div>
                {(clubStandings[0].gamesFor > 0 ||
                  clubStandings[1].gamesFor > 0) && (
                  <span className="text-xs font-semibold text-stone-500">
                    Games: {clubStandings[0].gamesFor}–{clubStandings[1].gamesFor}
                  </span>
                )}
              </div>
            )}

            {/* Active Courts Grid */}
            {!isFinished && (
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                {session.courts.map((court) => (
                  <SpectatorCourtCard
                    key={court.id}
                    court={court}
                    session={session}
                    clubs={clubs}
                    now={now}
                    nameOf={nameOf}
                  />
                ))}
              </div>
            )}

            {/* Paused / On-Hold Matches */}
            {(session.pausedMatches?.length ?? 0) > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
                  <PauseCircle className="h-4 w-4 text-amber-700" />
                  Matches on Hold ({session.pausedMatches!.length})
                </h2>
                <ul className="mt-2.5 space-y-2">
                  {session.pausedMatches!.map((pm) => {
                    const pausedScore = normalizeLiveScore(pm.liveScore);
                    const pausedTeamA = pm.teamA.map(nameOf).join(' & ');
                    const pausedTeamB = pm.teamB.map(nameOf).join(' & ');
                    return (
                      <li
                        key={pm.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5"
                      >
                        <div className="text-sm font-bold text-stone-900">
                          {pausedTeamA}{' '}
                          <span className="text-xs font-black text-stone-400">
                            vs
                          </span>{' '}
                          {pausedTeamB}
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="rounded-md bg-emerald-950 px-2 py-0.5 font-mono font-black tabular-nums text-lime-300">
                            {pausedScore.gamesA} – {pausedScore.gamesB}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-stone-600">
                            {formatLivePointLabel(pausedScore, {
                              teamA: pausedTeamA,
                              teamB: pausedTeamB,
                            })}
                          </span>
                          <span className="text-stone-400">· {pm.courtName}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Upcoming Matches / Rounds Preview (Read-Only) */}
            {!isFinished && (upcomingMatches.length > 0 || upcomingRounds.length > 0) && (
              <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
                  <CalendarClock className="h-4 w-4 text-emerald-800" />
                  {session.courtFlow === 'independent'
                    ? 'Up Next'
                    : 'Upcoming Rounds'}
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Projected matchups based on fair rotation.
                </p>

                {session.courtFlow === 'independent' ? (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {upcomingMatches.map((item) => (
                      <div
                        key={`${item.order}-${item.courtId}`}
                        className={`rounded-xl border p-3 ${
                          item.order === 1
                            ? 'border-emerald-300 bg-emerald-50/60'
                            : 'border-stone-200 bg-stone-50/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                                item.order === 1
                                  ? 'bg-emerald-900 text-lime-200'
                                  : 'bg-stone-200 text-stone-700'
                              }`}
                            >
                              {item.order === 1 ? 'Up Next #1' : `Match +${item.order}`}
                            </span>
                            <span className="text-xs font-semibold text-stone-500">
                              {item.courtName}
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-semibold ${
                              item.readyNow ? 'text-emerald-800' : 'text-stone-400'
                            }`}
                          >
                            {item.note}
                          </span>
                        </div>

                        <div className="mt-2.5 text-sm">
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {clubs && (
                              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                {clubs[0].name}
                              </span>
                            )}
                            <span className="font-bold text-emerald-950">
                              {item.teamA.map(nameOf).join(' & ')}
                            </span>
                          </span>
                          <span className="mx-1.5 text-xs font-black text-stone-400">
                            vs
                          </span>
                          <span className="inline-flex flex-wrap items-center gap-1">
                            {clubs && (
                              <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                {clubs[1].name}
                              </span>
                            )}
                            <span className="font-bold text-sky-950">
                              {item.teamB.map(nameOf).join(' & ')}
                            </span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {upcomingRounds.map((round, idx) => (
                      <div
                        key={round.roundNumber}
                        className={`rounded-xl border p-3.5 ${
                          idx === 0
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-stone-200 bg-stone-50/60'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                              idx === 0
                                ? 'bg-emerald-900 text-lime-200'
                                : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            Round {round.roundNumber}
                          </span>
                          {idx === 0 && (
                            <span className="text-xs font-semibold text-emerald-800">
                              Next up
                            </span>
                          )}
                        </div>
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {round.matches.map((m) => (
                            <div
                              key={`${round.roundNumber}-${m.courtId}`}
                              className="rounded-lg border border-stone-200/80 bg-white px-3 py-2 text-xs"
                            >
                              <div className="mb-1 text-[11px] font-bold text-stone-400">
                                {m.courtName}
                              </div>
                              <div className="text-sm">
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  {clubs && (
                                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                      {clubs[0].name}
                                    </span>
                                  )}
                                  <span className="font-bold text-emerald-950">
                                    {m.teamA.map(nameOf).join(' & ')}
                                  </span>
                                </span>
                                <span className="mx-1.5 text-[11px] font-black text-stone-400">
                                  vs
                                </span>
                                <span className="inline-flex flex-wrap items-center gap-1">
                                  {clubs && (
                                    <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                      {clubs[1].name}
                                    </span>
                                  )}
                                  <span className="font-bold text-sky-950">
                                    {m.teamB.map(nameOf).join(' & ')}
                                  </span>
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                        {round.restingPlayerIds.length > 0 && (
                          <div className="mt-2 text-xs text-stone-500">
                            <span className="font-semibold text-stone-600">
                              Sitting out:{' '}
                            </span>
                            {round.restingPlayerIds.map(nameOf).join(', ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Waiting Bench */}
            {!isFinished && waitingPlayers.length > 0 && (
              <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
                <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Resting / Bench ({waitingPlayers.length})
                </h2>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {waitingPlayers.map((p) => {
                    const games = stats[p.id]?.gamesPlayed ?? 0;
                    const cIdx = clubs ? getClubIndex(session, p.clubId) : null;
                    return (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-800"
                      >
                        {cIdx !== null && (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              cIdx === 0 ? 'bg-emerald-600' : 'bg-sky-600'
                            }`}
                          />
                        )}
                        {p.name}
                        <span className="text-[11px] font-bold text-stone-400">
                          {games}g
                        </span>
                      </span>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {activeTab === 'rankings' && (
          <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-4 py-3">
              <div>
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
                  <Trophy className="h-4 w-4 text-amber-500" />
                  {isFinished ? 'Final Rankings' : 'Live Rankings'}
                </h2>
                {fairness && session.matchHistory.length > 0 && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500">
                    <Scale className="h-3 w-3" />
                    {fairness.minGames === fairness.maxGames
                      ? `Even (${fairness.minGames} games each)`
                      : `Games played: ${fairness.minGames}–${fairness.maxGames}`}
                  </p>
                )}
              </div>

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
                  {standings.map((row) => {
                    const activeCourtName =
                      !isFinished && row.playerIds.length === 1
                        ? stats[row.playerIds[0]]?.currentCourtId
                          ? courtNameById.get(
                              stats[row.playerIds[0]].currentCourtId!,
                            )
                          : null
                        : null;

                    return (
                      <tr
                        key={row.id}
                        className={
                          row.rank === 1 && session.matchHistory.length > 0
                            ? 'bg-amber-50/40'
                            : row.isPaused
                              ? 'bg-stone-50/60 opacity-65'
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
                            {activeCourtName && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                {activeCourtName}
                              </span>
                            )}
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-stone-900">
                Completed Matches ({session.matchHistory.length})
              </h2>
              {session.matchHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Summary
                    </>
                  )}
                </button>
              )}
            </div>

            {reversedHistory.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-200 bg-white px-6 py-10 text-center text-sm text-stone-500">
                No completed matches yet.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {reversedHistory.map((match) => {
                  const teamA = match.teamA.map(nameOf).join(' & ');
                  const teamB = match.teamB.map(nameOf).join(' & ');
                  const durationMins = Math.max(
                    1,
                    Math.round((match.completedAt - match.startedAt) / 60000),
                  );
                  return (
                    <li
                      key={match.id}
                      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-center gap-1.5 text-xs text-stone-500">
                        <span className="font-bold text-stone-700">
                          #{match.sequence}
                        </span>
                        <span>·</span>
                        <span>{match.courtName}</span>
                        {match.roundNumber && (
                          <>
                            <span>·</span>
                            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                              R{match.roundNumber}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span>{durationMins}m</span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                          <span
                            className={`inline-flex flex-wrap items-center gap-1.5 text-sm ${
                              match.winner === 'teamA'
                                ? 'font-extrabold text-emerald-900'
                                : 'font-semibold text-stone-800'
                            }`}
                          >
                            {clubs && (
                              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                {clubs[0].name}
                              </span>
                            )}
                            {match.winner === 'teamA' && (
                              <Trophy className="inline h-3.5 w-3.5 text-amber-500" />
                            )}
                            {teamA}
                          </span>
                          <span className="text-xs font-bold text-stone-400">
                            vs
                          </span>
                          <span
                            className={`inline-flex flex-wrap items-center gap-1.5 text-sm ${
                              match.winner === 'teamB'
                                ? 'font-extrabold text-sky-900'
                                : 'font-semibold text-stone-800'
                            }`}
                          >
                            {clubs && (
                              <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-900">
                                {clubs[1].name}
                              </span>
                            )}
                            {match.winner === 'teamB' && (
                              <Trophy className="inline h-3.5 w-3.5 text-amber-500" />
                            )}
                            {teamB}
                          </span>
                        </div>

                        {match.score ? (
                          <div className="flex items-center gap-1.5">
                            {match.unfinished && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                Temp
                              </span>
                            )}
                            <span className="rounded-xl bg-stone-100 px-3 py-1 font-mono text-sm font-black text-stone-900">
                              {match.score.teamA} – {match.score.teamB}
                              {match.partialPoints && (
                                <span className="ml-1.5 text-xs font-bold text-stone-500">
                                  ({match.partialPoints.teamA}–
                                  {match.partialPoints.teamB})
                                </span>
                              )}
                            </span>
                          </div>
                        ) : match.winner ? (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900">
                            {match.winner === 'teamA'
                              ? `${clubs ? clubs[0].name : 'Team A'} won`
                              : match.winner === 'teamB'
                                ? `${clubs ? clubs[1].name : 'Team B'} won`
                                : 'Draw'}
                          </span>
                        ) : (
                          <span className="text-xs text-stone-400">No score</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
