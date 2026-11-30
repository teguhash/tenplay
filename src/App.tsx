import { useEffect, useState } from 'react';
import type { MatchScore, MatchWinner, Session, SetupConfig } from './types';
import {
  addCourt,
  addFixedPair,
  addPlayer,
  assignAllOpenCourts,
  assignCourt,
  cancelCourtMatch,
  completeMatch,
  createSession,
  finishSession,
  pairPlayers,
  removeCourt,
  removePlayer,
  renameCourt,
  reopenSession,
  rerollCourt,
  reshuffleUpcoming,
  setAutoAssignNext,
  setCourtFlow,
  startNextRound,
  swapPlayerInMatch,
  togglePlayerStatus,
  undoLastMatch,
  unpairPlayers,
  updateMatchResult,
} from './engine/session';
import {
  loadArchive,
  loadSession,
  mergeArchivedSessions,
  removeArchivedSession,
  saveArchive,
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
import { SetupScreen } from './components/SetupScreen';
import { SessionView } from './components/SessionView';
import { SessionResultsView } from './components/SessionResultsView';
import { DataTransferModal } from './components/DataTransferModal';

export function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [archive, setArchive] = useState<Session[]>(() => loadArchive());
  const [viewingArchivedId, setViewingArchivedId] = useState<string | null>(
    null,
  );
  const [carryoverPlayers, setCarryoverPlayers] = useState<string[]>([]);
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

  const openTransferModal = (tab: 'transfer' | 'past' = 'transfer') => {
    setTransferModal({ open: true, tab, pendingImport: null });
  };

  const closeTransferModal = () => {
    setTransferModal((prev) => ({ ...prev, open: false, pendingImport: null }));
  };

  const handleStartSession = (config: SetupConfig) => {
    const created = createSession(config, { autoAssign: true });
    setSession(created);
    setViewingArchivedId(null);
    setCarryoverPlayers([]);
  };

  const handleFinishSession = () => {
    if (!session) return;
    const finished = finishSession(session);
    setSession(finished);
    if (finished.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, finished));
    }
  };

  const handleNewSession = (
    keepPlayers: boolean,
    sourcePlayers?: string[],
  ) => {
    // Auto-archive existing session if it has completed matches
    if (session && session.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, session));
    }

    if (sourcePlayers && sourcePlayers.length > 0) {
      setCarryoverPlayers(sourcePlayers);
    } else if (keepPlayers && session) {
      setCarryoverPlayers(session.players.map((p) => p.name));
    } else {
      setCarryoverPlayers([]);
    }
    setViewingArchivedId(null);
    setSession(null);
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

  const handleExportSingleSession = (target: Session) => {
    triggerJsonDownload(
      formatExportFilename(
        'tenplay-session',
        target.finishedAt ?? target.createdAt,
      ),
      serializeSessionExport(target),
    );
  };

  const handleImportSessionAsCurrent = (imported: Session) => {
    if (session && session.id !== imported.id && session.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, session));
    }
    setViewingArchivedId(null);
    setSession(imported);
    if (imported.status === 'finished' && imported.matchHistory.length > 0) {
      setArchive((prev) => upsertArchivedSession(prev, imported));
    }
  };

  const handleImportSessionToArchive = (imported: Session) => {
    setArchive((prev) => upsertArchivedSession(prev, imported));
  };

  const handleImportBackup = (
    backupCurrent: Session | null,
    backupArchive: Session[],
    replaceCurrent: boolean,
  ) => {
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
        onBackOrResume={() => setViewingArchivedId(null)}
        onNewSession={(keepPlayers) =>
          handleNewSession(
            keepPlayers,
            keepPlayers
              ? viewingArchivedSession.players.map((p) => p.name)
              : undefined,
          )
        }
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
      />
    );
  } else if (!session) {
    mainContent = (
      <SetupScreen
        initialPlayers={carryoverPlayers}
        archive={archive}
        onStart={handleStartSession}
        onOpenTransfer={openTransferModal}
        onViewArchivedSession={(s) => setViewingArchivedId(s.id)}
        onExportArchivedSession={handleExportSingleSession}
        onDeleteArchivedSession={handleDeleteArchivedSession}
      />
    );
  } else if (session.status === 'finished') {
    mainContent = (
      <SessionResultsView
        session={session}
        onBackOrResume={() =>
          setSession((s) => (s ? reopenSession(s) : s))
        }
        onNewSession={(keepPlayers) => handleNewSession(keepPlayers)}
        onExportJson={() => handleExportSingleSession(session)}
        onOpenTransfer={openTransferModal}
        onUndoLastMatch={handleUndoCurrentLastMatch}
        onUpdateMatchResult={handleUpdateCurrentMatchResult}
      />
    );
  } else {
    mainContent = (
      <SessionView
        session={session}
        onAddPlayer={(name) => setSession((s) => (s ? addPlayer(s, name) : s))}
        onAddFixedPair={(a, b) =>
          setSession((s) => (s ? addFixedPair(s, a, b) : s))
        }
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
        onCompleteMatch={(courtId, result) =>
          setSession((s) => (s ? completeMatch(s, courtId, result) : s))
        }
        onUndoLastMatch={handleUndoCurrentLastMatch}
        onUpdateMatchResult={handleUpdateCurrentMatchResult}
        onFinishSession={handleFinishSession}
        onOpenTransfer={openTransferModal}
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
        onReusePlayers={(names) => handleNewSession(true, names)}
        onDeleteArchivedSession={handleDeleteArchivedSession}
      />
    </>
  );
}

export default App;
