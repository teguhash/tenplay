import { useEffect, useState } from 'react';
import type { Session, SetupConfig } from './types';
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
import { loadSession, saveSession } from './engine/storage';
import { SetupScreen } from './components/SetupScreen';
import { SessionView } from './components/SessionView';
import { SessionResultsView } from './components/SessionResultsView';

export function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [carryoverPlayers, setCarryoverPlayers] = useState<string[]>([]);

  useEffect(() => {
    saveSession(session);
  }, [session]);

  const handleStartSession = (config: SetupConfig) => {
    const created = createSession(config, { autoAssign: true });
    setSession(created);
    setCarryoverPlayers([]);
  };

  const handleNewSession = (keepPlayers: boolean) => {
    if (keepPlayers && session) {
      setCarryoverPlayers(session.players.map((p) => p.name));
    } else {
      setCarryoverPlayers([]);
    }
    setSession(null);
  };

  if (!session) {
    return (
      <SetupScreen
        initialPlayers={carryoverPlayers}
        onStart={handleStartSession}
      />
    );
  }

  if (session.status === 'finished') {
    return (
      <SessionResultsView
        session={session}
        onReopenSession={() =>
          setSession((s) => (s ? reopenSession(s) : s))
        }
        onNewSession={handleNewSession}
        onUndoLastMatch={() =>
          setSession((s) => (s ? undoLastMatch(s) : s))
        }
        onUpdateMatchResult={(matchId, result) =>
          setSession((s) => (s ? updateMatchResult(s, matchId, result) : s))
        }
      />
    );
  }

  return (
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
      onUndoLastMatch={() => setSession((s) => (s ? undoLastMatch(s) : s))}
      onUpdateMatchResult={(matchId, result) =>
        setSession((s) => (s ? updateMatchResult(s, matchId, result) : s))
      }
      onFinishSession={() =>
        setSession((s) => (s ? finishSession(s) : s))
      }
    />
  );
}

export default App;
