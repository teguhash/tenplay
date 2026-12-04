import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Radio,
  RefreshCw,
  Server,
  Share2,
  StopCircle,
  X,
} from 'lucide-react';
import type { Session } from '../types';
import { formatSessionSummary } from '../engine/export';
import { getSessionLabel } from '../engine/stats';
import {
  buildLiveShareUrl,
  buildSnapshotShareUrl,
  getConfiguredRelayUrl,
  normalizeRelayUrl,
  type LiveShareRecord,
} from '../engine/liveShare';

export interface LiveShareSyncState {
  status: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: number | null;
  viewers: number;
  error: string | null;
}

interface ShareSessionModalProps {
  isOpen: boolean;
  session: Session | null;
  liveShare: LiveShareRecord | null;
  syncState: LiveShareSyncState;
  relayUrl: string | null;
  onClose: () => void;
  onStartLiveShare: (session: Session, relayUrl: string) => Promise<void>;
  onSyncLiveShareNow: (session: Session) => Promise<void>;
  onStopLiveShare: (sessionId: string) => Promise<void>;
  onSaveCustomRelayUrl: (url: string | null) => void;
  onSnapshotCopied?: () => void;
}

function formatRelativeTime(ts: number | null): string {
  if (!ts) return 'just now';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs}h ago`;
}

export function ShareSessionModal({
  isOpen,
  session,
  liveShare,
  syncState,
  relayUrl,
  onClose,
  onStartLiveShare,
  onSyncLiveShareNow,
  onStopLiveShare,
  onSaveCustomRelayUrl,
  onSnapshotCopied,
}: ShareSessionModalProps) {
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'live' | 'snapshot' | 'summary' | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [showRelayConfig, setShowRelayConfig] = useState(false);
  const [relayDraft, setRelayDraft] = useState(relayUrl ?? '');

  if (!isOpen || !session) return null;

  const hasBuiltInRelay = Boolean(getConfiguredRelayUrl());
  const effectiveRelay = liveShare?.relayUrl ?? relayUrl;
  const liveUrl = liveShare
    ? buildLiveShareUrl(liveShare.shareId, window.location.href, liveShare.relayUrl)
    : null;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const markCopied = (key: 'live' | 'snapshot' | 'summary') => {
    setCopiedKey(key);
    setFeedbackError(null);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2200);
  };

  const handleCopyText = async (
    text: string,
    key: 'live' | 'snapshot' | 'summary',
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(key);
    } catch {
      setFeedbackError('Could not access clipboard. Select and copy the link manually.');
    }
  };

  const handleNativeShare = async (url: string, label: string) => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: `${getSessionLabel(session)} — Tenplay`,
        text: label,
        url,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleStartLive = async () => {
    if (!effectiveRelay) {
      setShowRelayConfig(true);
      return;
    }
    setStarting(true);
    setFeedbackError(null);
    try {
      await onStartLiveShare(session, effectiveRelay);
    } finally {
      setStarting(false);
    }
  };

  const handleStopLive = async () => {
    setStopping(true);
    setFeedbackError(null);
    try {
      await onStopLiveShare(session.id);
    } finally {
      setStopping(false);
    }
  };

  const handleCopySnapshotLink = async () => {
    setFeedbackError(null);
    try {
      const url = await buildSnapshotShareUrl(session, window.location.href);
      await navigator.clipboard.writeText(url);
      markCopied('snapshot');
      onSnapshotCopied?.();
    } catch {
      setFeedbackError('Could not copy snapshot link to clipboard.');
    }
  };

  const handleOpenSnapshotPreview = async () => {
    try {
      const url = await buildSnapshotShareUrl(session, window.location.href);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setFeedbackError('Could not build snapshot preview.');
    }
  };

  const handleSaveRelay = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = relayDraft.trim();
    if (!trimmed) {
      onSaveCustomRelayUrl(null);
      setShowRelayConfig(false);
      setFeedbackError(null);
      return;
    }
    const normalized = normalizeRelayUrl(trimmed);
    if (!normalized) {
      setFeedbackError('Enter a valid https:// worker URL (or http://localhost:8787 for local dev).');
      return;
    }
    onSaveCustomRelayUrl(normalized);
    setRelayDraft(normalized);
    setShowRelayConfig(false);
    setFeedbackError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/55 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-emerald-800" />
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Share Spectator View
              </h2>
              <p className="text-xs text-stone-500">
                Read-only courts, next matches &amp; rankings for players
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {(feedbackError || syncState.error) && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{feedbackError ?? syncState.error}</span>
            </div>
          )}

          {/* Live Link Section */}
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                    liveShare
                      ? 'bg-emerald-900 text-lime-300'
                      : 'bg-emerald-100 text-emerald-900'
                  }`}
                >
                  <Radio className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-emerald-950">
                    Live Spectator Link
                  </h3>
                  <p className="text-[11px] text-emerald-900/75">
                    Auto-updates as you score &amp; rotate courts
                  </p>
                </div>
              </div>

              {liveShare && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900 px-2.5 py-1 text-[11px] font-extrabold text-lime-200">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-lime-300" />
                  Live
                </span>
              )}
            </div>

            {liveShare && liveUrl ? (
              <div className="mt-3.5 space-y-3">
                {/* Link box */}
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
                  <input
                    type="text"
                    readOnly
                    value={liveUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Live spectator link"
                    className="min-w-0 flex-1 bg-transparent font-mono text-xs font-semibold text-stone-800 focus:outline-none"
                  />
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open spectator view in a new tab"
                    className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-emerald-900"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>

                {/* Primary copy & native share buttons */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyText(liveUrl, 'live')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2.5 text-xs font-extrabold text-lime-200 transition hover:bg-emerald-800"
                  >
                    {copiedKey === 'live' ? (
                      <>
                        <Check className="h-4 w-4" />
                        Link Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copy Live Link
                      </>
                    )}
                  </button>

                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={() =>
                        handleNativeShare(
                          liveUrl,
                          `Follow ${getSessionLabel(session)} live on Tenplay:`,
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-xs font-bold text-emerald-950 transition hover:bg-emerald-50"
                    >
                      <Share2 className="h-4 w-4" />
                      Share…
                    </button>
                  )}
                </div>

                {/* Sync status strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 pt-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-emerald-900/80">
                    {syncState.status === 'syncing' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Syncing update…
                      </>
                    ) : syncState.status === 'error' ? (
                      <span className="font-semibold text-red-700">
                        Sync paused — offline or server unreachable
                      </span>
                    ) : (
                      <span>
                        Synced {formatRelativeTime(syncState.lastSyncedAt ?? liveShare.lastSyncedAt)}
                        {syncState.viewers > 0
                          ? ` · ${syncState.viewers} watching`
                          : ''}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onSyncLiveShareNow(session)}
                      disabled={syncState.status === 'syncing'}
                      title="Push latest state now"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 transition hover:bg-emerald-50 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Sync
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStopLive()}
                      disabled={stopping}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                    >
                      <StopCircle className="h-3 w-3" />
                      {stopping ? 'Stopping…' : 'Stop'}
                    </button>
                  </div>
                </div>
              </div>
            ) : effectiveRelay ? (
              <div className="mt-3.5 space-y-2.5">
                <p className="text-xs leading-relaxed text-emerald-950/80">
                  Players open one short link to see live scores, upcoming
                  matches, and rankings—even when you lock your phone. Only this
                  device can update the session.
                </p>
                <button
                  type="button"
                  onClick={() => void handleStartLive()}
                  disabled={starting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 px-4 py-3 text-xs font-extrabold text-lime-200 transition hover:bg-emerald-800 disabled:opacity-60"
                >
                  {starting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Starting live link…
                    </>
                  ) : (
                    <>
                      <Radio className="h-4 w-4" />
                      Start Live Link
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                <p className="text-xs leading-relaxed text-emerald-950/80">
                  Live auto-updating links use a tiny free Cloudflare Worker
                  (included in <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">worker/</code>).
                  Deploy it once and set <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">VITE_LIVE_SHARE_URL</code>,
                  or connect a relay URL below.
                </p>
                <button
                  type="button"
                  onClick={() => setShowRelayConfig((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-50"
                >
                  <Server className="h-3.5 w-3.5" />
                  {showRelayConfig ? 'Hide Relay Settings' : 'Connect Live Server URL'}
                </button>
              </div>
            )}

            {/* Optional custom relay URL drawer */}
            {!hasBuiltInRelay && (showRelayConfig || (effectiveRelay && !liveShare)) && (
              <div className="mt-3 border-t border-emerald-200/70 pt-3">
                {!showRelayConfig && effectiveRelay ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-900/75">
                    <span className="truncate font-mono">
                      Relay: {effectiveRelay}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRelayDraft(effectiveRelay);
                        setShowRelayConfig(true);
                      }}
                      className="shrink-0 font-bold text-emerald-900 underline"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSaveRelay} className="space-y-2">
                    <label className="block text-[11px] font-bold text-emerald-950">
                      Cloudflare Worker URL
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={relayDraft}
                        onChange={(e) => setRelayDraft(e.target.value)}
                        placeholder="https://tenplay-live.your-name.workers.dev"
                        className="min-w-0 flex-1 rounded-xl border border-emerald-300 bg-white px-3 py-2 font-mono text-xs text-stone-800 focus:border-emerald-700 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-emerald-900 px-3.5 py-2 text-xs font-bold text-lime-200 hover:bg-emerald-800"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>

          {/* Zero-Backend Read-Only Snapshot Section */}
          <section className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-stone-200/80 text-stone-700">
                <Camera className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Instant Snapshot Link
                </h3>
                <p className="text-[11px] text-stone-500">
                  Zero-server read-only view of right now (re-share after updates)
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopySnapshotLink()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-xs font-bold text-stone-800 transition hover:bg-stone-100"
              >
                {copiedKey === 'snapshot' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    Snapshot Link Copied!
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-emerald-800" />
                    Copy Snapshot Link
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleOpenSnapshotPreview()}
                title="Preview snapshot spectator view in a new tab"
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-xs font-bold text-stone-600 transition hover:bg-stone-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Preview
              </button>
            </div>
          </section>

          {/* Group Chat Text Summary Shortcut */}
          <button
            type="button"
            onClick={() =>
              void handleCopyText(formatSessionSummary(session), 'summary')
            }
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-stone-700 transition hover:bg-stone-50"
          >
            {copiedKey === 'summary' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" />
                Text Summary Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-stone-500" />
                Copy Text Summary for Group Chat
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
