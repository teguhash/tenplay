import type { Session } from '../types';
import { normalizeSession } from './storage';

export const EXPORT_FORMAT_TAG = 'tenplay-export';
export const EXPORT_FORMAT_VERSION = 1;
export const IMPORT_HASH_PREFIX = '#import=';

export type TenplayExportPayload =
  | {
      format: typeof EXPORT_FORMAT_TAG;
      version: typeof EXPORT_FORMAT_VERSION;
      exportedAt: number;
      kind: 'session';
      session: Session;
    }
  | {
      format: typeof EXPORT_FORMAT_TAG;
      version: typeof EXPORT_FORMAT_VERSION;
      exportedAt: number;
      kind: 'backup';
      /** Kept for older app versions that only know one running session. */
      currentSession: Session | null;
      /** Every running session at export time (newer exports only). */
      runningSessions: Session[];
      archive: Session[];
    };

export type ParseImportResult =
  | { ok: true; payload: TenplayExportPayload }
  | { ok: false; error: string };

export function serializeSessionExport(
  session: Session,
  now: number = Date.now(),
): string {
  const payload: TenplayExportPayload = {
    format: EXPORT_FORMAT_TAG,
    version: EXPORT_FORMAT_VERSION,
    exportedAt: now,
    kind: 'session',
    session,
  };
  return JSON.stringify(payload, null, 2);
}

export function serializeBackupExport(
  runningSessions: Session[],
  archive: Session[],
  now: number = Date.now(),
): string {
  const payload: TenplayExportPayload = {
    format: EXPORT_FORMAT_TAG,
    version: EXPORT_FORMAT_VERSION,
    exportedAt: now,
    kind: 'backup',
    currentSession: runningSessions[0] ?? null,
    runningSessions,
    archive,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportJson(rawText: string): ParseImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Import file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Invalid JSON format. Please select a valid Tenplay export file.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Unsupported file contents.' };
  }

  const record = parsed as Record<string, unknown>;

  // Wrapped Tenplay export payload
  if (record.format === EXPORT_FORMAT_TAG) {
    if (record.kind === 'session') {
      const session = normalizeSession(record.session);
      if (!session) {
        return { ok: false, error: 'Session data inside export file is invalid or corrupted.' };
      }
      return {
        ok: true,
        payload: {
          format: EXPORT_FORMAT_TAG,
          version: EXPORT_FORMAT_VERSION,
          exportedAt:
            typeof record.exportedAt === 'number'
              ? record.exportedAt
              : Date.now(),
          kind: 'session',
          session,
        },
      };
    }

    if (record.kind === 'backup') {
      const currentSession = record.currentSession
        ? normalizeSession(record.currentSession)
        : null;
      const rawArchive = Array.isArray(record.archive) ? record.archive : [];
      const archive = rawArchive
        .map((item) => normalizeSession(item))
        .filter((item): item is Session => item !== null);
      const runningSessions = Array.isArray(record.runningSessions)
        ? record.runningSessions
            .map((item) => normalizeSession(item))
            .filter((item): item is Session => item !== null)
        : currentSession
          ? [currentSession]
          : [];

      if (runningSessions.length === 0 && archive.length === 0) {
        return { ok: false, error: 'Backup file contains no valid sessions.' };
      }

      return {
        ok: true,
        payload: {
          format: EXPORT_FORMAT_TAG,
          version: EXPORT_FORMAT_VERSION,
          exportedAt:
            typeof record.exportedAt === 'number'
              ? record.exportedAt
              : Date.now(),
          kind: 'backup',
          currentSession: runningSessions[0] ?? null,
          runningSessions,
          archive,
        },
      };
    }

    return { ok: false, error: 'Unrecognized Tenplay export kind.' };
  }

  // Bare session fallback (e.g., directly copied session object)
  const bareSession = normalizeSession(parsed);
  if (bareSession) {
    return {
      ok: true,
      payload: {
        format: EXPORT_FORMAT_TAG,
        version: EXPORT_FORMAT_VERSION,
        exportedAt: Date.now(),
        kind: 'session',
        session: bareSession,
      },
    };
  }

  return {
    ok: false,
    error: 'This JSON file is not a valid Tenplay session or backup.',
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeSessionToShareHash(session: Session): string {
  const json = JSON.stringify({
    format: EXPORT_FORMAT_TAG,
    version: EXPORT_FORMAT_VERSION,
    exportedAt: Date.now(),
    kind: 'session',
    session,
  });
  const bytes = new TextEncoder().encode(json);
  return `${IMPORT_HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function buildSessionShareUrl(session: Session, baseUrl: string): string {
  const cleanBase = baseUrl.split('#')[0];
  return `${cleanBase}${encodeSessionToShareHash(session)}`;
}

export function decodeSessionFromShareHash(hash: string): Session | null {
  if (!hash || !hash.startsWith(IMPORT_HASH_PREFIX)) return null;
  const encoded = hash.slice(IMPORT_HASH_PREFIX.length).trim();
  if (!encoded) return null;

  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const result = parseImportJson(json);
    if (!result.ok || result.payload.kind !== 'session') return null;
    return result.payload.session;
  } catch {
    return null;
  }
}

export function slugifySessionName(name?: string): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function formatExportFilename(
  prefix: string,
  timestamp: number = Date.now(),
  sessionName?: string,
): string {
  const d = new Date(timestamp);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const slug = slugifySessionName(sessionName);
  return slug
    ? `${prefix}-${slug}-${yyyy}-${mm}-${dd}.json`
    : `${prefix}-${yyyy}-${mm}-${dd}.json`;
}

export function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
