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
  stepDownTennisPoint,
  TENNIS_POINTS,
  toggleLiveNoAd,
  undoLiveScore,
} from '../engine/scoring';
import {
  getClubById,
  getCourtMode,
  getSessionClubs,
  playersRequiredForMode,
} from '../engine/stats';
import { getGroupKey } from '../engine/scheduler';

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
  const [rerollFromGroup, setRerollFromGroup] = useState<string | null>(null);
  const [showSamePlayersNote, setShowSamePlayersNote] = useState(false);

  const match = court.currentMatch;
  const matchGroupKey = match ? getGroupKey([...match.teamA, ...match.teamB]) : null;

  // After a reroll, tell the user when fairness forced the same players back.
  useEffect(() => {
    if (rerollFromGroup === null) return;
    setRerollFromGroup(null);
    if (matchGroupKey !== rerollFromGroup) {
      setShowSamePlayersNote(false);
      return;
    }
    setShowSamePlayersNote(true);
    const id = window.setTimeout(() => setShowSamePlayersNote(false), 4000);
    return () => window.clearTimeout(id);
  }, [match?.id]);
  const courtMode = getCourtMode(session, court.id);
  const clubs = getSessionClubs(session);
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

  const teamALabel = match ? match.teamA.map(nameOf).join(' & ') : 'Team A';
  const teamBLabel = match ? match.teamB.map(nameOf).join(' & ') : 'Team B';

  const swappingPlayerClubId = swappingPlayerId
    ? playerById.get(swappingPlayerId)?.clubId
    : undefined;
  const swappingClub = clubs
    ? getClubById(session, swappingPlayerClubId)
    : undefined;

  const idleBenchPlayers = session.players.filter(
    (p) =>
      p.status === 'active' &&
      !stats[p.id]?.isOnCourt &&
      (!clubs || !swappingPlayerClubId || p.clubId === swappingPlayerClubId),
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

  const renderPlayerButton = (pid: string) => {
    const isSelected = swappingPlayerId === pid;
    const st = stats[pid];
    return (
      <button
        key={pid}
        type="button"
        onClick={() => setSwappingPlayerId(isSelected ? null : pid)}
        title="Tap to swap player"
        className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-center transition ${
          isSelected
            ? 'bg-lime-200 text-emerald-950 ring-1 ring-emerald-700/50'
            : 'text-stone-900 hover:bg-white/75'
        }`}
      >
        <span className="truncate text-sm font-bold">{nameOf(pid)}</span>
        <span className="shrink-0 rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-stone-500">
          {st?.gamesPlayed ?? 0}g
        </span>
      </button>
    );
  };

  const otherTeamPlayers =
    !clubs && match && swappingPlayerId
      ? match.teamA.includes(swappingPlayerId)
        ? match.teamB
        : match.teamA
      : [];

  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-white shadow-md shadow-stone-900/10 ${
        match ? 'border-emerald-900' : 'border-stone-200'
      }`}
    >
      {/* Court Header: dark green when a match is live so stacked courts read as separate blocks */}
      <div
        className={`flex items-center justify-between gap-2 px-4 py-3 ${
          match
            ? 'bg-emerald-900'
            : 'border-b border-stone-100 bg-stone-50/80'
        }`}
      >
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
                  match ? 'bg-lime-300' : 'bg-stone-300'
                }`}
              />
              <h3
                className={`truncate text-base font-bold ${
                  match ? 'text-white' : 'text-stone-900'
                }`}
              >
                {court.name}
              </h3>
              <Pencil
                className={`h-3.5 w-3.5 shrink-0 opacity-0 transition group-hover:opacity-100 ${
                  match ? 'text-emerald-200' : 'text-stone-400'
                }`}
              />
            </button>
          )}

          {match?.roundNumber ? (
            <span className="rounded-full bg-lime-200 px-2 py-0.5 text-[11px] font-bold text-emerald-950">
              R{match.roundNumber}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {match ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-50">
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
          <div className="space-y-3">
            {/* Side-by-Side Teams with Minimalistic PTS Pill Below Each Team */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    side: 'teamA' as const,
                    playerIds: match.teamA,
                    teamLabel: teamALabel,
                    clubName: clubs?.[0].name,
                    clubBadgeCls: 'bg-emerald-100/90 text-emerald-900',
                    clubDotCls: 'bg-emerald-600',
                    pts: liveScore.pointsA,
                    colCls: 'bg-emerald-50/80',
                    plusPtCls:
                      'bg-emerald-900 text-lime-200 hover:bg-emerald-800',
                    ptTextCls: 'text-emerald-950',
                  },
                  {
                    side: 'teamB' as const,
                    playerIds: match.teamB,
                    teamLabel: teamBLabel,
                    clubName: clubs?.[1].name,
                    clubBadgeCls: 'bg-sky-100/90 text-sky-900',
                    clubDotCls: 'bg-sky-600',
                    pts: liveScore.pointsB,
                    colCls: 'bg-sky-50/80',
                    plusPtCls: 'bg-sky-900 text-sky-100 hover:bg-sky-800',
                    ptTextCls: 'text-sky-950',
                  },
                ] as const
              ).map((col) => (
                <div
                  key={col.side}
                  className={`flex flex-col justify-between gap-2.5 rounded-xl p-2.5 ${col.colCls}`}
                >
                  {/* Club Badge + Player Names */}
                  <div className="space-y-0.5">
                    {col.clubName && (
                      <div className="mb-1 flex justify-center">
                        <span
                          className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${col.clubBadgeCls}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${col.clubDotCls}`}
                          />
                          <span className="truncate">{col.clubName}</span>
                        </span>
                      </div>
                    )}
                    {col.playerIds.map((pid) => renderPlayerButton(pid))}
                  </div>

                  {/* Minimalistic PTS Pill Stepper */}
                  {!isFinishing && (
                    <div className="flex flex-col items-center gap-1">
                      <span className="text-[9px] font-extrabold uppercase tracking-widest text-stone-400">
                        PTS
                      </span>
                      <div className="flex w-full items-center justify-between rounded-full border border-stone-200 bg-white p-0.5 shadow-2xs">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLiveScore(court.id, (sc) =>
                              stepDownTennisPoint(sc, col.side),
                            )
                          }
                          disabled={col.pts === '0'}
                          aria-label={`Decrease points for ${col.teamLabel}`}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-stone-100 text-stone-600 transition hover:bg-stone-200 active:scale-95 disabled:opacity-35"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span
                          className={`font-mono text-sm font-black ${col.ptTextCls}`}
                        >
                          {col.pts}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLiveScore(court.id, (sc) =>
                              awardTennisPoint(sc, col.side),
                            )
                          }
                          aria-label={`Add point for ${col.teamLabel}`}
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 ${col.plusPtCls}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Games Bar (aligned Left = Team A, Right = Team B) + Slim Utilities */}
            {!isFinishing && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/80 px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, (sc) =>
                          adjustLiveGames(sc, 'teamA', -1),
                        )
                      }
                      disabled={liveScore.gamesA <= 0}
                      aria-label={`Decrease games for ${teamALabel}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 active:scale-95 disabled:opacity-35"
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
                      aria-label={`Increase games for ${teamALabel}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-900 text-lime-200 transition hover:bg-emerald-800 active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-col items-center leading-tight">
                    <span className="text-[9px] font-extrabold uppercase tracking-widest text-stone-400">
                      Games
                    </span>
                    <span className="font-mono text-base font-black text-stone-900">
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
                      aria-label={`Increase games for ${teamBLabel}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-900 text-sky-100 transition hover:bg-sky-800 active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, (sc) =>
                          adjustLiveGames(sc, 'teamB', -1),
                        )
                      }
                      disabled={liveScore.gamesB <= 0}
                      aria-label={`Decrease games for ${teamBLabel}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 active:scale-95 disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Minimal Utility Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                  <span className="font-mono text-xs font-bold text-stone-500">
                    {liveScore.pointsA === 'AD'
                      ? `Adv ${teamALabel}`
                      : liveScore.pointsB === 'AD'
                        ? `Adv ${teamBLabel}`
                        : formatLivePointLabel(liveScore)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLiveScore(court.id, toggleLiveNoAd)
                      }
                      title="Toggle Standard Ad vs No-Ad deciding point at 40-40"
                      className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                        liveScore.noAd
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80'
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
                        className="inline-flex items-center gap-1 rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-bold text-stone-600 transition hover:bg-stone-200/80"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowDirectScoreEditor((v) => !v)}
                      title="Set points (0/15/30/40/AD) directly"
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                        showDirectScoreEditor
                          ? 'bg-emerald-900 text-lime-200'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200/80'
                      }`}
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      Set
                    </button>
                  </div>
                </div>

                {/* Direct Point Selector */}
                {showDirectScoreEditor && (
                  <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/90 p-3">
                    {(
                      [
                        {
                          side: 'teamA' as const,
                          label: teamALabel,
                          pts: liveScore.pointsA,
                          activeCls:
                            'bg-emerald-900 text-lime-200 border-emerald-900',
                          labelCls: 'text-emerald-900',
                        },
                        {
                          side: 'teamB' as const,
                          label: teamBLabel,
                          pts: liveScore.pointsB,
                          activeCls: 'bg-sky-900 text-sky-100 border-sky-900',
                          labelCls: 'text-sky-900',
                        },
                      ] as const
                    ).map(({ side, label, pts, activeCls, labelCls }) => (
                      <div key={side} className="space-y-1">
                        <span
                          className={`block truncate text-[11px] font-bold ${labelCls}`}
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
                      {swappingClub
                        ? `Waiting players (${swappingClub.name})`
                        : 'Waiting players'}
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

                {!clubs && courtMode === 'doubles' && otherTeamPlayers.length > 0 && (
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

                {idleBenchPlayers.length === 0 &&
                  (clubs || courtMode === 'singles') && (
                    <p className="mt-2 text-xs text-stone-500">
                      {swappingClub
                        ? `No waiting players from ${swappingClub.name} available to swap right now.`
                        : 'No waiting players available to swap right now.'}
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
                    <Trophy className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{teamALabel}</span>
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
                    <Trophy className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{teamBLabel}</span>
                  </button>
                </div>

                {/* Optional Numeric Games Score */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <div className="min-w-0">
                    <label className="mb-1 block truncate text-[11px] font-semibold text-emerald-900">
                      {teamALabel}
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
                  <div className="min-w-0">
                    <label className="mb-1 block truncate text-[11px] font-semibold text-sky-900">
                      {teamBLabel}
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
              <div className="space-y-2 pt-0.5">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onPauseMatch(court.id)}
                    title="Pause unfinished match and save its temporary score to resume later"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 transition hover:bg-amber-100"
                  >
                    <PauseCircle className="h-4 w-4 shrink-0" />
                    Hold
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRerollFromGroup(matchGroupKey);
                      onReroll(court.id);
                    }}
                    title="Reroll lineup"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    Reroll
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancel(court.id)}
                    title="Cancel match without counting"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <X className="h-4 w-4 shrink-0" />
                    Cancel
                  </button>
                </div>

                {showSamePlayersNote && (
                  <p className="text-center text-xs text-stone-500" role="status">
                    Same players kept: nobody waiting has played as few games.
                    Teams reshuffled.
                  </p>
                )}

                <button
                  type="button"
                  onClick={openFinishTray}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 transition hover:bg-emerald-800 active:scale-[0.99]"
                >
                  <Check className="h-4 w-4" />
                  Finish Match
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
