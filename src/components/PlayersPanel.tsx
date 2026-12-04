import { useState, type FormEvent } from 'react';
import {
  Link2,
  Pause,
  Play,
  Scale,
  Trash2,
  Trophy,
  Unlink,
  UserPlus,
  Users,
} from 'lucide-react';
import type { PlayerStats, Session } from '../types';
import {
  computePlayerRankings,
  getClubById,
  getClubIndex,
  getFairnessSummary,
  getSessionClubs,
  hasScoredMatches,
} from '../engine/stats';
import { PlayerSuggestInput } from './PlayerSuggestInput';

interface PlayersPanelProps {
  session: Session;
  stats: Record<string, PlayerStats>;
  knownPlayerNames: string[];
  onAddPlayer: (name: string, clubId?: string) => void;
  onAddFixedPair: (nameA: string, nameB: string, clubId?: string) => void;
  onPairPlayers: (idA: string, idB: string) => void;
  onUnpairPlayers: (pairId: string) => void;
  onToggleStatus: (playerId: string) => void;
  onRemovePlayer: (playerId: string) => void;
}

export function PlayersPanel({
  session,
  stats,
  knownPlayerNames,
  onAddPlayer,
  onAddFixedPair,
  onPairPlayers,
  onUnpairPlayers,
  onToggleStatus,
  onRemovePlayer,
}: PlayersPanelProps) {
  const isFixedDoubles =
    session.mode === 'doubles' && session.partnerMode === 'fixed';
  const clubs = getSessionClubs(session);

  const [singleName, setSingleName] = useState('');
  const [pairModeAdd, setPairModeAdd] = useState<'pair' | 'single'>('pair');
  const [pairNameA, setPairNameA] = useState('');
  const [pairNameB, setPairNameB] = useState('');
  const [selectedAddClubId, setSelectedAddClubId] = useState<string>(
    () => clubs?.[0].id ?? 'club_a',
  );
  const [clubFilter, setClubFilter] = useState<string>('all');
  const [selectedUnpairedId, setSelectedUnpairedId] = useState<string | null>(
    null,
  );

  const resolvedAddClubId = clubs
    ? clubs.some((c) => c.id === selectedAddClubId)
      ? selectedAddClubId
      : clubs[0].id
    : undefined;

  const activeClubFilter =
    clubs && clubFilter !== 'all' && clubs.some((c) => c.id === clubFilter)
      ? clubFilter
      : undefined;

  const fairness = getFairnessSummary(session, activeClubFilter);
  const sparringFairness =
    clubs && !activeClubFilter
      ? ([
          getFairnessSummary(session, clubs[0].id),
          getFairnessSummary(session, clubs[1].id),
        ] as const)
      : null;
  const isFairBalanced = sparringFairness
    ? sparringFairness[0].effectiveSpread <= 1 &&
      sparringFairness[1].effectiveSpread <= 1
    : fairness.effectiveSpread <= 1;

  const scored = hasScoredMatches(session);
  const rankings = computePlayerRankings(session, activeClubFilter);
  const rankByPlayerId = new Map(rankings.map((r) => [r.id, r]));

  const courtNameById = new Map(session.courts.map((c) => [c.id, c.name]));
  const playerById = new Map(session.players.map((p) => [p.id, p]));

  const pairedIds = new Set(session.pairs.flatMap((pair) => pair.playerIds));
  const unpairedPlayers = session.players.filter((p) => !pairedIds.has(p.id));
  const selectedUnpairedPlayer = selectedUnpairedId
    ? playerById.get(selectedUnpairedId)
    : undefined;

  const handleAddSingle = (e: FormEvent) => {
    e.preventDefault();
    const names = singleName
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (names.length === 0) return;
    for (const n of names) {
      onAddPlayer(n, resolvedAddClubId);
    }
    setSingleName('');
  };

  const handleAddPair = (e: FormEvent) => {
    e.preventDefault();
    if (!pairNameA.trim() || !pairNameB.trim()) return;
    onAddFixedPair(pairNameA.trim(), pairNameB.trim(), resolvedAddClubId);
    setPairNameA('');
    setPairNameB('');
  };

  const handleTapUnpaired = (id: string) => {
    if (selectedUnpairedId === null) {
      setSelectedUnpairedId(id);
      return;
    }
    if (selectedUnpairedId === id) {
      setSelectedUnpairedId(null);
      return;
    }
    const target = playerById.get(id);
    if (
      clubs &&
      selectedUnpairedPlayer &&
      target &&
      selectedUnpairedPlayer.clubId !== target.clubId
    ) {
      return;
    }
    onPairPlayers(selectedUnpairedId, id);
    setSelectedUnpairedId(null);
  };

  const orderedPlayers = rankings
    .map((r) => playerById.get(r.id))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);

  const visiblePlayers = activeClubFilter
    ? session.players.filter((p) => p.clubId === activeClubFilter)
    : session.players;
  const activeCount = visiblePlayers.filter((p) => p.status === 'active').length;
  const pausedCount = visiblePlayers.length - activeCount;

  return (
    <div className="space-y-4">
      {/* Add Player Card */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
            <UserPlus className="h-4 w-4 text-emerald-800" />
            Add Player Mid-Session
          </h2>
          {isFixedDoubles && (
            <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPairModeAdd('pair')}
                className={`rounded-md px-2.5 py-1 transition ${
                  pairModeAdd === 'pair'
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-stone-500'
                }`}
              >
                Add Pair
              </button>
              <button
                type="button"
                onClick={() => setPairModeAdd('single')}
                className={`rounded-md px-2.5 py-1 transition ${
                  pairModeAdd === 'single'
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-stone-500'
                }`}
              >
                Add Single
              </button>
            </div>
          )}
        </div>

        <p className="mt-1 text-xs text-stone-500">
          New players join at the equal-rate baseline so rotation stays balanced.
        </p>

        {clubs && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-stone-600">
              Joining club:
            </span>
            {clubs.map((club, idx) => {
              const active = resolvedAddClubId === club.id;
              const activeCls =
                idx === 0
                  ? 'border-emerald-700 bg-emerald-900 text-lime-200'
                  : 'border-sky-700 bg-sky-900 text-sky-100';
              const dotCls = idx === 0 ? 'bg-emerald-400' : 'bg-sky-400';
              return (
                <button
                  key={club.id}
                  type="button"
                  onClick={() => setSelectedAddClubId(club.id)}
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

        {isFixedDoubles && pairModeAdd === 'pair' ? (
          <form
            onSubmit={handleAddPair}
            className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]"
          >
            <PlayerSuggestInput
              value={pairNameA}
              onChange={setPairNameA}
              knownNames={knownPlayerNames}
              excludeNames={[
                ...session.players.map((p) => p.name),
                pairNameB,
              ]}
              placeholder="Partner 1 name"
            />
            <PlayerSuggestInput
              value={pairNameB}
              onChange={setPairNameB}
              knownNames={knownPlayerNames}
              excludeNames={[
                ...session.players.map((p) => p.name),
                pairNameA,
              ]}
              placeholder="Partner 2 name"
            />
            <button
              type="submit"
              disabled={!pairNameA.trim() || !pairNameB.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-sm font-bold text-lime-200 transition hover:bg-emerald-800 disabled:bg-stone-200 disabled:text-stone-400"
            >
              <Users className="h-4 w-4" />
              Add Pair
            </button>
          </form>
        ) : (
          <form onSubmit={handleAddSingle} className="mt-3 flex gap-2">
            <PlayerSuggestInput
              value={singleName}
              onChange={setSingleName}
              knownNames={knownPlayerNames}
              excludeNames={session.players.map((p) => p.name)}
              allowCommaList
              onSelectDirect={(name) => onAddPlayer(name, resolvedAddClubId)}
              placeholder="Player name (or comma-separated)"
            />
            <button
              type="submit"
              disabled={!singleName.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-sm font-bold text-lime-200 transition hover:bg-emerald-800 disabled:bg-stone-200 disabled:text-stone-400"
            >
              <UserPlus className="h-4 w-4" />
              Add
            </button>
          </form>
        )}
      </section>

      {/* Fixed Pairs Manager */}
      {isFixedDoubles && (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <h3 className="text-sm font-bold text-stone-900">
            Fixed Pairs ({session.pairs.length})
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {session.pairs.map((pair, idx) => {
              const p1 = playerById.get(pair.playerIds[0]);
              const p2 = playerById.get(pair.playerIds[1]);
              if (!p1 || !p2) return null;
              const onCourt =
                stats[p1.id]?.isOnCourt || stats[p2.id]?.isOnCourt;
              const isPaused = p1.status === 'paused' || p2.status === 'paused';
              const pairClubId = pair.clubId ?? p1.clubId;
              const pairClub = clubs ? getClubById(session, pairClubId) : undefined;
              const pairClubIdx = clubs ? getClubIndex(session, pairClubId) : null;
              return (
                <div
                  key={pair.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                    isPaused
                      ? 'border-stone-200 bg-stone-50 opacity-65'
                      : 'border-stone-200 bg-stone-50/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      <span>Pair {idx + 1}</span>
                      {pairClub && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold normal-case tracking-normal ${
                            pairClubIdx === 0
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-sky-100 text-sky-900'
                          }`}
                        >
                          {pairClub.name}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-sm font-bold text-stone-900">
                      {p1.name} &amp; {p2.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={onCourt}
                    onClick={() => onUnpairPlayers(pair.id)}
                    title={
                      onCourt
                        ? 'Finish current match to unpair'
                        : 'Unpair these players'
                    }
                    className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-500 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {unpairedPlayers.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <Link2 className="h-3.5 w-3.5" />
                {clubs
                  ? 'Unpaired players — tap two teammates from the same club to form a pair:'
                  : 'Unpaired players — tap two to form a fixed pair:'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {unpairedPlayers.map((p) => {
                  const pClub = clubs ? getClubById(session, p.clubId) : undefined;
                  const pClubIdx = clubs ? getClubIndex(session, p.clubId) : null;
                  const incompatibleClub =
                    Boolean(clubs) &&
                    selectedUnpairedPlayer !== undefined &&
                    selectedUnpairedPlayer.id !== p.id &&
                    selectedUnpairedPlayer.clubId !== p.clubId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={incompatibleClub}
                      title={
                        incompatibleClub
                          ? 'Partners must be from the same club'
                          : undefined
                      }
                      onClick={() => handleTapUnpaired(p.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                        selectedUnpairedId === p.id
                          ? 'border-emerald-700 bg-lime-200 text-emerald-950'
                          : 'border-amber-300 bg-white text-stone-800 hover:border-emerald-600'
                      }`}
                    >
                      {pClub && (
                        <span
                          className={`h-2 w-2 rounded-full ${
                            pClubIdx === 0 ? 'bg-emerald-600' : 'bg-sky-600'
                          }`}
                        />
                      )}
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Live Rankings & Game Balance */}
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
              <Trophy className="h-4 w-4 text-amber-500" />
              Live Rankings &amp; Game Balance
            </h2>
            <p className="text-xs text-stone-500">
              {activeCount} active
              {pausedCount > 0 ? ` · ${pausedCount} paused` : ''}
            </p>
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

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                isFairBalanced
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              {session.matchHistory.length === 0
                ? 'No games finished yet'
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
                    ? `Even (${fairness.minGames} each)`
                    : `Games: ${fairness.minGames}–${fairness.maxGames}`}
            </span>
          </div>
        </div>

        <ul className="divide-y divide-stone-100">
          {orderedPlayers.map((player) => {
            const st = stats[player.id];
            const ranking = rankByPlayerId.get(player.id);
            const games = st?.gamesPlayed ?? 0;
            const isOnCourt = st?.isOnCourt ?? false;
            const courtName = st?.currentCourtId
              ? courtNameById.get(st.currentCourtId)
              : null;
            const canDelete = !isOnCourt && games === 0;
            const rank = ranking?.rank ?? 1;

            return (
              <li
                key={player.id}
                className={`flex items-center justify-between gap-3 px-4 py-3 ${
                  player.status === 'paused' ? 'bg-stone-50/70 opacity-65' : ''
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                      session.matchHistory.length === 0
                        ? 'bg-stone-100 text-stone-400'
                        : rank === 1
                          ? 'bg-amber-100 text-amber-800'
                          : rank === 2
                            ? 'bg-stone-200 text-stone-700'
                            : rank === 3
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {session.matchHistory.length === 0 ? '–' : `#${rank}`}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-stone-900">
                        {player.name}
                      </span>
                      {clubs && player.clubId && (() => {
                        const club = getClubById(session, player.clubId);
                        const idx = getClubIndex(session, player.clubId);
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
                      {isOnCourt && courtName && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                          {courtName}
                        </span>
                      )}
                      {player.status === 'paused' && (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-bold text-stone-600">
                          Paused
                        </span>
                      )}
                      {player.schedulingOffset > 0 && (
                        <span
                          title={`Joined mid-session with equal-rate baseline (+${player.schedulingOffset})`}
                          className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800"
                        >
                          Late join
                        </span>
                      )}
                    </div>

                    {scored && st && st.scoredGames > 0 && (
                      <div className="mt-0.5 text-xs text-stone-500">
                        {st.wins}W–{st.losses}L
                        {st.draws > 0 ? `–${st.draws}D` : ''} ·{' '}
                        {Math.round(st.winRate * 100)}%
                        {(st.pointsFor > 0 || st.pointsAgainst > 0) && (
                          <span>
                            {' '}
                            · Diff {st.pointDiff >= 0 ? `+${st.pointDiff}` : st.pointDiff}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-extrabold text-stone-800">
                    {games} {games === 1 ? 'game' : 'games'}
                  </div>

                  <button
                    type="button"
                    disabled={isOnCourt}
                    onClick={() => onToggleStatus(player.id)}
                    title={
                      isOnCourt
                        ? 'Finish or swap out of current match to pause'
                        : player.status === 'active'
                          ? 'Pause player (sit out)'
                          : 'Resume player'
                    }
                    className={`rounded-xl border p-2 transition disabled:cursor-not-allowed disabled:opacity-35 ${
                      player.status === 'active'
                        ? 'border-stone-200 bg-white text-stone-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {player.status === 'active' ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                  </button>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onRemovePlayer(player.id)}
                      title="Remove player"
                      className="rounded-xl border border-stone-200 bg-white p-2 text-stone-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
