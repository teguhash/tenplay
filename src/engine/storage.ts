import type { Session } from '../types';
import { SESSION_SCHEMA_VERSION } from './session';

const STORAGE_KEY = 'tenplay.session.v1';
const ARCHIVE_KEY = 'tenplay.archive.v1';
const MAX_ARCHIVED_SESSIONS = 50;

export function normalizeSession(raw: unknown): Session | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<Session>;

  if (
    typeof parsed.id !== 'string' ||
    !parsed.id.trim() ||
    (parsed.mode !== 'singles' && parsed.mode !== 'doubles') ||
    (parsed.partnerMode !== 'fixed' && parsed.partnerMode !== 'random') ||
    (parsed.courtFlow !== 'independent' && parsed.courtFlow !== 'synchronized') ||
    !Array.isArray(parsed.players) ||
    !Array.isArray(parsed.courts) ||
    !Array.isArray(parsed.matchHistory)
  ) {
    return null;
  }

  // Ensure every player has required fields
  const validPlayers = parsed.players.every(
    (p) =>
      p &&
      typeof p === 'object' &&
      typeof p.id === 'string' &&
      typeof p.name === 'string',
  );
  const validCourts = parsed.courts.every(
    (c) =>
      c &&
      typeof c === 'object' &&
      typeof c.id === 'string' &&
      typeof c.name === 'string',
  );
  if (!validPlayers || !validCourts || parsed.courts.length === 0) {
    return null;
  }

  return {
    ...(parsed as Session),
    version: SESSION_SCHEMA_VERSION,
    createdAt:
      typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    status: parsed.status === 'finished' ? 'finished' : 'active',
    autoAssignNext:
      typeof parsed.autoAssignNext === 'boolean'
        ? parsed.autoAssignNext
        : true,
    scheduleSeed:
      typeof parsed.scheduleSeed === 'number' ? parsed.scheduleSeed : 1001,
    currentRound:
      typeof parsed.currentRound === 'number' ? parsed.currentRound : 0,
    pairs: Array.isArray(parsed.pairs) ? parsed.pairs : [],
  };
}

export function loadSession(): Session | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizeSession(parsed);
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  try {
    if (session === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}

function sessionTimestamp(session: Session): number {
  return session.finishedAt ?? session.createdAt;
}

export function loadArchive(): Session[] {
  try {
    const raw = window.localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid = parsed
      .map((item) => normalizeSession(item))
      .filter((item): item is Session => item !== null);

    valid.sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a));
    return valid;
  } catch {
    return [];
  }
}

export function saveArchive(sessions: Session[]): void {
  try {
    const capped = [...sessions]
      .sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a))
      .slice(0, MAX_ARCHIVED_SESSIONS);
    window.localStorage.setItem(ARCHIVE_KEY, JSON.stringify(capped));
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}

export function upsertArchivedSession(
  archive: Session[],
  session: Session,
): Session[] {
  const archivedCopy: Session = {
    ...session,
    status: 'finished',
    finishedAt: session.finishedAt ?? Date.now(),
    courts: session.courts.map((c) => ({
      ...c,
      currentMatch: null,
      completedRoundNumber: undefined,
    })),
  };

  const withoutExisting = archive.filter((item) => item.id !== archivedCopy.id);
  const next = [archivedCopy, ...withoutExisting].sort(
    (a, b) => sessionTimestamp(b) - sessionTimestamp(a),
  );
  return next.slice(0, MAX_ARCHIVED_SESSIONS);
}

export function removeArchivedSession(
  archive: Session[],
  sessionId: string,
): Session[] {
  return archive.filter((item) => item.id !== sessionId);
}

export function mergeArchivedSessions(
  existing: Session[],
  incoming: Session[],
): { merged: Session[]; addedCount: number; updatedCount: number } {
  const byId = new Map(existing.map((s) => [s.id, s]));
  let addedCount = 0;
  let updatedCount = 0;

  for (const item of incoming) {
    const normalized = normalizeSession(item);
    if (!normalized) continue;
    const prev = byId.get(normalized.id);
    if (!prev) {
      byId.set(normalized.id, normalized);
      addedCount += 1;
    } else if (
      normalized.matchHistory.length > prev.matchHistory.length ||
      sessionTimestamp(normalized) > sessionTimestamp(prev)
    ) {
      byId.set(normalized.id, normalized);
      updatedCount += 1;
    }
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a))
    .slice(0, MAX_ARCHIVED_SESSIONS);

  return { merged, addedCount, updatedCount };
}
