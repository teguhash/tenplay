import type { Session } from '../types';
import { SESSION_SCHEMA_VERSION } from './session';

const STORAGE_KEY = 'tenplay.session.v1';

export function loadSession(): Session | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (
      !parsed ||
      parsed.version !== SESSION_SCHEMA_VERSION ||
      !Array.isArray(parsed.players) ||
      !Array.isArray(parsed.courts) ||
      !Array.isArray(parsed.matchHistory)
    ) {
      return null;
    }

    // Backwards-compatible hydration for new fields
    return {
      ...(parsed as Session),
      status: parsed.status === 'finished' ? 'finished' : 'active',
      autoAssignNext:
        typeof parsed.autoAssignNext === 'boolean'
          ? parsed.autoAssignNext
          : true,
      scheduleSeed:
        typeof parsed.scheduleSeed === 'number' ? parsed.scheduleSeed : 1001,
    };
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
