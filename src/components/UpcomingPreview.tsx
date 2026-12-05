import { useMemo } from 'react';
import { CalendarClock, Play, Shuffle } from 'lucide-react';
import type { Player, Session } from '../types';
import {
  previewUpcomingMatches,
  previewUpcomingRounds,
} from '../engine/scheduler';
import { getClubIndex, getSessionClubs } from '../engine/stats';

interface UpcomingPreviewProps {
  session: Session;
  playerById: Map<string, Player>;
  onReshuffle: () => void;
  onStartCourtNow: (courtId: string) => void;
  onStartNextRoundNow: () => void;
}

export function UpcomingPreview({
  session,
  playerById,
  onReshuffle,
  onStartCourtNow,
  onStartNextRoundNow,
}: UpcomingPreviewProps) {
  const nameOf = (id: string) => playerById.get(id)?.name ?? 'Unknown';
  const clubs = useMemo(() => getSessionClubs(session), [session]);

  const upcomingMatches = useMemo(() => {
    if (session.courtFlow !== 'independent') return [];
    return previewUpcomingMatches(session, 4);
  }, [session]);

  const upcomingRounds = useMemo(() => {
    if (session.courtFlow !== 'synchronized') return [];
    return previewUpcomingRounds(session, 3);
  }, [session]);

  const hasPreviews =
    session.courtFlow === 'independent'
      ? upcomingMatches.length > 0
      : upcomingRounds.length > 0;

  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-md shadow-stone-900/10">
      <div className="-mx-4 -mt-4 mb-1 border-b border-stone-200 bg-stone-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
            <CalendarClock className="h-4 w-4 text-emerald-800" />
            {session.courtFlow === 'independent'
              ? 'Upcoming Matches Preview'
              : 'Upcoming Rounds Preview'}
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            {session.autoAssignNext
              ? 'Auto-next is on — finishing a match automatically starts Up Next #1.'
              : 'Projected matchups based on fair game rotation.'}
          </p>
        </div>

        {hasPreviews && (
          <button
            type="button"
            onClick={onReshuffle}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
          >
            <Shuffle className="h-3.5 w-3.5 text-emerald-800" />
            Shuffle Upcoming
          </button>
        )}
      </div>

      {!hasPreviews ? (
        <div className="mt-3 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-5 text-center text-xs text-stone-500">
          Add more active{' '}
          {session.partnerMode === 'fixed' && session.mode === 'doubles'
            ? 'fixed pairs'
            : 'players'}
          {clubs ? ' to both clubs' : ''} to preview upcoming matches.
        </div>
      ) : session.courtFlow === 'independent' ? (
        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {upcomingMatches.map((item) => {
            const courtIsOpen =
              session.courts.find((c) => c.id === item.courtId)
                ?.currentMatch === null;
            const canStartDirectly = item.order === 1 && item.readyNow && courtIsOpen;

            return (
              <div
                key={`${item.order}-${item.courtId}`}
                className={`rounded-xl border p-3 transition ${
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

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 text-sm">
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

                  {canStartDirectly && (
                    <button
                      type="button"
                      onClick={() => onStartCourtNow(item.courtId)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-900 px-2.5 py-1.5 text-xs font-bold text-lime-200 hover:bg-emerald-800"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Start
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {upcomingRounds.map((round, roundIdx) => {
            const allCourtsIdle = session.courts.every(
              (c) => c.currentMatch === null,
            );
            const canStartRound = roundIdx === 0 && allCourtsIdle;

            return (
              <div
                key={round.roundNumber}
                className={`rounded-xl border p-3.5 ${
                  roundIdx === 0
                    ? 'border-emerald-300 bg-emerald-50/50'
                    : 'border-stone-200 bg-stone-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                        roundIdx === 0
                          ? 'bg-emerald-900 text-lime-200'
                          : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      Round {round.roundNumber}
                    </span>
                    {roundIdx === 0 && (
                      <span className="text-xs font-semibold text-emerald-800">
                        {allCourtsIdle ? 'Ready to start' : 'Next up'}
                      </span>
                    )}
                  </div>

                  {canStartRound && (
                    <button
                      type="button"
                      onClick={onStartNextRoundNow}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-bold text-lime-200 hover:bg-emerald-800"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Start Round {round.roundNumber}
                    </button>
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
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
                    <span className="font-semibold text-stone-600">
                      Sitting out:
                    </span>
                    {clubs
                      ? round.restingPlayerIds.map((pid) => {
                          const p = playerById.get(pid);
                          const cIdx = getClubIndex(session, p?.clubId);
                          const dotCls =
                            cIdx === 0
                              ? 'bg-emerald-600'
                              : cIdx === 1
                                ? 'bg-sky-600'
                                : 'bg-stone-400';
                          return (
                            <span
                              key={pid}
                              className="inline-flex items-center gap-1"
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${dotCls}`}
                              />
                              {nameOf(pid)}
                            </span>
                          );
                        })
                      : round.restingPlayerIds.map(nameOf).join(', ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
