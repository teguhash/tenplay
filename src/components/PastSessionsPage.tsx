import { ArrowLeft, FileJson, History, PlusCircle } from 'lucide-react';
import type { Session } from '../types';
import { PastSessionsList } from './PastSessionsList';

interface PastSessionsPageProps {
  sessions: Session[];
  onBackHome: () => void;
  onStartNewSession: () => void;
  onViewSession: (session: Session) => void;
  onExportSession: (session: Session) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenTransfer: () => void;
}

export function PastSessionsPage({
  sessions,
  onBackHome,
  onStartNewSession,
  onViewSession,
  onExportSession,
  onDeleteSession,
  onOpenTransfer,
}: PastSessionsPageProps) {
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
            <h1 className="flex items-center gap-1.5 text-base font-bold">
              <History className="h-4 w-4 text-lime-300" />
              Past Sessions ({sessions.length})
            </h1>
          </div>

          <button
            type="button"
            onClick={onOpenTransfer}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-800"
          >
            <FileJson className="h-3.5 w-3.5 text-lime-300" />
            <span className="hidden sm:inline">Import / Backup</span>
            <span className="sm:hidden">Backup</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 pt-6">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <PastSessionsList
            sessions={sessions}
            onViewSession={onViewSession}
            onExportSession={onExportSession}
            onDeleteSession={onDeleteSession}
            emptyMessage="No past sessions yet. Finish a session to save its rankings and match history here."
          />

          {sessions.length === 0 && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={onStartNewSession}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
              >
                <PlusCircle className="h-4 w-4" />
                Start New Session
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
