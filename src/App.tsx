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
    rememberNames(created.players.map((p) => p.name));
    setSession(created);
    setViewingArchivedId(null);
    setScreen('session');
  };

  const handleFinishSession = () => {
    if (!session) return;
    const finished = finishSession(session);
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

  const handleAddPlayer = (name: string) => {
    rememberNames([name]);
    setSession((s) => (s ? addPlayer(s, name) : s));
  };

  const handleAddFixedPair = (a: string, b: string) => {
    rememberNames([a, b]);
    setSession((s) => (s ? addFixedPair(s, a, b) : s));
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
    rememberNames(imported.players.map((p) => p.name));
    setArchive((prev) => upsertArchivedSession(prev, imported));
  };

  const handleImportBackup = (
    backupCurrent: Session | null,
    backupArchive: Session[],
    replaceCurrent: boolean,
  ) => {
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
        onUndoLastMatch={() =>
          handleUndoArchivedLastMatch(viewingArchivedSession.id)
        }
        onUpdateMatchResult={(matchId, result) =>
          handleUpdateArchivedMatchResult(
            viewingArchivedSession.id,
            matchId,
            result,
          )
        }
        onCompletePausedMatch={(pmId) =>
          handleCompleteArchivedPausedMatch(viewingArchivedSession.id, pmId)
        }
        onDiscardPausedMatch={(pmId) =>
          handleDiscardArchivedPausedMatch(viewingArchivedSession.id, pmId)
        }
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
        onUndoLastMatch={handleUndoCurrentLastMatch}
        onUpdateMatchResult={handleUpdateCurrentMatchResult}
        onCompletePausedMatch={handleCompleteCurrentPausedMatch}
        onDiscardPausedMatch={handleDiscardCurrentPausedMatch}
      />
    );
  } else if (screen === 'session' && session) {
    mainContent = (
      <SessionView
        session={session}
        knownPlayerNames={knownPlayerNames}
        onAddPlayer={handleAddPlayer}
        onAddFixedPair={handleAddFixedPair}
        onPairPlayers={(idA, idB) =>
          setSession((s) => (s ? pairPlayers(s, idA, idB) : s))
        }
        onUnpairPlayers={(pairId) =>
          setSession((s) => (s ? unpairPlayers(s, pairId) : s))
        }
        onTogglePlayerStatus={(playerId) =>
          setSession((s) => (s ? togglePlayerStatus(s, playerId) : s))
        }
        onRemovePlayer={(playerId) =>
          setSession((s) => (s ? removePlayer(s, playerId) : s))
        }
        onAddCourt={() => setSession((s) => (s ? addCourt(s) : s))}
        onRemoveCourt={(courtId) =>
          setSession((s) => (s ? removeCourt(s, courtId) : s))
        }
        onRenameCourt={(courtId, name) =>
          setSession((s) => (s ? renameCourt(s, courtId, name) : s))
        }
        onSetCourtFlow={(flow) =>
          setSession((s) => (s ? setCourtFlow(s, flow) : s))
        }
        onSetAutoAssignNext={(enabled) =>
          setSession((s) => (s ? setAutoAssignNext(s, enabled) : s))
        }
        onReshuffleUpcoming={() =>
          setSession((s) => (s ? reshuffleUpcoming(s) : s))
        }
        onAssignCourt={(courtId) =>
          setSession((s) => (s ? assignCourt(s, courtId) : s))
        }
        onAssignAllOpen={() =>
          setSession((s) => (s ? assignAllOpenCourts(s) : s))
        }
        onStartNextRound={() => setSession((s) => (s ? startNextRound(s) : s))}
        onRerollCourt={(courtId) =>
          setSession((s) => (s ? rerollCourt(s, courtId) : s))
        }
        onSwapPlayer={(courtId, outId, inId) =>
          setSession((s) => (s ? swapPlayerInMatch(s, courtId, outId, inId) : s))
        }
        onCancelCourt={(courtId) =>
          setSession((s) => (s ? cancelCourtMatch(s, courtId) : s))
        }
        onPauseMatch={(courtId) =>
          setSession((s) => (s ? pauseCourtMatch(s, courtId) : s))
        }
        onResumePausedMatch={(pmId) =>
          setSession((s) => (s ? resumePausedMatch(s, pmId) : s))
        }
        onCompletePausedMatch={handleCompleteCurrentPausedMatch}
        onDiscardPausedMatch={handleDiscardCurrentPausedMatch}
        onUpdateLiveScore={(courtId, updater) =>
          setSession((s) => (s ? updateCourtLiveScore(s, courtId, updater) : s))
        }
        onCompleteMatch={(courtId, result) =>
          setSession((s) => (s ? completeMatch(s, courtId, result) : s))
        }
        onUndoLastMatch={handleUndoCurrentLastMatch}
        onUpdateMatchResult={handleUpdateCurrentMatchResult}
        onFinishSession={handleFinishSession}
        onRenameSession={(newName) =>
          setSession((s) => (s ? renameSession(s, newName) : s))
        }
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
