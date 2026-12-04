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
  getRunningSessions,
  loadKnownPlayers,
  loadLastSessionId,
  loadSessions,
  mergeArchivedSessions,
  pickInitialSessionId,
  rememberPlayerNames,
  removeArchivedSession,
  removeSession,
  saveArchive,
  saveKnownPlayers,
  saveLastSessionId,
  saveSessions,
  upsertArchivedSession,
  upsertSession,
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

interface InitialSessionState {
  sessions: Session[];
  currentSessionId: string | null;
}

function loadInitialSessionState(): InitialSessionState {
  const loaded = loadSessions();
  const currentSessionId = pickInitialSessionId(loaded, loadLastSessionId());
  // Finished sessions only stay open while their results are on screen.
  const sessions = loaded.filter(
    (s) => s.status === 'active' || s.id === currentSessionId,
  );
  return { sessions, currentSessionId };
}

export function App() {
  const [initial] = useState(loadInitialSessionState);
  const [sessions, setSessions] = useState<Session[]>(initial.sessions);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(
    initial.currentSessionId,
  );
  const [screen, setScreen] = useState<AppScreen>(
    initial.currentSessionId ? 'session' : 'home',
  );
  const session = currentSessionId
    ? (sessions.find((s) => s.id === currentSessionId) ?? null)
    : null;
  const runningSessions = useMemo(() => getRunningSessions(sessions), [sessions]);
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
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveLastSessionId(currentSessionId);
  }, [currentSessionId]);

  useEffect(() => {
    saveArchive(archive);
  }, [archive]);

  useEffect(() => {
    saveKnownPlayers(savedKnownPlayers);
  }, [savedKnownPlayers]);

  // All known player names across saved history, archived sessions, and open sessions
  const knownPlayerNames = useMemo(
    () => collectKnownPlayerNames(savedKnownPlayers, archive, sessions),
    [savedKnownPlayers, archive, sessions],
  );

  /** Apply an engine update to one open session. */
  const updateSession = (id: string, fn: (s: Session) => Session) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? fn(s) : s)));
  };

  /** Like updateSession, but keeps Past Sessions in sync if the session is finished. */
  const updateSessionAndArchive = (
    id: string,
    fn: (s: Session) => Session,
  ) => {
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    const updated = fn(target);
    updateSession(id, () => updated);
    if (updated.status === 'finished') {
      setArchive((arch) =>
        updated.matchHistory.length > 0
          ? upsertArchivedSession(arch, updated)
          : removeArchivedSession(arch, updated.id),
      );
    }
  };

  const openSession = (id: string) => {
    setViewingArchivedId(null);
    setCurrentSessionId(id);
    setScreen('session');
  };

  /** Close a session the user is leaving: archive it if it has matches, then drop it. */
  const closeFinishedSession = (target: Session) => {
    rememberNames(target.players.map((p) => p.name));
    if (target.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, target));
    }
    setSessions((prev) => removeSession(prev, target.id));
    if (currentSessionId === target.id) setCurrentSessionId(null);
  };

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
    const created = createSession(config, { autoAssign: true });
    track('session_started', {
      session_type: created.sessionType,
      mode: config.mode,
      partner_mode: config.partnerMode,
      court_flow: config.courtFlow,
      auto_assign_next: config.autoAssignNext ?? null,
      player_count: config.playerNames.length,
      court_count: config.courtNames.length,
      running_sessions: runningSessions.length + 1,
    });
    rememberNames(created.players.map((p) => p.name));
    setSessions((prev) => upsertSession(prev, created));
    openSession(created.id);
  };

  const handleFinishSession = () => {
    if (!session) return;
    const finished = finishSession(session);
    track('session_finished', {
      session_type: finished.sessionType,
      match_count: finished.matchHistory.length,
      player_count: finished.players.length,
      duration_min: Math.round((Date.now() - session.createdAt) / 60000),
      running_sessions: runningSessions.length - 1,
    });
    rememberNames(finished.players.map((p) => p.name));
    updateSession(finished.id, () => finished);
    if (finished.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, finished));
    }
    setScreen('session');
  };

  const handleGoHomeFromFinished = () => {
    if (session?.status === 'finished') closeFinishedSession(session);
    setViewingArchivedId(null);
    setScreen('home');
  };

  const handleLeaveSession = () => {
    track('session_left', { running_sessions: runningSessions.length });
    setViewingArchivedId(null);
    setScreen('home');
  };

  const handleSwitchSession = (id: string) => {
    track('session_switched', {
      running_sessions: runningSessions.length,
      same_session: id === currentSessionId,
    });
    openSession(id);
  };

  const handleDiscardRunningSession = (id: string) => {
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    track('running_session_discarded', {
      match_count: target.matchHistory.length,
      running_sessions: runningSessions.length - 1,
    });
    rememberNames(target.players.map((p) => p.name));
    setSessions((prev) => removeSession(prev, id));
    if (currentSessionId === id) setCurrentSessionId(null);
  };

  const handleNewSession = () => {
    if (session?.status === 'finished') closeFinishedSession(session);
    setViewingArchivedId(null);
    setScreen('setup');
  };

  const handleAddPlayer = (name: string, clubId?: string) => {
    if (!session) return;
    rememberNames([name]);
    updateSession(session.id, (s) => addPlayer(s, name, Date.now(), clubId));
  };

  const handleAddFixedPair = (a: string, b: string, clubId?: string) => {
    if (!session) return;
    rememberNames([a, b]);
    updateSession(session.id, (s) => addFixedPair(s, a, b, Date.now(), clubId));
  };

  const handleUpdateCurrentMatchResult = (
    matchId: string,
    result: { score?: MatchScore; winner?: MatchWinner },
  ) => {
    if (!session) return;
    updateSessionAndArchive(session.id, (s) =>
      updateMatchResult(s, matchId, result),
    );
  };

  const handleUndoCurrentLastMatch = () => {
    if (!session) return;
    updateSessionAndArchive(session.id, undoLastMatch);
  };

  const handleCompleteCurrentPausedMatch = (pausedMatchId: string) => {
    if (!session) return;
    updateSessionAndArchive(session.id, (s) =>
      completePausedMatch(s, pausedMatchId),
    );
  };

  const handleDiscardCurrentPausedMatch = (pausedMatchId: string) => {
    if (!session) return;
    updateSessionAndArchive(session.id, (s) =>
      discardPausedMatch(s, pausedMatchId),
    );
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

  const handleImportSessionAsRunning = (imported: Session) => {
    track('session_imported', {
      target: 'running',
      running_sessions: runningSessions.length,
    });
    rememberNames(imported.players.map((p) => p.name));
    setSessions((prev) => upsertSession(prev, imported));
    openSession(imported.id);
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
    backupRunning: Session[],
    backupArchive: Session[],
    loadRunning: boolean,
  ) => {
    track('backup_imported', {
      session_count: backupArchive.length + backupRunning.length,
      running_count: backupRunning.length,
      load_running: loadRunning,
    });
    rememberNames(
      [...backupRunning, ...backupArchive].flatMap((s) =>
        s.players.map((p) => p.name),
      ),
    );

    const incomingArchive = [...backupArchive];
    const toOpen: Session[] = [];
    for (const item of backupRunning) {
      if (loadRunning && item.status === 'active') {
        toOpen.push(item);
      } else if (item.matchHistory.length > 0) {
        incomingArchive.push(item);
      }
    }

    setArchive((prev) => mergeArchivedSessions(prev, incomingArchive).merged);

    if (toOpen.length > 0) {
      setSessions((prev) => toOpen.reduce(upsertSession, prev));
      setViewingArchivedId(null);
      if (toOpen.length === 1) {
        openSession(toOpen[0].id);
      } else {
        setScreen('home');
      }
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
        onBackOrResume={() => updateSession(session.id, reopenSession)}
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
    const upd = (fn: (s: Session) => Session) => updateSession(session.id, fn);
    mainContent = (
      <SessionView
        key={session.id}
        session={session}
        knownPlayerNames={knownPlayerNames}
        onAddPlayer={act('player_added', handleAddPlayer)}
        onAddFixedPair={act('fixed_pair_added', handleAddFixedPair)}
        onPairPlayers={act('players_paired', (idA, idB) =>
          upd((s) => pairPlayers(s, idA, idB)))}
        onUnpairPlayers={act('players_unpaired', (pairId) =>
          upd((s) => unpairPlayers(s, pairId)))}
        onTogglePlayerStatus={act('player_status_toggled', (playerId) =>
          upd((s) => togglePlayerStatus(s, playerId)))}
        onRemovePlayer={act('player_removed', (playerId) =>
          upd((s) => removePlayer(s, playerId)))}
        onAddCourt={act('court_added', () => upd((s) => addCourt(s)))}
        onRemoveCourt={act('court_removed', (courtId) =>
          upd((s) => removeCourt(s, courtId)))}
        onRenameCourt={act('court_renamed', (courtId, name) =>
          upd((s) => renameCourt(s, courtId, name)))}
        onSetCourtFlow={(flow) => {
          track('court_flow_changed', { flow });
          upd((s) => setCourtFlow(s, flow));
        }}
        onSetAutoAssignNext={(enabled) => {
          track('auto_assign_toggled', { enabled });
          upd((s) => setAutoAssignNext(s, enabled));
        }}
        onReshuffleUpcoming={act('upcoming_reshuffled', () =>
          upd((s) => reshuffleUpcoming(s)))}
        onAssignCourt={act('court_assigned', (courtId) =>
          upd((s) => assignCourt(s, courtId)))}
        onAssignAllOpen={act('all_courts_assigned', () =>
          upd((s) => assignAllOpenCourts(s)))}
        onStartNextRound={act('next_round_started', () => upd((s) => startNextRound(s)))}
        onRerollCourt={act('court_rerolled', (courtId) =>
          upd((s) => rerollCourt(s, courtId)))}
        onSwapPlayer={act('player_swapped', (courtId, outId, inId) =>
          upd((s) => swapPlayerInMatch(s, courtId, outId, inId)))}
        onCancelCourt={act('match_cancelled', (courtId) =>
          upd((s) => cancelCourtMatch(s, courtId)))}
        onPauseMatch={act('match_paused', (courtId) =>
          upd((s) => pauseCourtMatch(s, courtId)))}
        onResumePausedMatch={act('paused_match_resumed', (pmId) =>
          upd((s) => resumePausedMatch(s, pmId)))}
        onCompletePausedMatch={act('paused_match_completed', handleCompleteCurrentPausedMatch)}
        onDiscardPausedMatch={act('paused_match_discarded', handleDiscardCurrentPausedMatch)}
        onUpdateLiveScore={(courtId, updater) =>
          upd((s) => updateCourtLiveScore(s, courtId, updater))
        }
        onCompleteMatch={act('match_finished', (courtId, result) =>
          upd((s) => completeMatch(s, courtId, result)))}
        onUndoLastMatch={act('match_undone', handleUndoCurrentLastMatch)}
        onUpdateMatchResult={act('match_result_edited', handleUpdateCurrentMatchResult)}
        onFinishSession={handleFinishSession}
        onRenameSession={act('session_renamed', (newName) =>
          upd((s) => renameSession(s, newName)))}
        onOpenTransfer={openTransferModal}
        onGoHome={handleLeaveSession}
      />
    );
  } else {
    mainContent = (
      <HomePage
        runningSessions={runningSessions}
        archiveCount={archive.length}
        onOpenSession={handleSwitchSession}
        onDiscardSession={handleDiscardRunningSession}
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
        currentSession={
          viewingArchivedSession ?? (screen === 'session' ? session : null)
        }
        runningSessions={runningSessions}
        archive={archive}
        pendingImport={transferModal.pendingImport}
        onClose={closeTransferModal}
        onImportSessionAsRunning={handleImportSessionAsRunning}
        onImportSessionToArchive={handleImportSessionToArchive}
        onImportBackup={handleImportBackup}
        onViewArchivedSession={(s) => setViewingArchivedId(s.id)}
        onDeleteArchivedSession={handleDeleteArchivedSession}
      />
    </>
  );
}

export default App;
