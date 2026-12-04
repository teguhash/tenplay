import { DurableObject } from 'cloudflare:workers';
import {
  buildCorsHeaders,
  DEFAULT_FAILED_AUTH_LIMIT,
  DEFAULT_FAILED_AUTH_WINDOW_MS,
  DEFAULT_WRITE_LIMIT,
  DEFAULT_WRITE_WINDOW_MS,
  extractBearerSecret,
  hashSecret,
  isOriginAllowed,
  MAX_PAYLOAD_BYTES,
  parseSharePath,
  resolveMaxViewers,
  resolveOriginPolicy,
  ROOM_TTL_MS,
  SlidingWindowRateLimiter,
  timingSafeEqualHex,
  type OriginPolicy,
} from './security';

export interface Env {
  SESSION_ROOMS: DurableObjectNamespace<SessionRoom>;
  ALLOWED_ORIGINS?: string;
  ALLOW_LOCALHOST_ORIGINS?: string;
  MAX_VIEWERS_PER_ROOM?: string;
}

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function checkBrowserOrigin(
  request: Request,
  policy: OriginPolicy,
): { ok: true; corsHeaders: Record<string, string> } | { ok: false; response: Response } {
  const origin = request.headers.get('Origin');
  const corsHeaders = buildCorsHeaders(origin, policy);
  if (origin && !isOriginAllowed(origin, policy)) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Origin not allowed.' }, 403, corsHeaders),
    };
  }
  return { ok: true, corsHeaders };
}

interface StoredRoomRow {
  id: number;
  share_id: string;
  secret_hash: string;
  session_json: string;
  updated_at: number;
  revision: number;
}

export class SessionRoom extends DurableObject<Env> {
  private sql: SqlStorage;
  private writeLimiter = new SlidingWindowRateLimiter(
    DEFAULT_WRITE_LIMIT,
    DEFAULT_WRITE_WINDOW_MS,
  );
  private failedAuthLimiter = new SlidingWindowRateLimiter(
    DEFAULT_FAILED_AUTH_LIMIT,
    DEFAULT_FAILED_AUTH_WINDOW_MS,
  );

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        share_id TEXT NOT NULL,
        secret_hash TEXT NOT NULL,
        session_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        revision INTEGER NOT NULL
      )
    `);
  }

  private loadRow(): StoredRoomRow | null {
    const cursor = this.sql.exec(
      `SELECT id, share_id, secret_hash, session_json, updated_at, revision
       FROM room_state WHERE id = 1`,
    );
    const rows = cursor.toArray();
    if (rows.length === 0) return null;
    const row = rows[0] as Record<string, unknown>;
    return {
      id: Number(row.id),
      share_id: String(row.share_id),
      secret_hash: String(row.secret_hash),
      session_json: String(row.session_json),
      updated_at: Number(row.updated_at),
      revision: Number(row.revision),
    };
  }

  private getViewerCount(excludeWs?: WebSocket): number {
    const sockets = this.ctx.getWebSockets();
    if (!excludeWs) return sockets.length;
    return sockets.filter((s) => s !== excludeWs).length;
  }

  private buildSnapshotPayload(row: StoredRoomRow): string {
    return JSON.stringify({
      type: 'snapshot',
      shareId: row.share_id,
      updatedAt: row.updated_at,
      revision: row.revision,
      viewers: this.getViewerCount(),
      session: JSON.parse(row.session_json),
    });
  }

  private broadcast(payload: string, excludeWs?: WebSocket): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      try {
        ws.send(payload);
      } catch {
        try {
          ws.close(1011, 'Send failed');
        } catch {
          // Ignore close errors
        }
      }
    }
  }

  private broadcastViewers(excludeWs?: WebSocket): void {
    const payload = JSON.stringify({
      type: 'viewers',
      viewers: this.getViewerCount(excludeWs),
    });
    this.broadcast(payload, excludeWs);
  }

  private async closeAllSockets(reason: 'stopped' | 'expired'): Promise<void> {
    const endPayload = JSON.stringify({ type: 'ended', reason });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(endPayload);
      } catch {
        // Ignore send errors
      }
      try {
        ws.close(1000, reason);
      } catch {
        // Ignore close errors
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const policy = resolveOriginPolicy(this.env);
    const corsHeaders = buildCorsHeaders(request.headers.get('Origin'), policy);
    const url = new URL(request.url);
    const route = parseSharePath(url.pathname);

    if (route.kind === 'ws') {
      const originCheck = checkBrowserOrigin(request, policy);
      if (!originCheck.ok) return originCheck.response;

      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return jsonResponse({ error: 'Expected WebSocket upgrade' }, 426, corsHeaders);
      }

      const maxViewers = resolveMaxViewers(this.env.MAX_VIEWERS_PER_ROOM);
      if (this.getViewerCount() >= maxViewers) {
        return jsonResponse(
          { error: 'Room has reached the maximum number of live viewers.' },
          429,
          corsHeaders,
          { 'Retry-After': '30' },
        );
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);

      const row = this.loadRow();
      if (row) {
        server.send(this.buildSnapshotPayload(row));
        this.broadcastViewers();
      } else {
        server.send(JSON.stringify({ type: 'ended', reason: 'not_found' }));
        server.close(1000, 'not_found');
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    if (route.kind !== 'session') {
      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    }

    if (request.method === 'GET') {
      const row = this.loadRow();
      if (!row) {
        return jsonResponse(
          { error: 'Shared session not found or expired.' },
          404,
          corsHeaders,
        );
      }
      return jsonResponse(
        {
          shareId: row.share_id,
          updatedAt: row.updated_at,
          revision: row.revision,
          viewers: this.getViewerCount(),
          session: JSON.parse(row.session_json),
        },
        200,
        corsHeaders,
      );
    }

    if (request.method === 'PUT') {
      const originCheck = checkBrowserOrigin(request, policy);
      if (!originCheck.ok) return originCheck.response;

      const secret = extractBearerSecret(request);
      if (!secret) {
        const failed = this.failedAuthLimiter.consume();
        if (!failed.allowed) {
          return jsonResponse(
            { error: 'Too many invalid authentication attempts.' },
            429,
            corsHeaders,
            { 'Retry-After': String(failed.retryAfterSeconds) },
          );
        }
        return jsonResponse(
          { error: 'Missing or invalid write secret.' },
          401,
          corsHeaders,
        );
      }

      const rawBody = await request.text();
      const byteLength = new TextEncoder().encode(rawBody).byteLength;
      if (byteLength > MAX_PAYLOAD_BYTES) {
        return jsonResponse(
          { error: 'Session payload exceeds size limit.' },
          413,
          corsHeaders,
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return jsonResponse({ error: 'Invalid JSON payload.' }, 400, corsHeaders);
      }

      const session =
        parsed && typeof parsed === 'object' && 'session' in parsed
          ? (parsed as { session: unknown }).session
          : null;
      if (!session || typeof session !== 'object') {
        return jsonResponse({ error: 'Missing session object.' }, 400, corsHeaders);
      }

      const secretHash = await hashSecret(secret);
      const existing = this.loadRow();
      const now = Date.now();

      if (existing && !timingSafeEqualHex(existing.secret_hash, secretHash)) {
        const failed = this.failedAuthLimiter.consume(now);
        if (!failed.allowed) {
          return jsonResponse(
            { error: 'Too many invalid authentication attempts.' },
            429,
            corsHeaders,
            { 'Retry-After': String(failed.retryAfterSeconds) },
          );
        }
        return jsonResponse({ error: 'Write secret mismatch.' }, 403, corsHeaders);
      }

      const rate = this.writeLimiter.consume(now);
      if (!rate.allowed) {
        return jsonResponse(
          { error: 'Too many updates. Please wait a moment and try again.' },
          429,
          corsHeaders,
          { 'Retry-After': String(rate.retryAfterSeconds) },
        );
      }

      const nextRevision = existing ? existing.revision + 1 : 1;
      const sessionJson = JSON.stringify(session);

      this.sql.exec(
        `INSERT INTO room_state (id, share_id, secret_hash, session_json, updated_at, revision)
         VALUES (1, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           share_id = excluded.share_id,
           session_json = excluded.session_json,
           updated_at = excluded.updated_at,
           revision = excluded.revision`,
        route.shareId,
        existing ? existing.secret_hash : secretHash,
        sessionJson,
        now,
        nextRevision,
      );

      await this.ctx.storage.setAlarm(now + ROOM_TTL_MS);

      const updatedRow: StoredRoomRow = {
        id: 1,
        share_id: route.shareId,
        secret_hash: existing ? existing.secret_hash : secretHash,
        session_json: sessionJson,
        updated_at: now,
        revision: nextRevision,
      };

      this.broadcast(this.buildSnapshotPayload(updatedRow));

      return jsonResponse(
        {
          ok: true,
          shareId: route.shareId,
          updatedAt: now,
          revision: nextRevision,
          viewers: this.getViewerCount(),
        },
        200,
        corsHeaders,
      );
    }

    if (request.method === 'DELETE') {
      const originCheck = checkBrowserOrigin(request, policy);
      if (!originCheck.ok) return originCheck.response;

      const secret = extractBearerSecret(request);
      if (!secret) {
        const failed = this.failedAuthLimiter.consume();
        if (!failed.allowed) {
          return jsonResponse(
            { error: 'Too many invalid authentication attempts.' },
            429,
            corsHeaders,
            { 'Retry-After': String(failed.retryAfterSeconds) },
          );
        }
        return jsonResponse(
          { error: 'Missing or invalid write secret.' },
          401,
          corsHeaders,
        );
      }

      const existing = this.loadRow();
      if (!existing) {
        return jsonResponse({ ok: true, deleted: false }, 200, corsHeaders);
      }

      const secretHash = await hashSecret(secret);
      if (!timingSafeEqualHex(existing.secret_hash, secretHash)) {
        const failed = this.failedAuthLimiter.consume();
        if (!failed.allowed) {
          return jsonResponse(
            { error: 'Too many invalid authentication attempts.' },
            429,
            corsHeaders,
            { 'Retry-After': String(failed.retryAfterSeconds) },
          );
        }
        return jsonResponse({ error: 'Write secret mismatch.' }, 403, corsHeaders);
      }

      await this.closeAllSockets('stopped');
      this.sql.exec('DELETE FROM room_state WHERE id = 1');
      await this.ctx.storage.deleteAlarm();

      return jsonResponse({ ok: true, deleted: true }, 200, corsHeaders);
    }

    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === 'string' && message === 'ping') {
      try {
        ws.send('pong');
      } catch {
        // Ignore send errors
      }
    }
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // Ignore already-closed socket errors
    }
    this.broadcastViewers(ws);
  }

  webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, 'WebSocket error');
    } catch {
      // Ignore close errors
    }
    this.broadcastViewers(ws);
  }

  async alarm(): Promise<void> {
    await this.closeAllSockets('expired');
    this.sql.exec('DELETE FROM room_state WHERE id = 1');
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const policy = resolveOriginPolicy(env);
    const origin = request.headers.get('Origin');
    const corsHeaders = buildCorsHeaders(origin, policy);

    if (request.method === 'OPTIONS') {
      if (origin && !isOriginAllowed(origin, policy)) {
        return jsonResponse({ error: 'Origin not allowed.' }, 403, corsHeaders);
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const route = parseSharePath(url.pathname);

    if (route.kind === 'health') {
      return jsonResponse({ ok: true, service: 'tenplay-live' }, 200, corsHeaders);
    }

    if (route.kind === 'not_found') {
      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    }

    // Fail closed at the edge before waking a Durable Object for disallowed browser origins
    if (
      (request.method === 'PUT' ||
        request.method === 'DELETE' ||
        route.kind === 'ws') &&
      origin &&
      !isOriginAllowed(origin, policy)
    ) {
      return jsonResponse({ error: 'Origin not allowed.' }, 403, corsHeaders);
    }

    const id = env.SESSION_ROOMS.idFromName(route.shareId);
    const stub = env.SESSION_ROOMS.get(id);
    return stub.fetch(request);
  },
};
