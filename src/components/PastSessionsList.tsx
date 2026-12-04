import { useState } from 'react';
import {
  Calendar,
  Download,
  Eye,
  History,
  Swords,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { Session } from '../types';
import {
  computePairRankings,
  computePlayerRankings,
  formatSparringHeadline,
  hasScoredMatches,
  isSparringSession,
} from '../engine/stats';

interface PastSessionsListProps {
  sessions: Session[];
  onViewSession: (session: Session) => void;
  onExportSession: (session: Session) => void;
  onDeleteSession: (sessionId: string) => void;
  emptyMessage?: string;
}

function formatDateLabel(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export function PastSessionsList({
  sessions,
  onViewSession,
  onExportSession,
  onDeleteSession,
  emptyMessage = 'Completed sessions are automatically saved here.',
}: PastSessionsListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (sessions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-6 text-center text-xs text-stone-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {sessions.map((item) => {
        const isFixedDoubles =
          item.mode === 'doubles' && item.partnerMode === 'fixed';
        const sparring = isSparringSession(item);
        const sparringHeadline = sparring ? formatSparringHeadline(item) : null;
        const scored = hasScoredMatches(item);
        const standings = isFixedDoubles
          ? computePairRankings(item)
          : computePlayerRankings(item);
        const winners =
          item.matchHistory.length > 0 && scored
            ? standings.filter((s) => s.rank === 1)
            : [];

        const modeLabel =
          item.mode === 'singles'
            ? 'Singles'
            : `Doubles · ${item.partnerMode === 'fixed' ? 'Fixed' : 'Random'}`;

        const timestamp = item.finishedAt ?? item.createdAt;
        const isConfirming = confirmDeleteId === item.id;

        return (
          <li
            key={item.id}
            className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5 transition hover:border-stone-300"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                {item.name && (
                  <div className="mb-1 truncate text-sm font-extrabold text-stone-900">
                    {item.name}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                  <Calendar className="h-3.5 w-3.5 text-stone-400" />
                  <span className="font-semibold text-stone-700">
                    {formatDateLabel(timestamp)}
                  </span>
                  <span>·</span>
                  {sparring && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950 px-2 py-0.5 text-[11px] font-bold text-lime-200">
                      <Swords className="h-3 w-3" />
                      Sparring
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                    {modeLabel}
                  </span>
                </div>

                {sparringHeadline && (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-extrabold text-emerald-950">
                    <Swords className="h-3.5 w-3.5 text-emerald-700" />
                    {sparringHeadline}
                  </div>
                )}

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                  <span className="font-bold text-stone-800">
                    {item.matchHistory.length} match
                    {item.matchHistory.length === 1 ? '' : 'es'}
                  </span>
                  <span>·</span>
                  <span>{item.players.length} players</span>
                  <span>·</span>
                  <span>
                    {item.courts.length} court
                    {item.courts.length === 1 ? '' : 's'}
                  </span>
                </div>

                {winners.length > 0 && (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                    <Trophy className="h-3 w-3 text-amber-600" />
                    Winner: {winners.map((w) => w.label).join(' & ')} (
                    {winners[0].wins}W–{winners[0].losses}L)
                  </div>
                )}

                <p className="mt-1.5 truncate text-xs text-stone-500">
                  {item.players.map((p) => p.name).join(', ')}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-200/70 pt-2.5">
              <button
                type="button"
                onClick={() => onViewSession(item)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-bold text-lime-200 transition hover:bg-emerald-800"
              >
                <Eye className="h-3.5 w-3.5" />
                View Results
              </button>

              <button
                type="button"
                onClick={() => onExportSession(item)}
                title="Download session as JSON"
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-100"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </button>

              <div className="ml-auto">
                {isConfirming ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSession(item.id);
                        setConfirmDeleteId(null);
                      }}
                      className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs font-semibold text-stone-600"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(item.id)}
                    title="Delete from past history"
                    className="rounded-lg p-1.5 text-stone-400 transition hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function PastSessionsBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <History className="h-3.5 w-3.5" />
      <span>Past ({count})</span>
    </span>
  );
}
