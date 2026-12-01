import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Minus,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type {
  Court,
  LiveMatchScore,
  MatchScore,
  MatchWinner,
  Player,
  PlayerStats,
  Session,
} from '../types';
import {
  adjustLiveGames,
  awardTennisPoint,
  createInitialLiveScore,
  formatLivePointLabel,
  hasNonZeroLivePoints,
  hasNonZeroLiveScore,
  resetLivePoints,
  setLivePointDirect,
  TENNIS_POINTS,
  toggleLiveNoAd,
  undoLiveScore,
} from '../engine/scoring';
import { getCourtMode, playersRequiredForMode } from '../engine/stats';

interface CourtCardProps {
  session: Session;
  court: Court;
  stats: Record<string, PlayerStats>;
  playerById: Map<string, Player>;
  canRemove: boolean;
  isWaitingForRoundEnd: boolean;
  canAssign: boolean;
  availableCountLabel: string;
  onAssign: (courtId: string) => void;
  onReroll: (courtId: string) => void;
  onCancel: (courtId: string) => void;
  onPauseMatch: (courtId: string) => void;
  onUpdateLiveScore: (
    courtId: string,
    updater: (current: LiveMatchScore) => LiveMatchScore,
  ) => void;
  onComplete: (
    courtId: string,
    result?: {
      score?: MatchScore;
      winner?: MatchWinner;
    },
  ) => void;
  onSwapPlayer: (courtId: string, outPlayerId: string, inPlayerId: string) => void;
  onRename: (courtId: string, newName: string) => void;
  onRemove: (courtId: string) => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function CourtCard({
  session,
  court,
  stats,
  playerById,
  canRemove,
  isWaitingForRoundEnd,
  canAssign,
  availableCountLabel,
  onAssign,
  onReroll,
  onCancel,
  onPauseMatch,
  onUpdateLiveScore,
  onComplete,
  onSwapPlayer,
  onRename,
  onRemove,
}: CourtCardProps) {
  const [now, setNow] = useState(() => Date.now());
  const [isFinishing, setIsFinishing] = useState(false);
  const [showDirectScoreEditor, setShowDirectScoreEditor] = useState(false);
  const [scoreA, setScoreA] = useState<string>('');
  const [scoreB, setScoreB] = useState<string>('');
  const [pickedWinner, setPickedWinner] = useState<MatchWinner | undefined>(
    undefined,
  );
  const [swappingPlayerId, setSwappingPlayerId] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftName, setDraftName] = useState(court.name);

  const match = court.currentMatch;
  const courtMode = getCourtMode(session, court.id);
  const liveScore = match?.liveScore ?? createInitialLiveScore();
  const hasLiveScore = hasNonZeroLiveScore(match?.liveScore);
  const hasMidGamePts = hasNonZeroLivePoints(match?.liveScore);

  useEffect(() => {
    if (!match) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [match?.id]);

  // Reset inline UI when match changes
  useEffect(() => {
    setIsFinishing(false);
    setShowDirectScoreEditor(false);
    setScoreA('');
    setScoreB('');
    setPickedWinner(undefined);
    setSwappingPlayerId(null);
  }, [match?.id]);

  const nameOf = (id: string) => playerById.get(id)?.name ?? 'Unknown';

  const idleBenchPlayers = session.players.filter(
    (p) => p.status === 'active' && !stats[p.id]?.isOnCourt,
  );

  const handleSaveRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== court.name) {
      onRename(court.id, trimmed);
    } else {
      setDraftName(court.name);
    }
    setIsRenaming(false);
  };

  const openFinishTray = () => {
    if (hasLiveScore) {
      setScoreA(String(liveScore.gamesA));
      setScoreB(String(liveScore.gamesB));
    } else {
      setScoreA('');
      setScoreB('');
    }
    setPickedWinner(undefined);
    setIsFinishing(true);
  };

  const handleSaveCompletion = () => {
    const hasScore = scoreA.trim() !== '' && scoreB.trim() !== '';

    if (hasScore) {
      const a = Math.max(0, Number.parseInt(scoreA, 10) || 0);
      const b = Math.max(0, Number.parseInt(scoreB, 10) || 0);
      onComplete(court.id, {
        score: { teamA: a, teamB: b },
      });
    } else if (pickedWinner) {
      onComplete(court.id, { winner: pickedWinner });
    } else {
      onComplete(court.id);
    }
  };

  const renderPlayerButton = (pid: string, side: 'teamA' | 'teamB') => {
    const isSelected = swappingPlayerId === pid;
    const st = stats[pid];
    return (
      <button
        key={pid}
        type="button"
        onClick={() => setSwappingPlayerId(isSelected ? null : pid)}
        title="Tap to swap player"
        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
          isSelected
            ? 'border-emerald-700 bg-lime-200 text-emerald-950 ring-2 ring-emerald-700/20'
            : side === 'teamA'
              ? 'border-emerald-200 bg-white text-stone-900 hover:border-emerald-400'
              : 'border-sky-200 bg-white text-stone-900 hover:border-sky-400'
        }`}
      >
        <span className="truncate text-sm font-bold">{nameOf(pid)}</span>
        <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
          {st?.gamesPlayed ?? 0}g
        </span>
      </button>
    );
  };

  const otherTeamPlayers =
    match && swappingPlayerId
      ? match.teamA.includes(swappingPlayerId)
        ? match.teamB
        : match.teamA
      : [];

  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
      {/* Court Header */}
      <div className="flex items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {isRenaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveRename();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                autoFocus
                onBlur={handleSaveRename}
                className="w-36 rounded-lg border border-emerald-600 bg-white px-2 py-1 text-sm font-bold text-stone-900 focus:outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftName(court.name);
                setIsRenaming(true);
              }}
              className="group flex min-w-0 items-center gap-1.5 text-left"
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  match ? 'bg-emerald-500' : 'bg-stone-300'
                }`}
              />
              <h3 className="truncate text-base font-bold text-stone-900">
                {court.name}
              </h3>
              <Pencil className="h-3.5 w-3.5 shrink-0 text-stone-400 opacity-0 transition group-hover:opacity-100" />
            </button>
          )}

          {match?.roundNumber ? (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
              R{match.roundNumber}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {match ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-200/70 px-2.5 py-1 font-mono text-xs font-semibold text-stone-700">
              <Clock className="h-3 w-3" />
              {formatDuration(now - match.startedAt)}
            </span>
          ) : (
            canRemove && (
              <button
                type="button"
                onClick={() => onRemove(court.id)}
                title="Remove court"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )
          )}
        </div>
      </div>

      {/* Court Body */}
      <div className="p-4">
        {match ? (
          <div className="space-y-3.5">
            {/* Tennis Court Surface Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              <div className="space-y-2 rounded-xl bg-emerald-50/70 p-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Team A
                  </span>
                  {hasLiveScore && (
                    <span className="font-mono text-xs font-black text-emerald-950">
                      {liveScore.gamesA}{' '}
                      <span className="text-emerald-700">
                        ({liveScore.pointsA})
                      </span>
                    </span>
                  )}
                </div>
                {match.teamA.map((pid) => renderPlayerButton(pid, 'teamA'))}
              </div>

              <div className="flex items-center justify-center">
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-black tracking-wider text-stone-500">
                  VS
                </span>
              </div>

              <div className="space-y-2 rounded-xl bg-sky-50/70 p-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                    Team B
                  </span>
                  {hasLiveScore && (
                    <span className="font-mono text-xs font-black text-sky-950">
                      {liveScore.gamesB}{' '}
                      <span className="text-sky-700">
                        ({liveScore.pointsB})
                      </span>
                    </span>
                  )}
                </div>
                {match.teamB.map((pid) => renderPlayerButton(pid, 'teamB'))}
              </div>
            </div>

            {/* Live Game & Point Scoreboard */}
            {!isFinishing && (
              <div className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/90 p-3">
                {/* Direct Game Score Tracking (0–0, 1–0, 1–2, etc.) */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, (sc) =>
                          adjustLiveGames(sc, 'teamA', -1),
                        )
                      }
                      disabled={liveScore.gamesA <= 0}
                      aria-label="Decrease Team A games"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700 transition hover:bg-stone-100 disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, (sc) =>
                          adjustLiveGames(sc, 'teamA', 1),
                        )
                      }
                      aria-label="Increase Team A games"
                      className="flex h-8 items-center gap-1 rounded-lg bg-emerald-900 px-2.5 text-xs font-extrabold text-lime-200 transition hover:bg-emerald-800 active:scale-[0.98]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Game</span>
                    </button>
                  </div>

                  <div className="flex flex-col items-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                      Games
                    </span>
                    <span className="font-mono text-lg font-black leading-tight text-stone-900">
                      <span className="text-emerald-900">
                        {liveScore.gamesA}
                      </span>
                      <span className="mx-1.5 text-stone-300">–</span>
                      <span className="text-sky-900">{liveScore.gamesB}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, (sc) =>
                          adjustLiveGames(sc, 'teamB', 1),
                        )
                      }
                      aria-label="Increase Team B games"
                      className="flex h-8 items-center gap-1 rounded-lg bg-sky-900 px-2.5 text-xs font-extrabold text-sky-100 transition hover:bg-sky-800 active:scale-[0.98]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Game</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, (sc) =>
                          adjustLiveGames(sc, 'teamB', -1),
                        )
                      }
                      disabled={liveScore.gamesB <= 0}
                      aria-label="Decrease Team B games"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700 transition hover:bg-stone-100 disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Current Game Points (0, 15, 30, 40, AD) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Pts:
                    </span>
                    <span className="font-mono text-xs font-extrabold text-stone-800">
                      {formatLivePointLabel(liveScore)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, toggleLiveNoAd)
                      }
                      title="Toggle Standard Ad vs No-Ad deciding point at 40-40"
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                        liveScore.noAd
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-stone-200 bg-white text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {liveScore.noAd ? 'No-Ad' : 'Ad'}
                    </button>

                    {liveScore.history.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLiveScore(court.id, undoLiveScore)
                        }
                        title="Undo last score change"
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-600 hover:bg-stone-100"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowDirectScoreEditor((v) => !v)}
                      title="Set points (0/15/30/40/AD) directly"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                        showDirectScoreEditor
                          ? 'border-emerald-700 bg-emerald-900 text-lime-200'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      Set Pts
                    </button>
                  </div>
                </div>

                {/* Quick +1 Point Tap Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateLiveScore(court.id, (sc) =>
                        awardTennisPoint(sc, 'teamA'),
                      )
                    }
                    className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-extrabold text-emerald-950 shadow-2xs transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.99]"
                  >
                    <span>+ Pt Team A</span>
                    <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-xs text-emerald-900">
                      {liveScore.pointsA}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateLiveScore(court.id, (sc) =>
                        awardTennisPoint(sc, 'teamB'),
                      )
                    }
                    className="flex items-center justify-between rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs font-extrabold text-sky-950 shadow-2xs transition hover:border-sky-500 hover:bg-sky-50 active:scale-[0.99]"
                  >
                    <span>+ Pt Team B</span>
                    <span className="rounded-md bg-sky-100 px-1.5 py-0.5 font-mono text-xs text-sky-900">
                      {liveScore.pointsB}
                    </span>
                  </button>
                </div>

                {/* Direct Point Selector */}
                {showDirectScoreEditor && (
                  <div className="space-y-2 border-t border-stone-200 pt-2.5">
                    {(
                      [
                        {
                          side: 'teamA' as const,
                          label: 'Team A Points',
                          pts: liveScore.pointsA,
                          activeCls: 'bg-emerald-900 text-lime-200 border-emerald-900',
                          labelCls: 'text-emerald-900',
                        },
                        {
                          side: 'teamB' as const,
                          label: 'Team B Points',
                          pts: liveScore.pointsB,
                          activeCls: 'bg-sky-900 text-sky-100 border-sky-900',
                          labelCls: 'text-sky-900',
                        },
                      ] as const
                    ).map(({ side, label, pts, activeCls, labelCls }) => (
                      <div key={side} className="space-y-1">
                        <span
                          className={`block text-[11px] font-bold uppercase tracking-wider ${labelCls}`}
                        >
                          {label}
                        </span>
                        <div className="grid grid-cols-5 gap-1">
                          {TENNIS_POINTS.map((pt) => (
                            <button
                              key={pt}
                              type="button"
                              onClick={() =>
                                onUpdateLiveScore(court.id, (sc) =>
                                  setLivePointDirect(sc, side, pt),
                                )
                              }
                              className={`rounded-lg border py-1.5 font-mono text-xs font-bold transition ${
                                pts === pt
                                  ? activeCls
                                  : 'border-stone-200 bg-white text-stone-600 hover:border-stone-400'
                              }`}
                            >
                              {pt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}

                    {hasMidGamePts && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLiveScore(court.id, resetLivePoints)
                          }
                          className="text-[11px] font-semibold text-stone-500 hover:text-stone-800 hover:underline"
                        >
                          Reset current points (0–0)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Swap Player Drawer */}
            {swappingPlayerId && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Swap {nameOf(swappingPlayerId)} with:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSwappingPlayerId(null)}
                    className="rounded-md p-1 text-stone-500 hover:bg-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {idleBenchPlayers.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-[11px] font-semibold text-stone-500">
                      Waiting players
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {idleBenchPlayers.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onSwapPlayer(court.id, swappingPlayerId, p.id);
                            setSwappingPlayerId(null);
                          }}
                          className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 transition hover:border-emerald-600 hover:bg-lime-100"
                        >
                          {p.name} ({stats[p.id]?.gamesPlayed ?? 0}g)
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {courtMode === 'doubles' && otherTeamPlayers.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-[11px] font-semibold text-stone-500">
                      Switch sides on this court
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {otherTeamPlayers.map((pid) => (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => {
                            onSwapPlayer(court.id, swappingPlayerId, pid);
                            setSwappingPlayerId(null);
                          }}
                          className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-sky-900 transition hover:border-sky-500 hover:bg-sky-50"
                        >
                          ⇄ {nameOf(pid)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {idleBenchPlayers.length === 0 && courtMode === 'singles' && (
                  <p className="mt-2 text-xs text-stone-500">
                    No waiting players available to swap right now.
                  </p>
                )}
              </div>
            )}

            {/* Finish & Optional Score Tray */}
            {isFinishing ? (
              <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-600">
                    Finish Match (Score Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsFinishing(false)}
                    className="rounded-md p-1 text-stone-500 hover:bg-stone-200/70"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Quick Winner Selection */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPickedWinner((w) => (w === 'teamA' ? undefined : 'teamA'))
                    }
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      pickedWinner === 'teamA'
                        ? 'border-emerald-700 bg-emerald-900 text-lime-200'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-emerald-400'
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Team A Won
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPickedWinner((w) => (w === 'teamB' ? undefined : 'teamB'))
                    }
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      pickedWinner === 'teamB'
                        ? 'border-sky-700 bg-sky-900 text-sky-100'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-sky-400'
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    Team B Won
                  </button>
                </div>

                {/* Optional Numeric Games Score */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-emerald-900">
                      Team A Games
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      inputMode="numeric"
                      value={scoreA}
                      onChange={(e) => setScoreA(e.target.value)}
                      placeholder="—"
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-center text-base font-bold text-stone-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <span className="pt-5 text-sm font-bold text-stone-400">–</span>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-sky-900">
                      Team B Games
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      inputMode="numeric"
                      value={scoreB}
                      onChange={(e) => setScoreB(e.target.value)}
                      placeholder="—"
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-center text-base font-bold text-stone-900 focus:border-sky-700 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Common Casual Tennis Score Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-stone-500">
                    Quick:
                  </span>
                  {[
                    [4, 2],
                    [4, 3],
                    [6, 4],
                    [6, 3],
                    [7, 5],
                  ].map(([a, b]) => (
                    <button
                      key={`${a}-${b}`}
                      type="button"
                      onClick={() => {
                        setScoreA(String(a));
                        setScoreB(String(b));
                      }}
                      className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs font-semibold text-stone-600 hover:border-emerald-500 hover:text-emerald-900"
                    >
                      {a}–{b}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const prevA = scoreA;
                      setScoreA(scoreB);
                      setScoreB(prevA);
                    }}
                    className="ml-auto rounded-lg px-2 py-1 text-xs font-semibold text-stone-500 hover:bg-stone-200/70"
                  >
                    Flip
                  </button>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveCompletion}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
                  >
                    <Check className="h-4 w-4" />
                    {scoreA !== '' && scoreB !== ''
                      ? `Save ${scoreA}–${scoreB}`
                      : pickedWinner
                        ? 'Save Winner'
                        : 'Finish (No Score)'}
                  </button>
                </div>
              </div>
            ) : (
              /* Primary Match Actions */
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={openFinishTray}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 transition hover:bg-emerald-800 active:scale-[0.99]"
                >
                  <Check className="h-4 w-4" />
                  Finish Match
                </button>
                <button
                  type="button"
                  onClick={() => onPauseMatch(court.id)}
                  title="Pause unfinished match and save its temporary score to resume later"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-950 transition hover:bg-amber-100"
                >
                  <PauseCircle className="h-4 w-4" />
                  Hold
                </button>
                <button
                  type="button"
                  onClick={() => onReroll(court.id)}
                  title="Reroll lineup"
                  className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-2.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onCancel(court.id)}
                  title="Cancel match without counting"
                  className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white p-2.5 text-stone-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        ) : isWaitingForRoundEnd ? (
          <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 px-4 py-6 text-center">
            <p className="text-sm font-semibold text-emerald-900">
              Done for Round {session.currentRound}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Waiting for other courts to finish before starting Round{' '}
              {session.currentRound + 1}.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-6 text-center">
            <p className="text-sm font-semibold text-stone-700">Court Open</p>
            <p className="mt-0.5 text-xs text-stone-500">
              {canAssign
                ? `Ready to assign ${playersRequiredForMode(courtMode)} players`
                : availableCountLabel}
            </p>
            <button
              type="button"
              onClick={() => onAssign(court.id)}
              disabled={!canAssign}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-400"
            >
              <Play className="h-4 w-4 fill-current" />
              Assign Next Match
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
