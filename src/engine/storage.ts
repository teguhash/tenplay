import type { Club, FixedPair, Player, Session, SessionType } from '../types';
import { SESSION_SCHEMA_VERSION } from './session';

const LEGACY_SESSION_KEY = 'tenplay.session.v1';
const SESSIONS_KEY = 'tenplay.sessions.v2';
const LAST_SESSION_KEY = 'tenplay.lastSessionId';
const ARCHIVE_KEY = 'tenplay.archive.v1';
const PLAYERS_KEY = 'tenplay.players.v1';
const MAX_ARCHIVED_SESSIONS = 50;
const MAX_KNOWN_PLAYERS = 200;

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

  const rawClubs = Array.isArray(parsed.clubs)
    ? parsed.clubs
        .filter(
          (c): c is Club =>
            Boolean(c) &&
            typeof c === 'object' &&
            typeof c.id === 'string' &&
            c.id.trim().length > 0 &&
            typeof c.name === 'string',
        )
        .slice(0, 2)
        .map((c, idx) => ({
          id: c.id.trim(),
          name: c.name.trim() || (idx === 0 ? 'Club A' : 'Club B'),
        }))
    : [];

  const sessionType: SessionType =
    parsed.sessionType === 'sparring' && rawClubs.length === 2
      ? 'sparring'
      : 'regular';
  const clubs = sessionType === 'sparring' ? rawClubs : undefined;
  const validClubIds = clubs ? new Set(clubs.map((c) => c.id)) : null;

  const normalizedPlayers: Player[] = parsed.players.map((p) => {
    if (!clubs || !validClubIds) {
      return p;
    }
    const clubId =
      typeof p.clubId === 'string' && validClubIds.has(p.clubId)
        ? p.clubId
        : clubs[0].id;
    return { ...p, clubId };
  });

  const playerClubMap = new Map(normalizedPlayers.map((p) => [p.id, p.clubId]));
  const rawPairs = Array.isArray(parsed.pairs) ? parsed.pairs : [];
  const normalizedPairs: FixedPair[] = rawPairs.map((pair) => {
    if (!clubs || !validClubIds) {
      return pair;
    }
    const c0 = playerClubMap.get(pair.playerIds[0]);
    const c1 = playerClubMap.get(pair.playerIds[1]);
    const inferredClubId =
      typeof pair.clubId === 'string' && validClubIds.has(pair.clubId)
        ? pair.clubId
        : c0 && c0 === c1
          ? c0
          : c0;
    return inferredClubId ? { ...pair, clubId: inferredClubId } : pair;
  });

  return {
    ...(parsed as Session),
    version: SESSION_SCHEMA_VERSION,
    sessionType,
    ...(clubs ? { clubs } : { clubs: undefined }),
    name:
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : undefined,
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
    players: normalizedPlayers,
    pairs: normalizedPairs,
    pausedMatches: Array.isArray(parsed.pausedMatches)
      ? parsed.pausedMatches
      : [],
  };
}

function readJson(key: string): unknown {
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  return JSON.parse(raw);
}

/**
 * Loads every session that is still open (running, or finished but not yet
 * left). On first load after upgrading, the single legacy session stored
 * under `tenplay.session.v1` is moved into the multi-session store.
 */
export function loadSessions(): Session[] {
  let sessions: Session[] = [];
  try {
    const parsed = readJson(SESSIONS_KEY);
    if (Array.isArray(parsed)) {
      sessions = parsed
        .map((item) => normalizeSession(item))
        .filter((item): item is Session => item !== null);
    }
  } catch {
    sessions = [];
  }

  try {
    const legacyRaw = window.localStorage.getItem(LEGACY_SESSION_KEY);
    if (legacyRaw !== null) {
      let legacy: Session | null = null;
      try {
        legacy = normalizeSession(JSON.parse(legacyRaw));
      } catch {
        legacy = null;
      }
      if (legacy && !sessions.some((s) => s.id === legacy.id)) {
        sessions = [...sessions, legacy];
        if (loadLastSessionId() === null) {
          saveLastSessionId(legacy.id);
        }
      }
      // Only drop the legacy key once the migrated data is safely written.
      if (saveSessions(sessions)) {
        window.localStorage.removeItem(LEGACY_SESSION_KEY);
      }
    }
  } catch {
    // Ignore storage access errors; the legacy key is kept for a later retry
  }

  return dedupeSessionsById(sessions);
}

/** Persists open sessions. Returns false when the write failed (e.g. quota). */
export function saveSessions(sessions: Session[]): boolean {
  try {
    window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
    return true;
  } catch {
    return false;
  }
}

export function loadLastSessionId(): string | null {
  try {
    const id = window.localStorage.getItem(LAST_SESSION_KEY);
    return id && id.trim() ? id : null;
  } catch {
    return null;
  }
}

export function saveLastSessionId(id: string | null): void {
  try {
    if (id === null) {
      window.localStorage.removeItem(LAST_SESSION_KEY);
    } else {
      window.localStorage.setItem(LAST_SESSION_KEY, id);
    }
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}

function dedupeSessionsById(sessions: Session[]): Session[] {
  const seen = new Set<string>();
  return sessions.filter((s) => {
    if (seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
}

/** Adds a session to the open list, replacing any existing one with the same id. */
export function upsertSession(sessions: Session[], session: Session): Session[] {
  const idx = sessions.findIndex((s) => s.id === session.id);
  if (idx === -1) return [...sessions, session];
  const next = [...sessions];
  next[idx] = session;
  return next;
}

export function removeSession(sessions: Session[], sessionId: string): Session[] {
  return sessions.filter((s) => s.id !== sessionId);
}

/** Sessions still being played, most recently started first. */
export function getRunningSessions(sessions: Session[]): Session[] {
  return sessions
    .filter((s) => s.status === 'active')
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Decides which session (if any) to open when the app starts:
 * Home when several sessions are running, otherwise straight into the
 * last opened session (or the only running one).
 */
export function pickInitialSessionId(
  sessions: Session[],
  lastSessionId: string | null,
): string | null {
  const running = getRunningSessions(sessions);
  if (running.length > 1) return null;
  const last = lastSessionId
    ? sessions.find((s) => s.id === lastSessionId)
    : undefined;
  if (last) return last.id;
  return running[0]?.id ?? null;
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

export function loadKnownPlayers(): string[] {
  try {
    const raw = window.localStorage.getItem(PLAYERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  } catch {
    return [];
  }
}

export function saveKnownPlayers(names: string[]): void {
  try {
    window.localStorage.setItem(
      PLAYERS_KEY,
      JSON.stringify(names.slice(0, MAX_KNOWN_PLAYERS)),
    );
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}

/**
 * Merges newly used player names to the front of the known-players list
 * (case-insensitive deduplication, preserving latest casing).
 */
export function rememberPlayerNames(
  existing: string[],
  newNames: string[],
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of [...newNames, ...existing]) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= MAX_KNOWN_PLAYERS) break;
  }

  return result;
}

/**
 * Combines saved known players with players found in archived sessions and
 * any open sessions (deduplicated case-insensitively).
 */
export function collectKnownPlayerNames(
  savedKnown: string[],
  archive: Session[],
  openSessions: Session[] = [],
): string[] {
  const fromSessions: string[] = [];
  for (const s of openSessions) {
    for (const p of s.players) fromSessions.push(p.name);
  }
  for (const s of archive) {
    for (const p of s.players) fromSessions.push(p.name);
  }
  return rememberPlayerNames(fromSessions, savedKnown);
}

/**
 * Filters known player names for autocomplete suggestions while typing,
 * excluding names already present in the current roster.
 * Prefix matches are ranked ahead of substring matches.
 */
export function filterPlayerSuggestions(
  knownNames: string[],
  query: string,
  excludeNames: string[],
  limit = 6,
): string[] {
  const excluded = new Set(
    excludeNames.map((n) => n.trim().toLowerCase()).filter(Boolean),
  );
  const q = query.trim().toLowerCase();

  const available = knownNames.filter(
    (name) => !excluded.has(name.toLowerCase()),
  );

  if (!q) {
    return available.slice(0, limit);
  }

  const prefix: string[] = [];
  const contains: string[] = [];

  for (const name of available) {
    const lower = name.toLowerCase();
    if (lower === q) continue;
    if (lower.startsWith(q)) {
      prefix.push(name);
    } else if (lower.includes(q)) {
      contains.push(name);
    }
  }

  return [...prefix, ...contains].slice(0, limit);
}
