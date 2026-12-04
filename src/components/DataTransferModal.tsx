import { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  FileJson,
  History,
  Link2,
  Upload,
  X,
} from 'lucide-react';
import type { Session } from '../types';
import { getSessionClubs } from '../engine/stats';
import {
  buildSessionShareUrl,
  decodeSessionFromShareHash,
  formatExportFilename,
  IMPORT_HASH_PREFIX,
  parseImportJson,
  serializeBackupExport,
  serializeSessionExport,
  triggerJsonDownload,
  type TenplayExportPayload,
} from '../engine/transfer';
import { PastSessionsList } from './PastSessionsList';

interface DataTransferModalProps {
  isOpen: boolean;
  initialTab?: 'transfer' | 'past';
  /** Session on screen (for single-session export), if any. */
  currentSession: Session | null;
  /** Every running session, included in full backups. */
  runningSessions: Session[];
  archive: Session[];
  pendingImport?: TenplayExportPayload | null;
  onClose: () => void;
  onImportSessionAsRunning: (session: Session) => void;
  onImportSessionToArchive: (session: Session) => void;
  onImportBackup: (
    backupRunning: Session[],
    backupArchive: Session[],
    loadRunning: boolean,
  ) => void;
  onViewArchivedSession: (session: Session) => void;
  onDeleteArchivedSession: (sessionId: string) => void;
}

export function DataTransferModal({
  isOpen,
  initialTab = 'transfer',
  currentSession,
  runningSessions,
  archive,
  pendingImport = null,
  onClose,
  onImportSessionAsRunning,
  onImportSessionToArchive,
  onImportBackup,
  onViewArchivedSession,
  onDeleteArchivedSession,
}: DataTransferModalProps) {
  const [tab, setTab] = useState<'transfer' | 'past'>(initialTab);
  const [pasteInput, setPasteInput] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [stagedPayload, setStagedPayload] =
    useState<TenplayExportPayload | null>(pendingImport);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const activePayload = stagedPayload ?? pendingImport;

  const handleDownloadCurrent = () => {
    if (!currentSession) return;
    const json = serializeSessionExport(currentSession);
    triggerJsonDownload(
      formatExportFilename(
        'tenplay-session',
        currentSession.finishedAt ?? currentSession.createdAt,
        currentSession.name,
      ),
      json,
    );
    setStatusMsg('Downloaded current session JSON.');
    setErrorMsg(null);
  };

  const handleDownloadBackup = () => {
    const json = serializeBackupExport(runningSessions, archive);
    triggerJsonDownload(formatExportFilename('tenplay-backup'), json);
    setStatusMsg('Downloaded full backup JSON.');
    setErrorMsg(null);
  };

  const handleCopyTransferLink = async () => {
    if (!currentSession) return;
    const url = buildSessionShareUrl(currentSession, window.location.href);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setStatusMsg(
        'Transfer link copied! Open it on another phone/browser to import this session.',
      );
      setErrorMsg(null);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setErrorMsg(
        'Could not access clipboard. Try downloading the JSON file instead.',
      );
    }
  };

  const handleParseText = (raw: string) => {
    setErrorMsg(null);
    setStatusMsg(null);

    const trimmed = raw.trim();
    // Support pasting a full transfer URL or #import=... hash
    const hashIdx = trimmed.indexOf(IMPORT_HASH_PREFIX);
    if (hashIdx !== -1) {
      const decoded = decodeSessionFromShareHash(trimmed.slice(hashIdx));
      if (!decoded) {
        setErrorMsg('That transfer link appears invalid or incomplete.');
        return;
      }
      setStagedPayload({
        format: 'tenplay-export',
        version: 1,
        exportedAt: Date.now(),
        kind: 'session',
        session: decoded,
      });
      return;
    }

    const result = parseImportJson(trimmed);
    if (!result.ok) {
      setErrorMsg(result.error);
      return;
    }
    setStagedPayload(result.payload);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      handleParseText(text);
    } catch {
      setErrorMsg('Failed to read the selected file.');
    }
  };

  const handleExportSingleArchived = (s: Session) => {
    triggerJsonDownload(
      formatExportFilename(
        'tenplay-session',
        s.finishedAt ?? s.createdAt,
        s.name,
      ),
      serializeSessionExport(s),
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/55 p-0 backdrop-blur-[1px] sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-emerald-800" />
            <h2 className="text-base font-bold text-stone-900">
              Sessions &amp; Backup
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setStagedPayload(null);
              onClose();
            }}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        {!activePayload && (
          <div className="border-b border-stone-100 px-5 py-2.5">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTab('transfer')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                  tab === 'transfer'
                    ? 'bg-white text-emerald-950 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Import / Export
              </button>
              <button
                type="button"
                onClick={() => setTab('past')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                  tab === 'past'
                    ? 'bg-white text-emerald-950 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                Past Sessions ({archive.length})
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
              <Check className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {activePayload ? (
            /* Confirmation Preview for Imported Payload */
            <div className="space-y-4">
              {activePayload.kind === 'session' ? (
                <>
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                      Ready to Import Session
                    </div>
                    <div className="mt-1.5 text-base font-extrabold text-emerald-950">
                      {activePayload.session.name
                        ? activePayload.session.name
                        : activePayload.session.mode === 'singles'
                          ? 'Singles'
                          : `Doubles (${activePayload.session.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'})`}
                    </div>
                    <div className="mt-1 text-xs text-stone-600">
                      {(() => {
                        const importedClubs = getSessionClubs(
                          activePayload.session,
                        );
                        return importedClubs ? (
                          <span className="font-bold text-emerald-900">
                            Sparring ({importedClubs[0].name} vs{' '}
                            {importedClubs[1].name}) ·{' '}
                          </span>
                        ) : null;
                      })()}
                      {activePayload.session.name && (
                        <span>
                          {activePayload.session.mode === 'singles'
                            ? 'Singles'
                            : `Doubles (${activePayload.session.partnerMode === 'fixed' ? 'Fixed Pairs' : 'Random Partners'})`}{' '}
                          ·{' '}
                        </span>
                      )}
                      {activePayload.session.players.length} players ·{' '}
                      {activePayload.session.courts.length} court
                      {activePayload.session.courts.length === 1 ? '' : 's'} ·{' '}
                      {activePayload.session.matchHistory.length} completed match
                      {activePayload.session.matchHistory.length === 1
                        ? ''
                        : 'es'}
                    </div>
                    <p className="mt-2 text-xs text-stone-500">
                      Players:{' '}
                      {activePayload.session.players
                        .map((p) => p.name)
                        .join(', ')}
                    </p>
                  </div>

                  {runningSessions.length > 0 && (
                    <p className="text-xs text-stone-500">
                      This is added next to your{' '}
                      {runningSessions.length === 1
                        ? 'running session'
                        : `${runningSessions.length} running sessions`}
                      . Nothing you are playing now is replaced.
                    </p>
                  )}

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        onImportSessionAsRunning(activePayload.session);
                        setStagedPayload(null);
                        onClose();
                      }}
                      className="w-full rounded-xl bg-emerald-900 px-4 py-3 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
                    >
                      {activePayload.session.status === 'finished'
                        ? 'Open Session'
                        : 'Add to Running Sessions'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onImportSessionToArchive(activePayload.session);
                        setStagedPayload(null);
                        setStatusMsg('Saved imported session to Past Sessions.');
                        setTab('past');
                      }}
                      className="w-full rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 transition hover:bg-stone-50"
                    >
                      Save to Past Sessions Only
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStagedPayload(null);
                        if (pendingImport) onClose();
                      }}
                      className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-stone-500 hover:bg-stone-100"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                      Ready to Import Backup
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-emerald-950">
                      {activePayload.archive.length} past session
                      {activePayload.archive.length === 1 ? '' : 's'}
                      {activePayload.runningSessions.length > 0
                        ? ` + ${activePayload.runningSessions.length} running session${activePayload.runningSessions.length === 1 ? '' : 's'}`
                        : ''}
                    </div>
                    <p className="mt-1 text-xs text-stone-600">
                      Past sessions will merge cleanly with your existing
                      history without deleting current records.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {activePayload.runningSessions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onImportBackup(
                            activePayload.runningSessions,
                            activePayload.archive,
                            true,
                          );
                          setStagedPayload(null);
                          onClose();
                        }}
                        className="w-full rounded-xl bg-emerald-900 px-4 py-3 text-sm font-bold text-lime-200 transition hover:bg-emerald-800"
                      >
                        Merge History &amp; Add Running Sessions
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onImportBackup(
                          activePayload.runningSessions,
                          activePayload.archive,
                          false,
                        );
                        setStagedPayload(null);
                        setStatusMsg('Backup merged into Past Sessions.');
                        setTab('past');
                      }}
                      className={`w-full rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                        activePayload.runningSessions.length > 0
                          ? 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                          : 'bg-emerald-900 text-lime-200 hover:bg-emerald-800'
                      }`}
                    >
                      Merge into Past Sessions
                    </button>
                    <button
                      type="button"
                      onClick={() => setStagedPayload(null)}
                      className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-stone-500 hover:bg-stone-100"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : tab === 'transfer' ? (
            <div className="space-y-5">
              {/* Export Section */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Export &amp; Transfer
                </h3>

                {currentSession && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleDownloadCurrent}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-4 py-3 text-xs font-bold text-lime-200 transition hover:bg-emerald-800"
                    >
                      <Download className="h-4 w-4" />
                      Export Current (.json)
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyTransferLink}
                      className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-950 transition hover:bg-emerald-100"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-700" />
                          Link Copied!
                        </>
                      ) : (
                        <>
                          <Link2 className="h-4 w-4" />
                          Copy Transfer Link
                        </>
                      )}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={runningSessions.length === 0 && archive.length === 0}
                  onClick={handleDownloadBackup}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs font-bold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Download className="h-4 w-4 text-emerald-800" />
                  Download Full Backup ({runningSessions.length} Running +{' '}
                  {archive.length} Past)
                </button>
              </div>

              {/* Import Section */}
              <div className="space-y-2.5 border-t border-stone-100 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Import Session or Backup
                </h3>
                <p className="text-xs text-stone-500">
                  Upload a Tenplay `.json` file or paste a transfer link/JSON
                  from another device.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-3 text-xs font-bold text-emerald-950 transition hover:border-emerald-500 hover:bg-emerald-50"
                  >
                    <Upload className="h-4 w-4" />
                    Choose .json File
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-3 text-xs font-bold text-stone-700 transition hover:bg-stone-50"
                  >
                    {showPasteBox ? 'Hide Paste' : 'Paste JSON / Link'}
                  </button>
                </div>

                {showPasteBox && (
                  <div className="space-y-2 pt-1">
                    <textarea
                      rows={4}
                      value={pasteInput}
                      onChange={(e) => setPasteInput(e.target.value)}
                      placeholder="Paste exported JSON or https://...#import=..."
                      className="w-full rounded-xl border border-stone-300 bg-white p-3 font-mono text-xs text-stone-800 focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!pasteInput.trim()}
                      onClick={() => handleParseText(pasteInput)}
                      className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-bold text-lime-200 hover:bg-emerald-800 disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      Validate &amp; Preview Import
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <PastSessionsList
              sessions={archive}
              onViewSession={(s) => {
                onViewArchivedSession(s);
                onClose();
              }}
              onExportSession={handleExportSingleArchived}
              onDeleteSession={onDeleteArchivedSession}
            />
          )}
        </div>
      </div>
    </div>
  );
}
