import { useState } from 'react';
import {
  Check,
  Copy,
  Pencil,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import type { CompletedMatch, MatchScore, MatchWinner, Player, Session } from '../types';
import { formatSessionSummary } from '../engine/export';
import { getSessionClubs } from '../engine/stats';

interface HistoryPanelProps {
  session: Session;
  playerById: Map<string, Player>;
  onUndoLast: () => void;
  onUpdateMatchResult: (
    matchId: string,
    result: { score?: MatchScore; winner?: MatchWinner },
  ) => void;
}

export function HistoryPanel({
  session,
  playerById,
  onUndoLast,
  onUpdateMatchResult,
}: HistoryPanelProps) {
  const [copied, setCopied] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scoreA, setScoreA] = useState('');
  const [scoreB, setScoreB] = useState('');

  const nameOf = (id: string) => playerById.get(id)?.name ?? 'Unknown';
  const clubs = getSessionClubs(session);
  const reversedHistory = [...session.matchHistory].reverse();

  const handleCopySummary = async () => {
    const text = formatSessionSummary(session);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const startEditing = (match: CompletedMatch) => {
    setEditingId(match.id);
    setScoreA(match.score ? String(match.score.teamA) : '');
    setScoreB(match.score ? String(match.score.teamB) : '');
  };

  const saveEditing = (matchId: string) => {
    if (scoreA.trim() !== '' && scoreB.trim() !== '') {
      onUpdateMatchResult(matchId, {
        score: {
          teamA: Math.max(0, Number.parseInt(scoreA, 10) || 0),
          teamB: Math.max(0, Number.parseInt(scoreB, 10) || 0),
        },
      });
    } else {
      onUpdateMatchResult(matchId, { score: undefined, winner: undefined });
    }
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-stone-900">
          Completed Matches ({session.matchHistory.length})
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
          >
            {copied ? (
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

          {session.matchHistory.length > 0 && (
            <button
              type="button"
              onClick={onUndoLast}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Undo Last
            </button>
          )}
        </div>
      </div>

      {reversedHistory.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-200 bg-white px-6 py-10 text-center text-sm text-stone-500">
          Finished matches will appear here.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {reversedHistory.map((match) => {
            const teamA = match.teamA.map(nameOf).join(' & ');
            const teamB = match.teamB.map(nameOf).join(' & ');
            const isEditing = editingId === match.id;
            const durationMins = Math.max(
              1,
              Math.round((match.completedAt - match.startedAt) / 60000),
            );

            return (
              <li
                key={match.id}
                className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <div className="flex items-center gap-1.5">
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

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => startEditing(match)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                    >
                      <Pencil className="h-3 w-3" />
                      {match.score || match.winner ? 'Edit' : 'Add score'}
                    </button>
                  )}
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
                    <span className="text-xs font-bold text-stone-400">vs</span>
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

                {isEditing && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={scoreA}
                      onChange={(e) => setScoreA(e.target.value)}
                      placeholder="Team A"
                      className="w-20 rounded-lg border border-stone-300 px-2.5 py-1.5 text-center text-sm font-bold"
                    />
                    <span className="text-stone-400">–</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={scoreB}
                      onChange={(e) => setScoreB(e.target.value)}
                      placeholder="Team B"
                      className="w-20 rounded-lg border border-stone-300 px-2.5 py-1.5 text-center text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => saveEditing(match.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-bold text-lime-200 hover:bg-emerald-800"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="inline-flex items-center rounded-lg border border-stone-200 p-1.5 text-stone-500 hover:bg-stone-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
