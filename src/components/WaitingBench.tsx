import { Armchair, Pause, Play } from 'lucide-react';
import type { Club, Player, PlayerStats, Session } from '../types';
import { getClubIndex, playersRequiredForMode } from '../engine/stats';

export interface WaitingBenchProps {
  session: Session;
  stats: Record<string, PlayerStats>;
  clubs: [Club, Club] | null;
  waitingPlayers: Player[];
  waitingByClub: readonly [Player[], Player[]] | null;
  pausedPlayers: Player[];
  onTogglePlayerStatus: (playerId: string) => void;
}

export function WaitingBench({
  session,
  stats,
  clubs,
  waitingPlayers,
  waitingByClub,
  pausedPlayers,
  onTogglePlayerStatus,
}: WaitingBenchProps) {
  const hasActivePlayersOnCourt = session.players.some(
    (p) => p.status === 'active' && Boolean(stats[p.id]?.isOnCourt),
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white p-4 shadow-md shadow-stone-900/10">
      <div className="-mx-4 -mt-4 mb-1 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
            <Armchair className="h-4 w-4 text-emerald-800" />
            Waiting Bench ({waitingPlayers.length})
          </h2>
          {pausedPlayers.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
              <Pause className="h-2.5 w-2.5" />
              {pausedPlayers.length} paused
            </span>
          )}
        </div>
        <span className="text-xs text-stone-500">
          Priority order by fewest games &amp; longest rest
        </span>
      </div>

      {waitingPlayers.length === 0 ? (
        <p className="mt-2.5 text-xs text-stone-500">
          {hasActivePlayersOnCourt
            ? 'All active players are currently on court!'
            : pausedPlayers.length > 0
              ? 'All players are currently paused.'
              : 'No active players waiting.'}
        </p>
      ) : clubs && waitingByClub ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {clubs.map((club, clubIdx) => {
            const list = waitingByClub[clubIdx];
            const perSide = session.mode === 'doubles' ? 2 : 1;
            const clubHasOnCourt = session.players.some(
              (p) =>
                p.clubId === club.id &&
                p.status === 'active' &&
                Boolean(stats[p.id]?.isOnCourt),
            );
            const boxCls =
              clubIdx === 0
                ? 'border-emerald-200/80 bg-emerald-50/40'
                : 'border-sky-200/80 bg-sky-50/40';
            const dotCls = clubIdx === 0 ? 'bg-emerald-600' : 'bg-sky-600';
            const titleCls =
              clubIdx === 0 ? 'text-emerald-950' : 'text-sky-950';
            const nextChipCls =
              clubIdx === 0
                ? 'border-emerald-200 bg-emerald-100/70 text-emerald-950'
                : 'border-sky-200 bg-sky-100/70 text-sky-950';

            return (
              <div key={club.id} className={`rounded-xl border p-3 ${boxCls}`}>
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
                    {clubHasOnCourt
                      ? 'All active players on court'
                      : 'No active players waiting'}
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {list.map((player, idx) => {
                      const st = stats[player.id];
                      return (
                        <div
                          key={player.id}
                          className={`inline-flex items-center gap-1.5 rounded-lg border py-1 pl-2 pr-1 text-xs font-bold ${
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
                          <button
                            type="button"
                            onClick={() => onTogglePlayerStatus(player.id)}
                            title={`Pause ${player.name} (sit out)`}
                            aria-label={`Pause ${player.name}`}
                            className="flex h-5 w-5 items-center justify-center rounded-md border border-stone-200/80 bg-white/90 text-stone-500 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 active:scale-95"
                          >
                            <Pause className="h-2.5 w-2.5" />
                          </button>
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
                className={`inline-flex items-center gap-1.5 rounded-xl border py-1.5 pl-2.5 pr-1.5 text-xs font-bold ${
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
                <button
                  type="button"
                  onClick={() => onTogglePlayerStatus(player.id)}
                  title={`Pause ${player.name} (sit out)`}
                  aria-label={`Pause ${player.name}`}
                  className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-lg border border-stone-200/80 bg-white/90 text-stone-500 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 active:scale-95"
                >
                  <Pause className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {pausedPlayers.length > 0 && (
        <div className="mt-3.5 border-t border-stone-100 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500">
              <Pause className="h-3.5 w-3.5 text-amber-600" />
              Paused ({pausedPlayers.length})
            </span>
            <span className="text-[11px] text-stone-400">
              Sitting out · tap resume to return to rotation
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {pausedPlayers.map((player) => {
              const st = stats[player.id];
              const clubIdx = clubs ? getClubIndex(session, player.clubId) : null;
              const club = clubs && clubIdx !== null ? clubs[clubIdx] : null;
              return (
                <div
                  key={player.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-stone-300 bg-stone-50/90 py-1.5 pl-2.5 pr-1.5 text-xs font-semibold text-stone-500"
                >
                  {club && (
                    <span
                      title={club.name}
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        clubIdx === 0 ? 'bg-emerald-500' : 'bg-sky-500'
                      }`}
                    />
                  )}
                  <span className="text-stone-600">{player.name}</span>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-400">
                    {st?.gamesPlayed ?? 0}g
                  </span>
                  <button
                    type="button"
                    onClick={() => onTogglePlayerStatus(player.id)}
                    title={`Resume ${player.name}`}
                    aria-label={`Resume ${player.name}`}
                    className="ml-0.5 inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 active:scale-95"
                  >
                    <Play className="h-2.5 w-2.5 fill-current" />
                    Resume
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
