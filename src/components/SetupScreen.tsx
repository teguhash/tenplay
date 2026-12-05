import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  FileJson,
  Layers,
  Minus,
  Play,
  Plus,
  Shuffle,
  Swords,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import type {
  CourtFlowMode,
  MatchMode,
  PartnerMode,
  SessionType,
  SetupConfig,
} from '../types';
import { PlayerSuggestInput } from './PlayerSuggestInput';

interface SetupScreenProps {
  knownPlayerNames: string[];
  onStart: (config: SetupConfig) => void;
  onBackHome: () => void;
  onOpenTransfer: (tab?: 'transfer' | 'past') => void;
}

export function SetupScreen({
  knownPlayerNames,
  onStart,
  onBackHome,
  onOpenTransfer,
}: SetupScreenProps) {
  const [sessionName, setSessionName] = useState('');
  const [sessionType, setSessionType] = useState<SessionType>('regular');
  const [mode, setMode] = useState<MatchMode>('doubles');
  const [partnerMode, setPartnerMode] = useState<PartnerMode>('random');
  const [courtFlow, setCourtFlow] = useState<CourtFlowMode>('independent');
  const [courtNames, setCourtNames] = useState<string[]>(['Court 1']);
  const [playerNames, setPlayerNames] = useState<string[]>([]);
  const [playerInput, setPlayerInput] = useState('');
  const [selectedSwapIdx, setSelectedSwapIdx] = useState<number | null>(null);

  // Sparring club state
  const [clubAName, setClubAName] = useState('Club A');
  const [clubBName, setClubBName] = useState('Club B');
  const [clubAPlayers, setClubAPlayers] = useState<string[]>([]);
  const [clubBPlayers, setClubBPlayers] = useState<string[]>([]);
  const [clubAInput, setClubAInput] = useState('');
  const [clubBInput, setClubBInput] = useState('');
  const [selectedClubSwap, setSelectedClubSwap] = useState<{
    club: 'A' | 'B';
    idx: number;
  } | null>(null);

  const isSparring = sessionType === 'sparring';
  const minPlayers = mode === 'doubles' ? 4 : 2;
  const minPerClub = mode === 'doubles' ? 2 : 1;
  const isFixedDoubles = mode === 'doubles' && partnerMode === 'fixed';

  const fixedPairsCount = Math.floor(playerNames.length / 2);
  const hasUnpairedOdd = isFixedDoubles && playerNames.length % 2 === 1;

  const clubAFixedPairs = Math.floor(clubAPlayers.length / 2);
  const clubBFixedPairs = Math.floor(clubBPlayers.length / 2);
  const clubAReady = isFixedDoubles
    ? clubAFixedPairs >= 1
    : clubAPlayers.length >= minPerClub;
  const clubBReady = isFixedDoubles
    ? clubBFixedPairs >= 1
    : clubBPlayers.length >= minPerClub;

  const canStart = useMemo(() => {
    if (courtNames.length < 1) return false;
    if (isSparring) {
      return clubAReady && clubBReady;
    }
    if (mode === 'singles') return playerNames.length >= 2;
    if (isFixedDoubles) return fixedPairsCount >= 2;
    return playerNames.length >= 4;
  }, [
    courtNames.length,
    isSparring,
    clubAReady,
    clubBReady,
    mode,
    playerNames.length,
    isFixedDoubles,
    fixedPairsCount,
  ]);

  const handleAddPlayers = (e: FormEvent) => {
    e.preventDefault();
    const raw = playerInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (raw.length === 0) return;

    setPlayerNames((prev) => [...prev, ...raw]);
    setPlayerInput('');
  };

  const handleAddClubPlayers = (club: 'A' | 'B', e: FormEvent) => {
    e.preventDefault();
    const inputVal = club === 'A' ? clubAInput : clubBInput;
    const raw = inputVal
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (raw.length === 0) return;

    if (club === 'A') {
      setClubAPlayers((prev) => [...prev, ...raw]);
      setClubAInput('');
    } else {
      setClubBPlayers((prev) => [...prev, ...raw]);
      setClubBInput('');
    }
  };

  const handleRemovePlayer = (index: number) => {
    setPlayerNames((prev) => prev.filter((_, i) => i !== index));
    if (selectedSwapIdx === index) {
      setSelectedSwapIdx(null);
    } else if (selectedSwapIdx !== null && selectedSwapIdx > index) {
      setSelectedSwapIdx(selectedSwapIdx - 1);
    }
  };

  const handleRemoveClubPlayer = (club: 'A' | 'B', index: number) => {
    if (club === 'A') {
      setClubAPlayers((prev) => prev.filter((_, i) => i !== index));
    } else {
      setClubBPlayers((prev) => prev.filter((_, i) => i !== index));
    }
    if (selectedClubSwap?.club === club) {
      if (selectedClubSwap.idx === index) {
        setSelectedClubSwap(null);
      } else if (selectedClubSwap.idx > index) {
        setSelectedClubSwap({ club, idx: selectedClubSwap.idx - 1 });
      }
    }
  };

  const handleSwapPlayerOrder = (index: number) => {
    if (selectedSwapIdx === null) {
      setSelectedSwapIdx(index);
      return;
    }
    if (selectedSwapIdx === index) {
      setSelectedSwapIdx(null);
      return;
    }
    setPlayerNames((prev) => {
      const next = [...prev];
      [next[selectedSwapIdx], next[index]] = [next[index], next[selectedSwapIdx]];
      return next;
    });
    setSelectedSwapIdx(null);
  };

  const handleSwapClubPlayerOrder = (club: 'A' | 'B', index: number) => {
    if (!selectedClubSwap || selectedClubSwap.club !== club) {
      setSelectedClubSwap({ club, idx: index });
      return;
    }
    if (selectedClubSwap.idx === index) {
      setSelectedClubSwap(null);
      return;
    }
    const swapIdx = selectedClubSwap.idx;
    const setter = club === 'A' ? setClubAPlayers : setClubBPlayers;
    setter((prev) => {
      const next = [...prev];
      [next[swapIdx], next[index]] = [next[index], next[swapIdx]];
      return next;
    });
    setSelectedClubSwap(null);
  };

  const handleCourtCountChange = (delta: number) => {
    setCourtNames((prev) => {
      const nextCount = Math.max(1, prev.length + delta);
      if (nextCount > prev.length) {
        const additions: string[] = [];
        for (let i = prev.length + 1; i <= nextCount; i++) {
          additions.push(`Court ${i}`);
        }
        return [...prev, ...additions];
      }
      return prev.slice(0, nextCount);
    });
  };

  const handleCourtNameChange = (index: number, value: string) => {
    setCourtNames((prev) => prev.map((name, i) => (i === index ? value : name)));
  };

  const handleStart = () => {
    if (!canStart) return;
    if (isSparring) {
      const clubs = [
        { id: 'club_a', name: clubAName.trim() || 'Club A' },
        { id: 'club_b', name: clubBName.trim() || 'Club B' },
      ];
      const combinedNames = [...clubAPlayers, ...clubBPlayers];
      const playerClubIds = [
        ...clubAPlayers.map(() => 'club_a'),
        ...clubBPlayers.map(() => 'club_b'),
      ];
      const pairIndices: Array<[number, number]> = [];
      if (isFixedDoubles) {
        for (let i = 0; i + 1 < clubAPlayers.length; i += 2) {
          pairIndices.push([i, i + 1]);
        }
        const offset = clubAPlayers.length;
        for (let i = 0; i + 1 < clubBPlayers.length; i += 2) {
          pairIndices.push([offset + i, offset + i + 1]);
        }
      }
      onStart({
        name: sessionName.trim() || undefined,
        sessionType: 'sparring',
        clubs,
        mode,
        partnerMode,
        courtFlow,
        courtNames,
        playerNames: combinedNames,
        playerClubIds,
        pairIndices: isFixedDoubles ? pairIndices : undefined,
      });
      return;
    }

    const pairIndices: Array<[number, number]> = [];
    if (isFixedDoubles) {
      for (let i = 0; i + 1 < playerNames.length; i += 2) {
        pairIndices.push([i, i + 1]);
      }
    }
    onStart({
      name: sessionName.trim() || undefined,
      sessionType: 'regular',
      mode,
      partnerMode,
      courtFlow,
      courtNames,
      playerNames,
      pairIndices: isFixedDoubles ? pairIndices : undefined,
    });
  };

  const maxSimultaneousCourts = isSparring
    ? Math.min(
        Math.floor(clubAPlayers.length / minPerClub),
        Math.floor(clubBPlayers.length / minPerClub),
      )
    : Math.floor(playerNames.length / (mode === 'doubles' ? 4 : 2));
  const totalSparringPlayers = clubAPlayers.length + clubBPlayers.length;
  const allSparringNames = [...clubAPlayers, ...clubBPlayers];

  // Every player is on court at once, so in Independent Courts a finished court can
  // only re-pick the same players it just had. Synchronized Rounds mixes them.
  const playersPerCourt = mode === 'doubles' ? 4 : 2;
  const setupPlayerCount = isSparring ? totalSparringPlayers : playerNames.length;
  const everyoneOnCourt = isSparring
    ? clubAPlayers.length === courtNames.length * minPerClub &&
      clubBPlayers.length === courtNames.length * minPerClub
    : playerNames.length === courtNames.length * playersPerCourt;
  const suggestSynchronized =
    courtFlow === 'independent' && courtNames.length >= 2 && everyoneOnCourt;

  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      <header className="sticky top-0 z-20 bg-emerald-950 pt-[env(safe-area-inset-top)] text-white shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </button>
            <h1 className="text-base font-bold tracking-tight">
              New Session Setup
            </h1>
          </div>

          <button
            type="button"
            onClick={() => onOpenTransfer('transfer')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
          >
            <FileJson className="h-3.5 w-3.5 text-lime-300" />
            <span className="hidden sm:inline">Import / Backup</span>
            <span className="sm:hidden">Import</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 pt-6">
        {/* Session Name (Optional) */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="session-name-input"
              className="text-sm font-semibold uppercase tracking-wider text-stone-500"
            >
              Session Name
            </label>
            <span className="text-xs font-medium text-stone-400">Optional</span>
          </div>
          <input
            id="session-name-input"
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="e.g. Sunday Morning Club, Tuesday Doubles"
            maxLength={80}
            className="mt-2.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none"
          />
        </section>

        {/* Match Format */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500">
            1. Session &amp; Match Format
          </h2>

          {/* Session Type Toggle */}
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Session Type
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setSessionType('regular');
                  setSelectedClubSwap(null);
                }}
                className={`flex items-start gap-2.5 rounded-xl border-2 p-3.5 text-left transition ${
                  !isSparring
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
              >
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                <div>
                  <div className="text-sm font-bold">Regular</div>
                  <div className="text-xs text-stone-500">
                    Open rotation across all players
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSessionType('sparring');
                  setSelectedSwapIdx(null);
                }}
                className={`flex items-start gap-2.5 rounded-xl border-2 p-3.5 text-left transition ${
                  isSparring
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
              >
                <Swords className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                <div>
                  <div className="text-sm font-bold">Sparring</div>
                  <div className="text-xs text-stone-500">
                    Club A vs Club B matchmaking
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="mt-4 border-t border-stone-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Match Format
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('singles')}
                className={`flex flex-col items-start rounded-xl border-2 p-4 text-left transition ${
                  mode === 'singles'
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
              >
                <span className="text-base font-bold">Singles</span>
                <span className="mt-0.5 text-xs text-stone-500">
                  {isSparring
                    ? '1 vs 1 · Min 1 per club'
                    : '1 vs 1 · Min 2 players'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMode('doubles')}
                className={`flex flex-col items-start rounded-xl border-2 p-4 text-left transition ${
                  mode === 'doubles'
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
              >
                <span className="text-base font-bold">Doubles</span>
                <span className="mt-0.5 text-xs text-stone-500">
                  {isSparring
                    ? '2 vs 2 · Min 2 per club'
                    : '2 vs 2 · Min 4 players'}
                </span>
              </button>
            </div>
          </div>

          {mode === 'doubles' && (
            <div className="mt-4 border-t border-stone-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Partner Rotation
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPartnerMode('random');
                    setSelectedSwapIdx(null);
                    setSelectedClubSwap(null);
                  }}
                  className={`flex items-start gap-2.5 rounded-xl border-2 p-3.5 text-left transition ${
                    partnerMode === 'random'
                      ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                  }`}
                >
                  <Shuffle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                  <div>
                    <div className="text-sm font-bold">Randomized</div>
                    <div className="text-xs text-stone-500">
                      {isSparring
                        ? 'Mixes partners within each club'
                        : 'Mixes partners & avoids repeats'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPartnerMode('fixed')}
                  className={`flex items-start gap-2.5 rounded-xl border-2 p-3.5 text-left transition ${
                    partnerMode === 'fixed'
                      ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                  }`}
                >
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                  <div>
                    <div className="text-sm font-bold">Fixed Partners</div>
                    <div className="text-xs text-stone-500">
                      {isSparring
                        ? 'Same-club pairs stay together'
                        : 'Pairs stay together all session'}
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Court Flow */}
          <div className="mt-4 border-t border-stone-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Court Flow (Switchable Anytime)
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCourtFlow('independent')}
                className={`flex items-start gap-2.5 rounded-xl border-2 p-3.5 text-left transition ${
                  courtFlow === 'independent'
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
              >
                <Zap className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                <div>
                  <div className="text-sm font-bold">Independent Courts</div>
                  <div className="text-xs text-stone-500">
                    Start next match as soon as a court finishes
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCourtFlow('synchronized')}
                className={`flex items-start gap-2.5 rounded-xl border-2 p-3.5 text-left transition ${
                  courtFlow === 'synchronized'
                    ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
              >
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                <div>
                  <div className="text-sm font-bold">Synchronized Rounds</div>
                  <div className="text-xs text-stone-500">
                    All courts finish before generating the next round
                  </div>
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* Courts */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500">
                2. Courts
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                You can also add or remove courts during play.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCourtCountChange(-1)}
                disabled={courtNames.length <= 1}
                aria-label="Decrease courts"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center text-base font-bold text-stone-900">
                {courtNames.length}
              </span>
              <button
                type="button"
                onClick={() => handleCourtCountChange(1)}
                aria-label="Increase courts"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-700 transition hover:bg-stone-100"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {courtNames.map((name, idx) => (
              <input
                key={idx}
                type="text"
                value={name}
                onChange={(e) => handleCourtNameChange(idx, e.target.value)}
                placeholder={`Court ${idx + 1}`}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            ))}
          </div>
        </section>

        {/* Players / Clubs */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-stone-500">
                {isSparring
                  ? `3. Clubs & Players (${totalSparringPlayers})`
                  : `3. Players (${playerNames.length})`}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {isSparring
                  ? 'Enter each club name and roster. Players only play against the opposing club.'
                  : 'Add one name or paste a comma-separated list. Latecomers can join anytime.'}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                canStart
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              {isSparring
                ? canStart
                  ? `Ready (${clubAPlayers.length} vs ${clubBPlayers.length})`
                  : `Need ≥ ${minPerClub} per club`
                : canStart
                  ? isFixedDoubles
                    ? `${fixedPairsCount} pairs ready`
                    : `Ready (${playerNames.length} players)`
                  : `Need at least ${minPlayers} players`}
            </span>
          </div>

          {isSparring ? (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {(
                [
                  {
                    key: 'A' as const,
                    clubName: clubAName,
                    setClubName: setClubAName,
                    defaultName: 'Club A',
                    players: clubAPlayers,
                    setPlayers: setClubAPlayers,
                    input: clubAInput,
                    setInput: setClubAInput,
                    ready: clubAReady,
                    pairsCount: clubAFixedPairs,
                    cardCls: 'border-emerald-200 bg-emerald-50/40',
                    dotCls: 'bg-emerald-600',
                    badgeReadyCls: 'bg-emerald-100 text-emerald-900',
                    btnCls: 'bg-emerald-900 hover:bg-emerald-800 text-white',
                    ringCls: 'focus:border-emerald-700',
                    chipCls: 'border-emerald-200 bg-white text-emerald-950',
                  },
                  {
                    key: 'B' as const,
                    clubName: clubBName,
                    setClubName: setClubBName,
                    defaultName: 'Club B',
                    players: clubBPlayers,
                    setPlayers: setClubBPlayers,
                    input: clubBInput,
                    setInput: setClubBInput,
                    ready: clubBReady,
                    pairsCount: clubBFixedPairs,
                    cardCls: 'border-sky-200 bg-sky-50/40',
                    dotCls: 'bg-sky-600',
                    badgeReadyCls: 'bg-sky-100 text-sky-900',
                    btnCls: 'bg-sky-900 hover:bg-sky-800 text-white',
                    ringCls: 'focus:border-sky-700',
                    chipCls: 'border-sky-200 bg-white text-sky-950',
                  },
                ] as const
              ).map((club) => {
                const hasOdd = isFixedDoubles && club.players.length % 2 === 1;
                return (
                  <div
                    key={club.key}
                    className={`rounded-2xl border p-4 ${club.cardCls}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${club.dotCls}`}
                        />
                        <input
                          type="text"
                          value={club.clubName}
                          onChange={(e) => club.setClubName(e.target.value)}
                          placeholder={club.defaultName}
                          aria-label={`${club.defaultName} name`}
                          maxLength={40}
                          className={`w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm font-bold text-stone-900 focus:outline-none ${club.ringCls}`}
                        />
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          club.ready
                            ? club.badgeReadyCls
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {club.ready
                          ? isFixedDoubles
                            ? `${club.pairsCount}p`
                            : `${club.players.length}`
                          : `Min ${minPerClub}`}
                      </span>
                    </div>

                    <form
                      onSubmit={(e) => handleAddClubPlayers(club.key, e)}
                      className="mt-3 flex gap-1.5"
                    >
                      <PlayerSuggestInput
                        value={club.input}
                        onChange={club.setInput}
                        knownNames={knownPlayerNames}
                        excludeNames={allSparringNames}
                        allowCommaList
                        onSelectDirect={(name) =>
                          club.setPlayers((prev) => [...prev, name])
                        }
                        placeholder={`Add to ${club.clubName.trim() || club.defaultName}`}
                      />
                      <button
                        type="submit"
                        className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.99] ${club.btnCls}`}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </form>

                    {club.players.length === 0 ? (
                      <div className="mt-3 rounded-xl border border-dashed border-stone-200 bg-white/70 px-3 py-4 text-center text-xs text-stone-500">
                        Add at least {minPerClub} player
                        {minPerClub === 1 ? '' : 's'} to{' '}
                        {club.clubName.trim() || club.defaultName}.
                      </div>
                    ) : isFixedDoubles ? (
                      <div className="mt-3 space-y-2">
                        <p className="flex items-center gap-1 text-[11px] text-stone-500">
                          <ArrowLeftRight className="h-3 w-3" />
                          Tap two teammates to swap partners.
                        </p>
                        <div className="space-y-2">
                          {Array.from({
                            length: Math.ceil(club.players.length / 2),
                          }).map((_, pairIdx) => {
                            const idxA = pairIdx * 2;
                            const idxB = pairIdx * 2 + 1;
                            const pA = club.players[idxA];
                            const pB = club.players[idxB];
                            return (
                              <div
                                key={pairIdx}
                                className="rounded-xl border border-stone-200 bg-white p-2.5"
                              >
                                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                                  {pB !== undefined
                                    ? `Pair ${pairIdx + 1}`
                                    : 'Unpaired'}
                                </div>
                                <div className="space-y-1">
                                  {[
                                    { name: pA, idx: idxA },
                                    ...(pB !== undefined
                                      ? [{ name: pB, idx: idxB }]
                                      : []),
                                  ].map(({ name, idx }) => {
                                    const isSelected =
                                      selectedClubSwap?.club === club.key &&
                                      selectedClubSwap.idx === idx;
                                    return (
                                      <div
                                        key={idx}
                                        className="flex items-center justify-between gap-1.5"
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSwapClubPlayerOrder(
                                              club.key,
                                              idx,
                                            )
                                          }
                                          className={`flex-1 rounded-lg border px-2 py-1 text-left text-xs font-semibold transition ${
                                            isSelected
                                              ? 'border-emerald-700 bg-lime-200 text-emerald-950'
                                              : 'border-stone-200 bg-stone-50/70 text-stone-800 hover:border-stone-300'
                                          }`}
                                        >
                                          {name}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleRemoveClubPlayer(
                                              club.key,
                                              idx,
                                            )
                                          }
                                          aria-label={`Remove ${name}`}
                                          className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-600"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {hasOdd && (
                          <p className="text-[11px] text-amber-700">
                            1 player unpaired in this club (will sit out until
                            paired).
                          </p>
                        )}
                      </div>
                    ) : (
                      <ul className="mt-3 flex flex-wrap gap-1.5">
                        {club.players.map((name, idx) => (
                          <li
                            key={`${name}-${idx}`}
                            className={`inline-flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-semibold ${club.chipCls}`}
                          >
                            <span>{name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveClubPlayer(club.key, idx)
                              }
                              aria-label={`Remove ${name}`}
                              className="rounded-full p-0.5 text-stone-400 transition hover:bg-red-100 hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <form onSubmit={handleAddPlayers} className="mt-3 flex gap-2">
                <PlayerSuggestInput
                  value={playerInput}
                  onChange={setPlayerInput}
                  knownNames={knownPlayerNames}
                  excludeNames={playerNames}
                  allowCommaList
                  onSelectDirect={(name) =>
                    setPlayerNames((prev) => [...prev, name])
                  }
                  placeholder={
                    knownPlayerNames.length > 0
                      ? 'Type player name (past players appear as suggestions)'
                      : 'e.g. Alex, Sam, Maya, Leo'
                  }
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.99]"
                >
                  <UserPlus className="h-4 w-4" />
                  Add
                </button>
              </form>

              {playerNames.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-6 text-center text-sm text-stone-500">
                  No players added yet. Add at least {minPlayers} players to
                  start.
                </div>
              ) : isFixedDoubles ? (
                <div className="mt-4 space-y-2.5">
                  <p className="flex items-center gap-1.5 text-xs text-stone-500">
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Tap any two players below to swap partners.
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Array.from({
                      length: Math.ceil(playerNames.length / 2),
                    }).map((_, pairIdx) => {
                      const idxA = pairIdx * 2;
                      const idxB = pairIdx * 2 + 1;
                      const pA = playerNames[idxA];
                      const pB = playerNames[idxB];
                      return (
                        <div
                          key={pairIdx}
                          className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                        >
                          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                            {pB !== undefined
                              ? `Pair ${pairIdx + 1}`
                              : 'Unpaired'}
                          </div>
                          <div className="space-y-1.5">
                            {[
                              { name: pA, idx: idxA },
                              ...(pB !== undefined
                                ? [{ name: pB, idx: idxB }]
                                : []),
                            ].map(({ name, idx }) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSwapPlayerOrder(idx)}
                                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-left text-sm font-medium transition ${
                                    selectedSwapIdx === idx
                                      ? 'border-emerald-700 bg-lime-200 text-emerald-950'
                                      : 'border-stone-200 bg-white text-stone-800 hover:border-stone-300'
                                  }`}
                                >
                                  {name}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePlayer(idx)}
                                  aria-label={`Remove ${name}`}
                                  className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {hasUnpairedOdd && (
                    <p className="text-xs text-amber-700">
                      1 player is currently unpaired and will sit out until
                      paired with another player.
                    </p>
                  )}
                </div>
              ) : (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {playerNames.map((name, idx) => (
                    <li
                      key={`${name}-${idx}`}
                      className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50 py-1.5 pr-2 pl-3.5 text-sm font-medium text-stone-800"
                    >
                      <span>{name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemovePlayer(idx)}
                        aria-label={`Remove ${name}`}
                        className="rounded-full p-0.5 text-stone-400 transition hover:bg-red-100 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {canStart && courtNames.length > maxSimultaneousCourts && (
            <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {isSparring
                ? `Note: With ${clubAPlayers.length} vs ${clubBPlayers.length} players in ${mode}, up to ${maxSimultaneousCourts} court${maxSimultaneousCourts === 1 ? '' : 's'} can play at once; extra courts will stay ready as more players join.`
                : `Note: With ${playerNames.length} players in ${mode}, up to ${maxSimultaneousCourts} court${maxSimultaneousCourts === 1 ? '' : 's'} can play at once; extra courts will stay ready as more players join.`}
            </p>
          )}

          {canStart && suggestSynchronized && (
            <div
              role="status"
              className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
            >
              <p>
                <span className="font-bold">Tip:</span> With {setupPlayerCount}{' '}
                players on {courtNames.length} courts, everyone plays at once. In
                Independent Courts, each court will keep getting the same{' '}
                {playersPerCourt} players. Synchronized Rounds mixes players
                across courts every round.
              </p>
              <button
                type="button"
                onClick={() => setCourtFlow('synchronized')}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-bold text-amber-50 transition hover:bg-amber-800"
              >
                <Layers className="h-3.5 w-3.5" />
                Switch to Synchronized Rounds
              </button>
            </div>
          )}
        </section>

        {/* Start CTA */}
        <button
          type="button"
          onClick={handleStart}
          disabled={!canStart}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-900 px-6 py-4 text-base font-bold text-lime-200 shadow-md transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500 disabled:shadow-none"
        >
          <Play className="h-5 w-5 fill-current" />
          {isSparring ? 'Start Sparring Session' : 'Start Tennis Session'}
        </button>
      </main>
    </div>
  );
}
