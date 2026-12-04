import {
  BookOpen,
  ChevronRight,
  FileJson,
  History,
  Play,
  PlusCircle,
} from 'lucide-react';
import type { Session } from '../types';
import { getSessionClubs } from '../engine/stats';
import { TenplayLogo } from './TenplayLogo';
import { AddToHomeScreen } from './AddToHomeScreen';

interface HomePageProps {
  activeSession: Session | null;
  archiveCount: number;
  onResumeActiveSession: () => void;
  onStartNewSession: () => void;
  onOpenPastSessions: () => void;
  onOpenHowTo: () => void;
  onOpenTransfer: () => void;
}

export function HomePage({
  activeSession,
  archiveCount,
  onResumeActiveSession,
  onStartNewSession,
  onOpenPastSessions,
  onOpenHowTo,
  onOpenTransfer,
}: HomePageProps) {
  const activeClubs = activeSession ? getSessionClubs(activeSession) : null;
  const activeBaseMode = activeSession
    ? activeSession.mode === 'singles'
      ? 'Singles'
      : `Doubles · ${activeSession.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'}`
    : '';
  const activeModeSummary = activeClubs
    ? `Sparring · ${activeClubs[0].name} vs ${activeClubs[1].name} · ${activeBaseMode}`
    : activeBaseMode;

  return (
    <div className="min-h-screen bg-stone-50 pb-16">
      {/* Branded Hero Header */}
      <header className="bg-emerald-950 text-white shadow-sm">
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
        {/* Optional Resume Ongoing Session Banner */}
        {activeSession && activeSession.status === 'active' && (
          <button
            type="button"
            onClick={onResumeActiveSession}
            className="group flex w-full items-center justify-between gap-4 rounded-2xl border-2 border-emerald-700 bg-emerald-50/80 p-5 text-left shadow-xs transition hover:bg-emerald-50 active:scale-[0.99]"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-900 text-lime-300 shadow-xs">
                <Play className="h-5 w-5 fill-current" />
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-200/80 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-950">
                  In Progress
                </span>
                <div className="mt-1 truncate text-base font-extrabold text-emerald-950">
                  {activeSession.name || 'Resume Current Session'}
                </div>
                <div className="mt-0.5 text-xs text-stone-600">
                  {activeModeSummary} · {activeSession.players.length} players ·{' '}
                  {activeSession.matchHistory.length} match
                  {activeSession.matchHistory.length === 1 ? '' : 'es'}
                </div>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-emerald-800 transition group-hover:translate-x-0.5" />
          </button>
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
