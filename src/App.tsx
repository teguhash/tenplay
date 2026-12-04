import { useEffect, useMemo, useState } from 'react';
import type { MatchScore, MatchWinner, Session, SetupConfig } from './types';
import {
  addCourt,
  addFixedPair,
  addPlayer,
  assignAllOpenCourts,
  assignCourt,
  cancelCourtMatch,
  completeMatch,
  completePausedMatch,
  createSession,
  discardPausedMatch,
  finishSession,
  pairPlayers,
  pauseCourtMatch,
  removeCourt,
  removePlayer,
  renameCourt,
  renameSession,
  reopenSession,
  rerollCourt,
  reshuffleUpcoming,
  resumePausedMatch,
  setAutoAssignNext,
  setCourtFlow,
  startNextRound,
  swapPlayerInMatch,
  togglePlayerStatus,
  undoLastMatch,
  unpairPlayers,
  updateCourtLiveScore,
  updateMatchResult,
} from './engine/session';
import {
  collectKnownPlayerNames,
  loadArchive,
  loadKnownPlayers,
  loadSession,
  mergeArchivedSessions,
  rememberPlayerNames,
  removeArchivedSession,
  saveArchive,
  saveKnownPlayers,
  saveSession,
  upsertArchivedSession,
} from './engine/storage';
import {
  decodeSessionFromShareHash,
  formatExportFilename,
  serializeSessionExport,
  triggerJsonDownload,
  type TenplayExportPayload,
} from './engine/transfer';
import { HomePage } from './components/HomePage';
import { PastSessionsPage } from './components/PastSessionsPage';
import { HowToPage } from './components/HowToPage';
import { SetupScreen } from './components/SetupScreen';
import { SessionView } from './components/SessionView';
import { SessionResultsView } from './components/SessionResultsView';
import { DataTransferModal } from './components/DataTransferModal';
import { track, trackScreen } from './analytics';

/** Wrap a handler so calling it also records a named analytics event. */
function act<A extends unknown[]>(event: string, fn: (...args: A) => void) {
  return (...args: A) => {
    track(event);
    fn(...args);
  };
}

type AppScreen = 'home' | 'setup' | 'past' | 'session' | 'howto';

export function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [screen, setScreen] = useState<AppScreen>(() =>
    loadSession() ? 'session' : 'home',
  );
  const [archive, setArchive] = useState<Session[]>(() => loadArchive());
  const [savedKnownPlayers, setSavedKnownPlayers] = useState<string[]>(() =>
    loadKnownPlayers(),
  );
  const [viewingArchivedId, setViewingArchivedId] = useState<string | null>(
    null,
  );
  const [transferModal, setTransferModal] = useState<{
    open: boolean;
    tab: 'transfer' | 'past';
    pendingImport: TenplayExportPayload | null;
  }>({
    open: false,
    tab: 'transfer',
    pendingImport: null,
  });

  const currentScreen = viewingArchivedId
    ? 'archived_results'
    : screen === 'session' && session?.status === 'finished'
      ? 'results'
      : screen;

  useEffect(() => {
    trackScreen(currentScreen);
  }, [currentScreen]);

  useEffect(() => {
    saveSession(session);
  }, [session]);

  useEffect(() => {
    saveArchive(archive);
  }, [archive]);

  useEffect(() => {
    saveKnownPlayers(savedKnownPlayers);
  }, [savedKnownPlayers]);

  // All known player names across saved history, archived sessions, and current session
  const knownPlayerNames = useMemo(
    () => collectKnownPlayerNames(savedKnownPlayers, archive, session),
    [savedKnownPlayers, archive, session],
  );

  // Detect shared session transfer links (#import=...) on initial load
  useEffect(() => {
    if (!window.location.hash) return;
    const decoded = decodeSessionFromShareHash(window.location.hash);
    if (!decoded) return;
    track('share_link_opened');

    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search,
    );
    setTransferModal({
      open: true,
      tab: 'transfer',
      pendingImport: {
        format: 'tenplay-export',
        version: 1,
        exportedAt: Date.now(),
        kind: 'session',
        session: decoded,
      },
    });
  }, []);

  const rememberNames = (names: string[]) => {
    if (names.length === 0) return;
    setSavedKnownPlayers((prev) => rememberPlayerNames(prev, names));
  };

  const openTransferModal = (tab: 'transfer' | 'past' = 'transfer') => {
    track('transfer_opened', { tab });
    setTransferModal({ open: true, tab, pendingImport: null });
  };

  const closeTransferModal = () => {
    setTransferModal((prev) => ({ ...prev, open: false, pendingImport: null }));
  };

  const handleStartSession = (config: SetupConfig) => {
    if (session) {
      rememberNames(session.players.map((p) => p.name));
      if (session.matchHistory.length > 0) {
        setArchive((prev) => upsertArchivedSession(prev, session));
      }
    }
    const created = createSession(config, { autoAssign: true });
    track('session_started', {
      session_type: created.sessionType,
      mode: config.mode,
      partner_mode: config.partnerMode,
      court_flow: config.courtFlow,
      auto_assign_next: config.autoAssignNext ?? null,
      player_count: config.playerNames.length,
      court_count: config.courtNames.length,
    });
    rememberNames(created.players.map((p) => p.name));
    setSession(created);
    setViewingArchivedId(null);
    setScreen('session');
  };

  const handleFinishSession = () => {
    if (!session) return;
    const finished = finishSession(session);
    track('session_finished', {
      session_type: finished.sessionType,
      match_count: finished.matchHistory.length,
      player_count: finished.players.length,
      duration_min: Math.round((Date.now() - session.createdAt) / 60000),
    });
    rememberNames(finished.players.map((p) => p.name));
    setSession(finished);
    if (finished.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, finished));
    }
    setScreen('session');
  };

  const handleGoHomeFromFinished = () => {
    if (session) {
      rememberNames(session.players.map((p) => p.name));
      if (session.matchHistory.length > 0) {
        setArchive((prev) => upsertArchivedSession(prev, session));
      }
      if (session.status === 'finished') {
        setSession(null);
      }
    }
    setViewingArchivedId(null);
    setScreen('home');
  };

  const handleNewSession = () => {
    if (session) {
      rememberNames(session.players.map((p) => p.name));
      if (session.matchHistory.length > 0) {
        setArchive((prev) => upsertArchivedSession(prev, session));
      }
      if (session.status === 'finished') {
        setSession(null);
      }
    }
    setViewingArchivedId(null);
    setScreen('setup');
  };

  const handleAddPlayer = (name: string, clubId?: string) => {
    rememberNames([name]);
    setSession((s) => (s ? addPlayer(s, name, Date.now(), clubId) : s));
  };

  const handleAddFixedPair = (a: string, b: string, clubId?: string) => {
    rememberNames([a, b]);
    setSession((s) => (s ? addFixedPair(s, a, b, Date.now(), clubId) : s));
  };

  const handleUpdateCurrentMatchResult = (
    matchId: string,
    result: { score?: MatchScore; winner?: MatchWinner },
  ) => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated = updateMatchResult(prev, matchId, result);
      if (updated.status === 'finished' && updated.matchHistory.length > 0) {
        setArchive((arch) => upsertArchivedSession(arch, updated));
      }
      return updated;
    });
  };

  const handleUndoCurrentLastMatch = () => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated = undoLastMatch(prev);
      if (updated.status === 'finished') {
        setArchive((arch) =>
          updated.matchHistory.length > 0
            ? upsertArchivedSession(arch, updated)
            : removeArchivedSession(arch, updated.id),
        );
      }
      return updated;
    });
  };

  const handleCompleteCurrentPausedMatch = (pausedMatchId: string) => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated = completePausedMatch(prev, pausedMatchId);
      if (updated.status === 'finished' && updated.matchHistory.length > 0) {
        setArchive((arch) => upsertArchivedSession(arch, updated));
      }
      return updated;
    });
  };

  const handleDiscardCurrentPausedMatch = (pausedMatchId: string) => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated = discardPausedMatch(prev, pausedMatchId);
      if (updated.status === 'finished' && updated.matchHistory.length > 0) {
        setArchive((arch) => upsertArchivedSession(arch, updated));
      }
      return updated;
    });
  };

  const handleUpdateArchivedMatchResult = (
    archivedId: string,
    matchId: string,
    result: { score?: MatchScore; winner?: MatchWinner },
  ) => {
    setArchive((prev) =>
      prev.map((item) =>
        item.id === archivedId
          ? updateMatchResult(item, matchId, result)
          : item,
      ),
    );
  };

  const handleUndoArchivedLastMatch = (archivedId: string) => {
    setArchive((prev) =>
      prev.map((item) =>
        item.id === archivedId ? undoLastMatch(item) : item,
      ),
    );
  };

  const handleCompleteArchivedPausedMatch = (
    archivedId: string,
    pausedMatchId: string,
  ) => {
    setArchive((prev) =>
      prev.map((item) =>
        item.id === archivedId
          ? completePausedMatch(item, pausedMatchId)
          : item,
      ),
    );
  };

  const handleDiscardArchivedPausedMatch = (
    archivedId: string,
    pausedMatchId: string,
  ) => {
    setArchive((prev) =>
      prev.map((item) =>
        item.id === archivedId
          ? discardPausedMatch(item, pausedMatchId)
          : item,
      ),
    );
  };

  const handleExportSingleSession = (target: Session) => {
    track('session_exported');
    triggerJsonDownload(
      formatExportFilename(
        'tenplay-session',
        target.finishedAt ?? target.createdAt,
        target.name,
      ),
      serializeSessionExport(target),
    );
  };

  const handleImportSessionAsCurrent = (imported: Session) => {
    track('session_imported', { target: 'current' });
    rememberNames(imported.players.map((p) => p.name));
    if (session && session.id !== imported.id && session.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, session));
    }
    setViewingArchivedId(null);
    setSession(imported);
    setScreen('session');
    if (imported.status === 'finished' && imported.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, imported));
    }
  };

  const handleImportSessionToArchive = (imported: Session) => {
    track('session_imported', { target: 'archive' });
    rememberNames(imported.players.map((p) => p.name));
    setArchive((prev) => upsertArchivedSession(prev, imported));
  };

  const handleImportBackup = (
    backupCurrent: Session | null,
    backupArchive: Session[],
    replaceCurrent: boolean,
  ) => {
    track('backup_imported', {
      session_count: backupArchive.length + (backupCurrent ? 1 : 0),
      replace_current: replaceCurrent,
    });
    const allImportedNames = [
      ...(backupCurrent?.players.map((p) => p.name) ?? []),
      ...backupArchive.flatMap((s) => s.players.map((p) => p.name)),
    ];
    rememberNames(allImportedNames);

    const incomingArchive = [...backupArchive];
    if (backupCurrent && !replaceCurrent && backupCurrent.matchHistory.length > 0) {
      incomingArchive.push(backupCurrent);
    }

    setArchive((prev) => {
      let base = prev;
      if (
        replaceCurrent &&
        session &&
        backupCurrent &&
        session.id !== backupCurrent.id &&
        session.matchHistory.length > 0
      ) {
        base = upsertArchivedSession(base, session);
      }
      return mergeArchivedSessions(base, incomingArchive).merged;
    });

    if (replaceCurrent && backupCurrent) {
      setViewingArchivedId(null);
      setSession(backupCurrent);
      setScreen('session');
    }
  };

  const handleDeleteArchivedSession = (sessionId: string) => {
    track('archived_session_deleted');
    setArchive((prev) => removeArchivedSession(prev, sessionId));
    if (viewingArchivedId === sessionId) {
      setViewingArchivedId(null);
    }
  };

  const viewingArchivedSession = viewingArchivedId
    ? archive.find((a) => a.id === viewingArchivedId) ?? null
    : null;

  let mainContent: React.ReactNode;

  if (viewingArchivedSession) {
    mainContent = (
      <SessionResultsView
        session={viewingArchivedSession}
        isArchivedView
        onGoHome={() => {
          setViewingArchivedId(null);
          setScreen('home');
        }}
        onBackOrResume={() => {
          setViewingArchivedId(null);
          setScreen('past');
        }}
        onNewSession={handleNewSession}
        onExportJson={() => handleExportSingleSession(viewingArchivedSession)}
        onOpenTransfer={openTransferModal}
        onUndoLastMatch={act('match_undone', () =>
          handleUndoArchivedLastMatch(viewingArchivedSession.id))}
        onUpdateMatchResult={act('match_result_edited', (matchId, result) =>
          handleUpdateArchivedMatchResult(
            viewingArchivedSession.id,
            matchId,
            result,
          ))}
        onCompletePausedMatch={act('paused_match_completed', (pmId) =>
          handleCompleteArchivedPausedMatch(viewingArchivedSession.id, pmId))}
        onDiscardPausedMatch={act('paused_match_discarded', (pmId) =>
          handleDiscardArchivedPausedMatch(viewingArchivedSession.id, pmId))}
      />
    );
  } else if (screen === 'setup') {
    mainContent = (
      <SetupScreen
        knownPlayerNames={knownPlayerNames}
        onStart={handleStartSession}
        onBackHome={() => setScreen('home')}
        onOpenTransfer={openTransferModal}
      />
    );
  } else if (screen === 'howto') {
    mainContent = (
      <HowToPage
        onBackHome={() => setScreen('home')}
        onStartNewSession={() => setScreen('setup')}
      />
    );
  } else if (screen === 'past') {
    mainContent = (
      <PastSessionsPage
        sessions={archive}
        onBackHome={() => setScreen('home')}
        onStartNewSession={() => setScreen('setup')}
        onViewSession={(s) => setViewingArchivedId(s.id)}
        onExportSession={handleExportSingleSession}
        onDeleteSession={handleDeleteArchivedSession}
        onOpenTransfer={() => openTransferModal('transfer')}
      />
    );
  } else if (screen === 'session' && session && session.status === 'finished') {
    mainContent = (
      <SessionResultsView
        session={session}
        onGoHome={handleGoHomeFromFinished}
        onBackOrResume={() =>
          setSession((s) => (s ? reopenSession(s) : s))
        }
        onNewSession={handleNewSession}
        onExportJson={() => handleExportSingleSession(session)}
        onOpenTransfer={openTransferModal}
        onUndoLastMatch={act('match_undone', handleUndoCurrentLastMatch)}
        onUpdateMatchResult={act('match_result_edited', handleUpdateCurrentMatchResult)}
        onCompletePausedMatch={act('paused_match_completed', handleCompleteCurrentPausedMatch)}
        onDiscardPausedMatch={act('paused_match_discarded', handleDiscardCurrentPausedMatch)}
      />
    );
  } else if (screen === 'session' && session) {
    mainContent = (
      <SessionView
        session={session}
        knownPlayerNames={knownPlayerNames}
        onAddPlayer={act('player_added', handleAddPlayer)}
        onAddFixedPair={act('fixed_pair_added', handleAddFixedPair)}
        onPairPlayers={act('players_paired', (idA, idB) =>
          setSession((s) => (s ? pairPlayers(s, idA, idB) : s)))}
        onUnpairPlayers={act('players_unpaired', (pairId) =>
          setSession((s) => (s ? unpairPlayers(s, pairId) : s)))}
        onTogglePlayerStatus={act('player_status_toggled', (playerId) =>
          setSession((s) => (s ? togglePlayerStatus(s, playerId) : s)))}
        onRemovePlayer={act('player_removed', (playerId) =>
          setSession((s) => (s ? removePlayer(s, playerId) : s)))}
        onAddCourt={act('court_added', () => setSession((s) => (s ? addCourt(s) : s)))}
        onRemoveCourt={act('court_removed', (courtId) =>
          setSession((s) => (s ? removeCourt(s, courtId) : s)))}
        onRenameCourt={act('court_renamed', (courtId, name) =>
          setSession((s) => (s ? renameCourt(s, courtId, name) : s)))}
        onSetCourtFlow={(flow) => {
          track('court_flow_changed', { flow });
          setSession((s) => (s ? setCourtFlow(s, flow) : s));
        }}
        onSetAutoAssignNext={(enabled) => {
          track('auto_assign_toggled', { enabled });
          setSession((s) => (s ? setAutoAssignNext(s, enabled) : s));
        }}
        onReshuffleUpcoming={act('upcoming_reshuffled', () =>
          setSession((s) => (s ? reshuffleUpcoming(s) : s)))}
        onAssignCourt={act('court_assigned', (courtId) =>
          setSession((s) => (s ? assignCourt(s, courtId) : s)))}
        onAssignAllOpen={act('all_courts_assigned', () =>
          setSession((s) => (s ? assignAllOpenCourts(s) : s)))}
        onStartNextRound={act('next_round_started', () => setSession((s) => (s ? startNextRound(s) : s)))}
        onRerollCourt={act('court_rerolled', (courtId) =>
          setSession((s) => (s ? rerollCourt(s, courtId) : s)))}
        onSwapPlayer={act('player_swapped', (courtId, outId, inId) =>
          setSession((s) => (s ? swapPlayerInMatch(s, courtId, outId, inId) : s)))}
        onCancelCourt={act('match_cancelled', (courtId) =>
          setSession((s) => (s ? cancelCourtMatch(s, courtId) : s)))}
        onPauseMatch={act('match_paused', (courtId) =>
          setSession((s) => (s ? pauseCourtMatch(s, courtId) : s)))}
        onResumePausedMatch={act('paused_match_resumed', (pmId) =>
          setSession((s) => (s ? resumePausedMatch(s, pmId) : s)))}
        onCompletePausedMatch={act('paused_match_completed', handleCompleteCurrentPausedMatch)}
        onDiscardPausedMatch={act('paused_match_discarded', handleDiscardCurrentPausedMatch)}
        onUpdateLiveScore={(courtId, updater) =>
          setSession((s) => (s ? updateCourtLiveScore(s, courtId, updater) : s))
        }
        onCompleteMatch={act('match_finished', (courtId, result) =>
          setSession((s) => (s ? completeMatch(s, courtId, result) : s)))}
        onUndoLastMatch={act('match_undone', handleUndoCurrentLastMatch)}
        onUpdateMatchResult={act('match_result_edited', handleUpdateCurrentMatchResult)}
        onFinishSession={handleFinishSession}
        onRenameSession={act('session_renamed', (newName) =>
          setSession((s) => (s ? renameSession(s, newName) : s)))}
        onOpenTransfer={openTransferModal}
      />
    );
  } else {
    mainContent = (
      <HomePage
        activeSession={session?.status === 'active' ? session : null}
        archiveCount={archive.length}
        onResumeActiveSession={() => setScreen('session')}
        onStartNewSession={() => setScreen('setup')}
        onOpenPastSessions={() => setScreen('past')}
        onOpenHowTo={() => setScreen('howto')}
        onOpenTransfer={() => openTransferModal('transfer')}
      />
    );
  }

  return (
    <>
      {mainContent}
      <DataTransferModal
        key={`${transferModal.open}-${transferModal.tab}-${transferModal.pendingImport ? 'imp' : 'none'}`}
        isOpen={transferModal.open}
        initialTab={transferModal.tab}
        currentSession={viewingArchivedSession ?? session}
        archive={archive}
        pendingImport={transferModal.pendingImport}
        onClose={closeTransferModal}
        onImportSessionAsCurrent={handleImportSessionAsCurrent}
        onImportSessionToArchive={handleImportSessionToArchive}
        onImportBackup={handleImportBackup}
        onViewArchivedSession={(s) => setViewingArchivedId(s.id)}
        onDeleteArchivedSession={handleDeleteArchivedSession}
      />
    </>
  );
}

export default App;
