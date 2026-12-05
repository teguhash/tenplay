import { useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Clock,
  FileJson,
  History,
  Play,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import type { Session } from '../types';
import {
  formatSessionStart,
  getSessionClubs,
  getSessionLabel,
} from '../engine/stats';
import { TenplayLogo } from './TenplayLogo';
import { AddToHomeScreen } from './AddToHomeScreen';

interface HomePageProps {
  /** Sessions still being played, newest first. */
  runningSessions: Session[];
  archiveCount: number;
  onOpenSession: (sessionId: string) => void;
  onDiscardSession: (sessionId: string) => void;
  onStartNewSession: () => void;
  onOpenPastSessions: () => void;
  onOpenHowTo: () => void;
  onOpenTransfer: () => void;
}

function plural(count: number, word: string, pluralWord = `${word}s`): string {
  return `${count} ${count === 1 ? word : pluralWord}`;
}

function RunningSessionCard({
  session,
  onOpen,
  onDiscard,
}: {
  session: Session;
  onOpen: () => void;
  onDiscard: () => void;
}) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const clubs = getSessionClubs(session);
  const baseMode =
    session.mode === 'singles'
      ? 'Singles'
      : `Doubles · ${session.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'}`;
  const liveCourts = session.courts.filter((c) => c.currentMatch).length;
  const matches = session.matchHistory.length;

  if (confirmingDiscard) {
    return (
      <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-4">
        <div className="text-sm font-extrabold text-red-900">
          Discard &ldquo;{getSessionLabel(session)}&rdquo;?
        </div>
        <p className="mt-1 text-xs text-red-800">
          {matches > 0
            ? `Its ${plural(matches, 'match', 'matches')} will be deleted and not saved to Past Sessions. To keep them, open the session and tap End & Rankings instead.`
            : 'No matches have been played yet. This cannot be undone.'}
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onDiscard}
            className="flex-1 rounded-xl bg-red-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-red-800"
          >
            Discard Session
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDiscard(false)}
            className="flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-50"
          >
            Keep
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="group relative flex items-stretch rounded-2xl border-2 border-emerald-700 bg-emerald-50/80 shadow-xs transition hover:bg-emerald-50">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3.5 p-4 text-left active:scale-[0.99]"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-900 text-lime-300 shadow-xs">
          <Play className="h-5 w-5 fill-current" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-emerald-200/80 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-950">
              {clubs ? 'Sparring' : 'Regular'}
            </span>
            {liveCourts > 0 && (
              <span className="rounded-full bg-lime-300 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-950">
                {liveCourts} live
              </span>
            )}
          </div>
          <div className="mt-1 truncate text-base font-extrabold text-emerald-950">
            {getSessionLabel(session)}
          </div>
          <div className="mt-0.5 truncate text-xs text-stone-600">
            {clubs ? `${clubs[0].name} vs ${clubs[1].name} · ` : ''}
            {baseMode}
          </div>
          <div className="mt-0.5 text-xs text-stone-600">
            {plural(session.players.length, 'player')} ·{' '}
            {plural(session.courts.length, 'court')} ·{' '}
            {plural(matches, 'match', 'matches')} played
          </div>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-stone-500">
            <Clock className="h-3 w-3" />
            Started {formatSessionStart(session.createdAt)}
          </div>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-emerald-800 transition group-hover:translate-x-0.5" />
      </button>
      <button
        type="button"
        onClick={() => setConfirmingDiscard(true)}
        title="Discard session"
        aria-label={`Discard ${getSessionLabel(session)}`}
        className="flex w-11 shrink-0 items-center justify-center rounded-r-2xl border-l border-emerald-200 text-stone-400 transition hover:bg-red-50 hover:text-red-700"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export function HomePage({
  runningSessions,
  archiveCount,
  onOpenSession,
  onDiscardSession,
  onStartNewSession,
  onOpenPastSessions,
  onOpenHowTo,
  onOpenTransfer,
}: HomePageProps) {
  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      {/* Branded Hero Header */}
      <header className="bg-emerald-950 pt-[env(safe-area-inset-top)] text-white shadow-sm">
        <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-10 text-center">
          <TenplayLogo className="h-16 w-16 rounded-2xl shadow-md ring-1 ring-emerald-700/70" />
          <h1 className="mt-4 text-3xl font-black tracking-tight">Tenplay</h1>
          <p className="mt-1.5 max-w-sm text-sm text-emerald-200">
            Fair game rotation, multi-court tracking, and live scoring for
            casual tennis sessions.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-6">
        {/* Running Sessions */}
        {runningSessions.length > 0 && (
          <section aria-labelledby="running-sessions-heading" className="space-y-2.5">
            <h2
              id="running-sessions-heading"
              className="flex items-center gap-2 px-1 text-xs font-extrabold uppercase tracking-wider text-emerald-900"
            >
              Running Sessions
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-900">
                {runningSessions.length}
              </span>
            </h2>
            {runningSessions.map((s) => (
              <RunningSessionCard
                key={s.id}
                session={s}
                onOpen={() => onOpenSession(s.id)}
                onDiscard={() => onDiscardSession(s.id)}
              />
            ))}
          </section>
        )}

        {/* Primary Action: Start New Session */}
        <button
          type="button"
          onClick={onStartNewSession}
          className="group flex w-full items-center justify-between gap-4 rounded-2xl bg-emerald-900 p-5 text-left text-white shadow-md transition hover:bg-emerald-800 active:scale-[0.99]"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-lime-300 text-emerald-950">
              <PlusCircle className="h-6 w-6" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-lime-200">
                Start New Session
              </div>
              <div className="mt-0.5 text-xs text-emerald-100/90">
                Set up singles or doubles, courts, and players
              </div>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-lime-200 transition group-hover:translate-x-0.5" />
        </button>

        {/* Secondary Action: View Past Sessions */}
        <button
          type="button"
          onClick={onOpenPastSessions}
          className="group flex w-full items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 text-left shadow-xs transition hover:border-emerald-300 hover:bg-stone-50/70 active:scale-[0.99]"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-emerald-900">
              <History className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold text-stone-900">
                  Past Sessions
                </span>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-bold text-stone-600">
                  {archiveCount}
                </span>
              </div>
              <div className="mt-0.5 text-xs text-stone-500">
                {archiveCount > 0
                  ? 'Review final rankings, match logs, and export results'
                  : 'Completed sessions will automatically be saved here'}
              </div>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-800" />
        </button>

        {/* Install prompt (hidden once installed or dismissed) */}
        <AddToHomeScreen />

        {/* Tertiary Utilities: How to Use, Import / Backup */}
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={onOpenHowTo}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
          >
            <BookOpen className="h-4 w-4 text-emerald-800" />
            How to Use
          </button>
          <button
            type="button"
            onClick={onOpenTransfer}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
          >
            <FileJson className="h-4 w-4 text-emerald-800" />
            Import / Backup
          </button>
        </div>
      </main>
    </div>
  );
}
