import { useMemo, useState, type FormEvent } from 'react';
import {
  Armchair,
  Check,
  FileJson,
  Flag,
  History,
  Home,
  Layers,
  LayoutGrid,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Radio,
  Share2,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  CourtFlowMode,
  LiveMatchScore,
  MatchScore,
  MatchWinner,
  PartialPoints,
  Session,
} from '../types';
import {
  computeClubStandings,
  computePlayerStats,
  getCourtMode,
  getSessionClubs,
  getSessionLabel,
  playersRequiredForMode,
} from '../engine/stats';
import { isRoundInProgress } from '../engine/session';
import { formatLivePointLabel } from '../engine/scoring';
import { CourtCard } from './CourtCard';
import { UpcomingPreview } from './UpcomingPreview';
import { PlayersPanel } from './PlayersPanel';
import { HistoryPanel } from './HistoryPanel';
import { PlayerSuggestInput } from './PlayerSuggestInput';

type ActiveTab = 'courts' | 'players' | 'history';

interface SessionViewProps {
  session: Session;
  knownPlayerNames: string[];
  onAddPlayer: (name: string, clubId?: string) => void;
  onAddFixedPair: (nameA: string, nameB: string, clubId?: string) => void;
  onPairPlayers: (idA: string, idB: string) => void;
  onUnpairPlayers: (pairId: string) => void;
  onTogglePlayerStatus: (playerId: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onAddCourt: () => void;
  onRemoveCourt: (courtId: string) => void;
  onRenameCourt: (courtId: string, newName: string) => void;
  onSetCourtFlow: (flow: CourtFlowMode) => void;
  onSetAutoAssignNext: (enabled: boolean) => void;
  onReshuffleUpcoming: () => void;
  onAssignCourt: (courtId: string) => void;
  onAssignAllOpen: () => void;
  onStartNextRound: () => void;
  onRerollCourt: (courtId: string) => void;
  onSwapPlayer: (courtId: string, outId: string, inId: string) => void;
  onCancelCourt: (courtId: string) => void;
  onPauseMatch: (courtId: string) => void;
  onResumePausedMatch: (pausedMatchId: string) => void;
  onCompletePausedMatch: (pausedMatchId: string) => void;
  onDiscardPausedMatch: (pausedMatchId: string) => void;
  onUpdateLiveScore: (
    courtId: string,
    updater: (current: LiveMatchScore) => LiveMatchScore,
  ) => void;
  onCompleteMatch: (
    courtId: string,
    result?: {
      score?: MatchScore;
      partialPoints?: PartialPoints;
      unfinished?: boolean;
      winner?: MatchWinner;
    },
  ) => void;
  onUndoLastMatch: () => void;
  onUpdateMatchResult: (
    matchId: string,
    result: { score?: MatchScore; winner?: MatchWinner },
  ) => void;
  onFinishSession: () => void;
  onRenameSession: (newName: string) => void;
  onOpenTransfer: (tab?: 'transfer' | 'past') => void;
  onOpenShare: () => void;
  isLiveSharing?: boolean;
  /** Leave to Home without ending the session. */
  onGoHome: () => void;
}

export function SessionView({
  session,
  knownPlayerNames,
  onAddPlayer,
  onAddFixedPair,
  onPairPlayers,
  onUnpairPlayers,
  onTogglePlayerStatus,
  onRemovePlayer,
  onAddCourt,
  onRemoveCourt,
  onRenameCourt,
  onSetCourtFlow,
  onSetAutoAssignNext,
  onReshuffleUpcoming,
  onAssignCourt,
  onAssignAllOpen,
  onStartNextRound,
  onRerollCourt,
  onSwapPlayer,
  onCancelCourt,
  onPauseMatch,
  onResumePausedMatch,
  onCompletePausedMatch,
  onDiscardPausedMatch,
  onUpdateLiveScore,
  onCompleteMatch,
  onUndoLastMatch,
  onUpdateMatchResult,
  onFinishSession,
  onRenameSession,
  onOpenTransfer,
  onOpenShare,
  isLiveSharing = false,
  onGoHome,
}: SessionViewProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('courts');
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickPairB, setQuickPairB] = useState('');
  const [quickClubId, setQuickClubId] = useState<string>(
    () => session.clubs?.[0]?.id ?? 'club_a',
  );
  const [isRenamingSession, setIsRenamingSession] = useState(false);
  const [draftSessionName, setDraftSessionName] = useState(session.name ?? '');

  const clubs = useMemo(() => getSessionClubs(session), [session]);
  const clubStandings = useMemo(() => computeClubStandings(session), [session]);
  const resolvedQuickClubId = clubs
    ? clubs.some((c) => c.id === quickClubId)
      ? quickClubId
      : clubs[0].id
    : undefined;

  const stats = useMemo(() => computePlayerStats(session), [session]);
  const playerById = useMemo(
    () => new Map(session.players.map((p) => [p.id, p])),
    [session.players],
  );

  const isFixedDoubles =
    session.mode === 'doubles' && session.partnerMode === 'fixed';

  const waitingPlayers = useMemo(() => {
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
  }, [session.players, stats]);

  const waitingByClub = useMemo(() => {
    if (!clubs) return null;
    return [
      waitingPlayers.filter((p) => p.clubId === clubs[0].id),
      waitingPlayers.filter((p) => p.clubId === clubs[1].id),
    ] as const;
  }, [clubs, waitingPlayers]);

  const availableFixedPairs = useMemo(() => {
    if (!isFixedDoubles) return [];
    return session.pairs.filter((pair) => {
      const [p1, p2] = pair.playerIds;
      const a = playerById.get(p1);
      const b = playerById.get(p2);
      return (
        a &&
        b &&
        a.status === 'active' &&
        b.status === 'active' &&
        !stats[a.id]?.isOnCourt &&
        !stats[b.id]?.isOnCourt
      );
    });
  }, [isFixedDoubles, session.pairs, playerById, stats]);

  const availableFixedPairsCount = availableFixedPairs.length;
  const availableFixedPairsByClub = useMemo(() => {
    if (!clubs) return null;
    const countFor = (clubId: string) =>
      availableFixedPairs.filter((pair) => {
        const p1 = playerById.get(pair.playerIds[0]);
        const p2 = playerById.get(pair.playerIds[1]);
        return p1?.clubId === clubId && p2?.clubId === clubId;
      }).length;
    return [countFor(clubs[0].id), countFor(clubs[1].id)] as const;
  }, [clubs, availableFixedPairs, playerById]);

  const roundActive = isRoundInProgress(session);
  const activeCourtsCount = session.courts.filter(
    (c) => c.currentMatch !== null,
  ).length;
  const openAssignableCourts = session.courts.filter((c) => {
    if (c.currentMatch !== null) return false;
    if (
      session.courtFlow === 'synchronized' &&
      roundActive &&
      c.completedRoundNumber === session.currentRound
    ) {
      return false;
    }
    return true;
  });

  const canFillAtLeastOneCourt = useMemo(() => {
    if (openAssignableCourts.length === 0) return false;
    if (clubs) {
      if (isFixedDoubles && availableFixedPairsByClub) {
        return (
          availableFixedPairsByClub[0] >= 1 &&
          availableFixedPairsByClub[1] >= 1
        );
      }
      if (waitingByClub) {
        const minPerSide = Math.min(
          ...openAssignableCourts.map((c) =>
            getCourtMode(session, c.id) === 'doubles' ? 2 : 1,
          ),
        );
        return (
          waitingByClub[0].length >= minPerSide &&
          waitingByClub[1].length >= minPerSide
        );
      }
    }
    if (isFixedDoubles) return availableFixedPairsCount >= 2;
    const minNeeded = Math.min(
      ...openAssignableCourts.map((c) =>
        playersRequiredForMode(getCourtMode(session, c.id)),
      ),
    );
    return waitingPlayers.length >= minNeeded;
  }, [
    openAssignableCourts,
    clubs,
    isFixedDoubles,
    availableFixedPairsByClub,
    waitingByClub,
    availableFixedPairsCount,
    session,
    waitingPlayers.length,
  ]);

  const modeSummary =
    session.mode === 'singles'
      ? 'Singles'
      : `Doubles · ${session.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'}`;

  const handleQuickAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isFixedDoubles && quickName.trim() && quickPairB.trim()) {
      onAddFixedPair(quickName.trim(), quickPairB.trim(), resolvedQuickClubId);
      setQuickName('');
      setQuickPairB('');
      setShowQuickAdd(false);
      return;
    }
    const names = quickName
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (names.length === 0) return;
    for (const n of names) {
      onAddPlayer(n, resolvedQuickClubId);
    }
    setQuickName('');
    setQuickPairB('');
    setShowQuickAdd(false);
  };

  const handleFinishSessionClick = () => {
    if (activeCourtsCount === 0 && session.matchHistory.length > 0) {
      onFinishSession();
    } else {
      setShowFinishModal(true);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      {/* Sticky Header */}
      <header className="sticky top-0 z-20 bg-emerald-950 text-white shadow-sm">
        <div className="mx-auto max-w-5xl px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onGoHome}
                title="Home (session keeps running)"
                aria-label="Go to Home. This session keeps running."
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-900 text-lime-300 ring-1 ring-emerald-700/70 transition hover:bg-emerald-800 active:scale-95"
              >
                <Home className="h-4.5 w-4.5" />
              </button>
              <div className="min-w-0">
                {isRenamingSession ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onRenameSession(draftSessionName);
                      setIsRenamingSession(false);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={draftSessionName}
                      onChange={(e) => setDraftSessionName(e.target.value)}
                      onBlur={() => {
                        onRenameSession(draftSessionName);
                        setIsRenamingSession(false);
                      }}
                      placeholder="Session name (optional)"
                      maxLength={80}
                      autoFocus
                      className="w-44 rounded-lg border border-emerald-600 bg-emerald-900 px-2 py-0.5 text-sm font-bold text-white placeholder:text-emerald-300/70 focus:outline-none sm:w-56"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSessionName(session.name ?? '');
                      setIsRenamingSession(true);
                    }}
                    title="Click to name or rename session"
                    className="group flex max-w-full items-center gap-1.5 text-left"
                  >
                    <h1 className="truncate text-base font-bold leading-tight">
                      {getSessionLabel(session)}
                    </h1>
                    <Pencil className="h-3 w-3 shrink-0 text-emerald-300/70 opacity-70 transition group-hover:opacity-100" />
                  </button>
                )}
                <p className="truncate text-xs text-emerald-200">
                  {clubs
                    ? `Sparring · ${clubs[0].name} vs ${clubs[1].name} · ${modeSummary}`
                    : `${modeSummary} · ${session.players.length} players`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Court Flow Switcher */}
              <div
                className="hidden items-center rounded-xl bg-emerald-900/90 p-0.5 text-xs font-semibold sm:inline-flex"
                title="Switch court progression mode"
              >
                <button
                  type="button"
                  onClick={() => onSetCourtFlow('independent')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                    session.courtFlow === 'independent'
                      ? 'bg-lime-300 text-emerald-950'
                      : 'text-emerald-200 hover:text-white'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  Independent
                </button>
                <button
                  type="button"
                  onClick={() => onSetCourtFlow('synchronized')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                    session.courtFlow === 'synchronized'
                      ? 'bg-lime-300 text-emerald-950'
                      : 'text-emerald-200 hover:text-white'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Rounds
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenShare}
                title={
                  isLiveSharing
                    ? 'Live spectator link is active — tap to copy or manage'
                    : 'Share live spectator link with players'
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
                    <span className="hidden sm:inline">Live</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-lime-300" />
                    <span className="hidden md:inline">Share</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenTransfer('transfer')}
                title="Import, export, or browse past sessions"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
              >
                <FileJson className="h-3.5 w-3.5 text-lime-300" />
                <span className="hidden md:inline">Sessions</span>
              </button>

              <button
                type="button"
                onClick={handleFinishSessionClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-lime-300 px-3.5 py-2 text-xs font-extrabold text-emerald-950 shadow-xs transition hover:bg-lime-200 active:scale-[0.99]"
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">End &amp; Rankings</span>
                <span className="sm:hidden">Finish</span>
              </button>
            </div>
          </div>

          {/* Tab Bar */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <nav className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-emerald-900/80 p-1">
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
                onClick={() => setActiveTab('players')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  activeTab === 'players'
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
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        {activeTab === 'courts' && (
          <div className="space-y-4">
            {/* Mobile Court Flow Switcher */}
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-white px-3 py-2 sm:hidden">
              <span className="text-xs font-semibold text-stone-500">
                Court flow:
              </span>
              <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => onSetCourtFlow('independent')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    session.courtFlow === 'independent'
                      ? 'bg-emerald-900 text-lime-200'
                      : 'text-stone-600'
                  }`}
                >
                  Independent
                </button>
                <button
                  type="button"
                  onClick={() => onSetCourtFlow('synchronized')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    session.courtFlow === 'synchronized'
                      ? 'bg-emerald-900 text-lime-200'
                      : 'text-stone-600'
                  }`}
                >
                  Rounds
                </button>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {session.courtFlow === 'synchronized' ? (
                  activeCourtsCount === 0 ? (
                    <button
                      type="button"
                      onClick={onStartNextRound}
                      disabled={!canFillAtLeastOneCourt}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Start Round {session.currentRound + 1}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
                      <Layers className="h-4 w-4" />
                      Round {session.currentRound} · {activeCourtsCount} of{' '}
                      {session.courts.length} courts playing
                    </span>
                  )
                ) : (
                  openAssignableCourts.length > 0 && (
                    <button
                      type="button"
                      onClick={onAssignAllOpen}
                      disabled={!canFillAtLeastOneCourt}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Fill Open Courts
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => onSetAutoAssignNext(!session.autoAssignNext)}
                  title="Automatically start the next previewed match when a match finishes"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    session.autoAssignNext
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-100'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Auto-next: {session.autoAssignNext ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickAdd((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
                >
                  <UserPlus className="h-4 w-4 text-emerald-800" />
                  Add Player
                </button>
                <button
                  type="button"
                  onClick={onAddCourt}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
                >
                  <Plus className="h-4 w-4 text-emerald-800" />
                  Add Court
                </button>
              </div>
            </div>

            {/* Live Sparring Club Scoreboard Strip */}
            {clubs && clubStandings && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 shadow-xs">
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

            {/* Inline Quick-Add Player Drawer */}
            {showQuickAdd && (
              <form
                onSubmit={handleQuickAddSubmit}
                className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-950">
                    {isFixedDoubles
                      ? 'Add new pair (or leave 2nd blank for unpaired player)'
                      : 'Quick add player (joins at equal-rate baseline)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickAdd(false)}
                    className="rounded-md p-1 text-stone-500 hover:bg-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {clubs && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-stone-600">
                      Joining club:
                    </span>
                    {clubs.map((club, idx) => {
                      const active = resolvedQuickClubId === club.id;
                      const activeCls =
                        idx === 0
                          ? 'border-emerald-700 bg-emerald-900 text-lime-200'
                          : 'border-sky-700 bg-sky-900 text-sky-100';
                      const dotCls =
                        idx === 0 ? 'bg-emerald-400' : 'bg-sky-400';
                      return (
                        <button
                          key={club.id}
                          type="button"
                          onClick={() => setQuickClubId(club.id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                            active
                              ? activeCls
                              : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full ${dotCls}`} />
                          {club.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <PlayerSuggestInput
                    value={quickName}
                    onChange={setQuickName}
                    knownNames={knownPlayerNames}
                    excludeNames={[
                      ...session.players.map((p) => p.name),
                      quickPairB,
                    ]}
                    allowCommaList={!isFixedDoubles}
                    onSelectDirect={
                      isFixedDoubles
                        ? undefined
                        : (name) => {
                            onAddPlayer(name, resolvedQuickClubId);
                            setShowQuickAdd(false);
                          }
                    }
                    placeholder={
                      isFixedDoubles ? 'Player 1 name' : 'New player name'
                    }
                    autoFocus
                  />
                  {isFixedDoubles && (
                    <PlayerSuggestInput
                      value={quickPairB}
                      onChange={setQuickPairB}
                      knownNames={knownPlayerNames}
                      excludeNames={[
                        ...session.players.map((p) => p.name),
                        quickName,
                      ]}
                      placeholder="Partner name (optional)"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={!quickName.trim()}
                    className="rounded-xl bg-emerald-900 px-4 py-2 text-sm font-bold text-lime-200 hover:bg-emerald-800 disabled:bg-stone-300 disabled:text-stone-500"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}

            {/* Active Courts Grid */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {session.courts.map((court) => {
                const courtMode = getCourtMode(session, court.id);
                const required = playersRequiredForMode(courtMode);
                const perSide = courtMode === 'doubles' ? 2 : 1;
                const waitingForRound =
                  session.courtFlow === 'synchronized' &&
                  roundActive &&
                  court.currentMatch === null &&
                  court.completedRoundNumber === session.currentRound;

                const canAssignThisCourt = clubs
                  ? isFixedDoubles && availableFixedPairsByClub
                    ? availableFixedPairsByClub[0] >= 1 &&
                      availableFixedPairsByClub[1] >= 1
                    : waitingByClub
                      ? waitingByClub[0].length >= perSide &&
                        waitingByClub[1].length >= perSide
                      : false
                  : isFixedDoubles
                    ? availableFixedPairsCount >= 2
                    : waitingPlayers.length >= required;

                const availableCountLabel = clubs
                  ? isFixedDoubles && availableFixedPairsByClub
                    ? `Need 1 pair per club (${clubs[0].name}: ${availableFixedPairsByClub[0]}, ${clubs[1].name}: ${availableFixedPairsByClub[1]})`
                    : waitingByClub
                      ? `Need ${perSide} per club (${clubs[0].name}: ${waitingByClub[0].length}, ${clubs[1].name}: ${waitingByClub[1].length})`
                      : ''
                  : isFixedDoubles
                    ? `Need 2 available fixed pairs (${availableFixedPairsCount} ready)`
                    : `Need ${required} available players (${waitingPlayers.length} waiting)`;

                return (
                  <CourtCard
                    key={court.id}
                    session={session}
                    court={court}
                    stats={stats}
                    playerById={playerById}
                    canRemove={session.courts.length > 1}
                    isWaitingForRoundEnd={waitingForRound}
                    canAssign={canAssignThisCourt}
                    availableCountLabel={availableCountLabel}
                    onAssign={onAssignCourt}
                    onReroll={onRerollCourt}
                    onCancel={onCancelCourt}
                    onPauseMatch={onPauseMatch}
                    onUpdateLiveScore={onUpdateLiveScore}
                    onComplete={onCompleteMatch}
                    onSwapPlayer={onSwapPlayer}
                    onRename={onRenameCourt}
                    onRemove={onRemoveCourt}
                  />
                );
              })}
            </div>

            {/* Unfinished / On-Hold Matches with Temporary Scores */}
            {(session.pausedMatches?.length ?? 0) > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
                    <PauseCircle className="h-4 w-4 text-amber-700" />
                    Unfinished Matches on Hold ({session.pausedMatches!.length})
                  </h2>
                  <span className="text-xs text-amber-800">
                    Temporary scores are saved automatically
                  </span>
                </div>

                <ul className="mt-3 space-y-2">
                  {session.pausedMatches!.map((pm) => {
                    const nameOf = (id: string) =>
                      playerById.get(id)?.name ?? 'Unknown';
                    const hasOpenCourt = session.courts.some(
                      (c) => c.currentMatch === null,
                    );
                    const allPlayersAvailable = [
                      ...pm.teamA,
                      ...pm.teamB,
                    ].every((id) => {
                      const pl = playerById.get(id);
                      return (
                        pl && pl.status === 'active' && !stats[id]?.isOnCourt
                      );
                    });
                    const canResume = hasOpenCourt && allPlayersAvailable;

                    return (
                      <li
                        key={pm.id}
                        className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-white p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-stone-900">
                            {pm.teamA.map(nameOf).join(' & ')}{' '}
                            <span className="text-xs font-black text-stone-400">
                              vs
                            </span>{' '}
                            {pm.teamB.map(nameOf).join(' & ')}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md bg-emerald-950 px-2 py-0.5 font-mono font-black text-lime-300">
                              {pm.liveScore.gamesA} – {pm.liveScore.gamesB}
                            </span>
                            <span className="font-mono font-bold text-stone-700">
                              {formatLivePointLabel(pm.liveScore)}
                            </span>
                            <span className="text-stone-400">
                              · {pm.courtName}
                            </span>
                            {!canResume && (
                              <span className="text-[11px] font-semibold text-amber-700">
                                ({!hasOpenCourt ? 'No open court' : 'Player busy/paused'})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!canResume}
                            onClick={() => onResumePausedMatch(pm.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-bold text-lime-200 transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Resume
                          </button>
                          <button
                            type="button"
                            onClick={() => onCompletePausedMatch(pm.id)}
                            title="Record this temporary score in Match History"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                          >
                            <Check className="h-3.5 w-3.5 text-emerald-700" />
                            Save Score
                          </button>
                          <button
                            type="button"
                            onClick={() => onDiscardPausedMatch(pm.id)}
                            title="Discard paused match"
                            className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Upcoming Matches / Rounds Roster Preview */}
            <UpcomingPreview
              session={session}
              playerById={playerById}
              onReshuffle={onReshuffleUpcoming}
              onStartCourtNow={onAssignCourt}
              onStartNextRoundNow={onStartNextRound}
            />

            {/* Compact Waiting Bench */}
            <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-md shadow-stone-900/10">
              <div className="-mx-4 -mt-4 mb-1 border-b border-stone-200 bg-stone-100 px-4 py-3 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
                  <Armchair className="h-4 w-4 text-emerald-800" />
                  Waiting Bench ({waitingPlayers.length})
                </h2>
                <span className="text-xs text-stone-500">
                  Priority order by fewest games &amp; longest rest
                </span>
              </div>

              {waitingPlayers.length === 0 ? (
                <p className="mt-2.5 text-xs text-stone-500">
                  All active players are currently on court!
                </p>
              ) : clubs && waitingByClub ? (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {clubs.map((club, clubIdx) => {
                    const list = waitingByClub[clubIdx];
                    const perSide = session.mode === 'doubles' ? 2 : 1;
                    const boxCls =
                      clubIdx === 0
                        ? 'border-emerald-200/80 bg-emerald-50/40'
                        : 'border-sky-200/80 bg-sky-50/40';
                    const dotCls =
                      clubIdx === 0 ? 'bg-emerald-600' : 'bg-sky-600';
                    const titleCls =
                      clubIdx === 0 ? 'text-emerald-950' : 'text-sky-950';
                    const nextChipCls =
                      clubIdx === 0
                        ? 'border-emerald-200 bg-emerald-100/70 text-emerald-950'
                        : 'border-sky-200 bg-sky-100/70 text-sky-950';

                    return (
                      <div
                        key={club.id}
                        className={`rounded-xl border p-3 ${boxCls}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${titleCls}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${dotCls}`} />
                            {club.name}
                          </span>
                          <span className="text-[11px] font-semibold text-stone-500">
                            {list.length} waiting
                          </span>
                        </div>
                        {list.length === 0 ? (
                          <p className="mt-2 text-xs text-stone-400">
                            All active players on court
                          </p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {list.map((player, idx) => {
                              const st = stats[player.id];
                              return (
                                <div
                                  key={player.id}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                                    idx < perSide
                                      ? nextChipCls
                                      : 'border-stone-200 bg-white text-stone-700'
                                  }`}
                                >
                                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] font-black text-stone-500">
                                    {idx + 1}
                                  </span>
                                  <span>{player.name}</span>
                                  <span className="text-[10px] font-semibold text-stone-500">
                                    {st?.gamesPlayed ?? 0}g
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {waitingPlayers.map((player, idx) => {
                    const st = stats[player.id];
                    return (
                      <div
                        key={player.id}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                          idx < playersRequiredForMode(session.mode)
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                            : 'border-stone-200 bg-stone-50 text-stone-700'
                        }`}
                      >
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-black text-stone-500 shadow-2xs">
                          {idx + 1}
                        </span>
                        <span>{player.name}</span>
                        <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-stone-500">
                          {st?.gamesPlayed ?? 0}g
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'players' && (
          <PlayersPanel
            session={session}
            stats={stats}
            knownPlayerNames={knownPlayerNames}
            onAddPlayer={onAddPlayer}
            onAddFixedPair={onAddFixedPair}
            onPairPlayers={onPairPlayers}
            onUnpairPlayers={onUnpairPlayers}
            onToggleStatus={onTogglePlayerStatus}
            onRemovePlayer={onRemovePlayer}
          />
        )}

        {activeTab === 'history' && (
          <HistoryPanel
            session={session}
            playerById={playerById}
            onUndoLast={onUndoLastMatch}
            onUpdateMatchResult={onUpdateMatchResult}
          />
        )}
      </main>

      {/* Finish Session Modal */}
      {showFinishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center gap-2 text-emerald-950">
              <Trophy className="h-5 w-5 text-amber-500" />
              <h2 className="text-base font-bold">
                End Session &amp; View Rankings?
              </h2>
            </div>

            {activeCourtsCount > 0 ? (
              <p className="mt-2 text-sm text-stone-600">
                {activeCourtsCount} court
                {activeCourtsCount === 1 ? ' still has' : 's still have'} a
                match in progress. Finish active matches first to count them, or
                end now to view final rankings for the{' '}
                <span className="font-bold text-stone-900">
                  {session.matchHistory.length} completed{' '}
                  {session.matchHistory.length === 1 ? 'match' : 'matches'}
                </span>
                .
              </p>
            ) : (
              <p className="mt-2 text-sm text-stone-600">
                No completed matches have been recorded yet. You can still end
                now to see the summary or go back and finish a match first.
              </p>
            )}

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setShowFinishModal(false);
                  onFinishSession();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
              >
                <Trophy className="h-4 w-4" />
                End Session &amp; Show Winners
              </button>
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                className="w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-600 transition hover:bg-stone-50"
              >
                Keep Playing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
