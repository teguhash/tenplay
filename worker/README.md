# Tenplay Live Relay Worker

Tiny Cloudflare Worker + SQLite Durable Object relay that powers real-time read-only spectator links (`https://tenplay.app/#live=<shareId>`) while the main Tenplay app stays hosted statically on GitHub Pages.

## Free-tier fit

Uses Cloudflare Workers **Free Plan** + **SQLite-backed Durable Objects** with WebSocket Hibernation:
- 100,000 requests/day, 100,000 SQL rows written/day, 5M SQL rows read/day, 5 GB storage.
- Never pauses due to inactivity.
- Shared rooms automatically expire and clean themselves up after 48 hours of inactivity via Durable Object Alarms.

## Local development

```bash
cd worker
npm install
npm run dev
```

`npm run dev` passes `--var ALLOW_LOCALHOST_ORIGINS:true`, so local Vite sessions (`http://localhost:5173`, `http://127.0.0.1:5173`) are allowed automatically without editing `wrangler.toml`.

Then run the frontend with:

```bash
VITE_LIVE_SHARE_URL=http://localhost:8787 npm run dev
```

## One-time deployment to Cloudflare

```bash
cd worker
npm install
npx wrangler login
npm run deploy
```

Wrangler prints your worker URL (for example `https://tenplay-live.<your-subdomain>.workers.dev`).

Then enable it in GitHub Pages:
1. Open your GitHub repository → **Settings → Secrets and variables → Actions → Variables**.
2. Create a repository variable named `VITE_LIVE_SHARE_URL` set to your worker URL (no trailing slash).
3. Re-run the **Deploy Tenplay to GitHub Pages** workflow (or push to `main`).

## Security & Configuration

### Origin allowlist (`ALLOWED_ORIGINS`)

The worker does **not** use wildcard `Access-Control-Allow-Origin: *`. Every response includes `Vary: Origin`, echoes `Access-Control-Allow-Origin` only for allowlisted origins, and rejects disallowed browser `Origin` headers with `403` on `OPTIONS`, `PUT`, `DELETE`, and WebSocket upgrades (`/sessions/:shareId/ws`).

Configure allowed origins in [`wrangler.toml`](wrangler.toml) (or override them in Cloudflare Dashboard → **Workers & Pages → tenplay-live → Settings → Variables and Secrets**):

```toml
[vars]
ALLOWED_ORIGINS = "https://tenplay.app,https://teguhash.github.io"
ALLOW_LOCALHOST_ORIGINS = "false"
MAX_VIEWERS_PER_ROOM = "100"
```

- `ALLOWED_ORIGINS`: Comma-separated list of HTTPS origins (plus optional loopback port wildcards like `http://localhost:*` or `http://127.0.0.1:*`). Bare `*` is ignored to prevent accidental open CORS.
- `ALLOW_LOCALHOST_ORIGINS`: Keep `"false"` in production. Set `"true"` only for local dev (done automatically by `npm run dev`).
- `MAX_VIEWERS_PER_ROOM`: Maximum concurrent WebSocket spectators per room (default `100`, capped at `1000`). Excess upgrades receive `429 Too Many Requests` with `Retry-After: 30`.

### Built-in room abuse guards

- **Write authentication:** First `PUT /sessions/:shareId` stores the SHA-256 hash of the manager's Bearer write secret; subsequent `PUT`/`DELETE` calls require a constant-time hash match.
- **Payload size cap:** `PUT` bodies larger than `256 KiB` are rejected with `413`.
- **Per-room write rate limiting:** Inside each `SessionRoom` Durable Object, authenticated updates are capped at **30 writes / 60s** (`429` + `Retry-After`), and failed auth attempts are throttled separately at **15 / 60s** so invalid secret spam cannot lock out the match manager.
- **Auto-expiration:** Inactive rooms are deleted after **48 hours** via Durable Object Alarms.

### Recommended: Cloudflare WAF Rate Limiting (scripted-spam protection)

Per-room Durable Object limits protect individual sessions, while **Cloudflare WAF Rate Limiting** protects against scripted abuse across many random `shareId` rooms from one IP.

Cloudflare WAF rules apply to custom domains on a Cloudflare zone (not `*.workers.dev`):

1. Attach the Worker to a custom subdomain on your Cloudflare zone—for example **`live.tenplay.app`**—under **Workers & Pages → tenplay-live → Settings → Domains & Routes → Add → Custom Domain**.
2. Point `VITE_LIVE_SHARE_URL` to `https://live.tenplay.app`.
3. In the Cloudflare Dashboard for `tenplay.app`, go to **Security → WAF → Rate limiting rules → Create rule**:
   - **Rule name:** `Limit Tenplay live session writes`
   - **When incoming requests match:**
     - `Hostname` equals `live.tenplay.app`
     - AND `URI Path` starts with `/sessions/`
     - AND `Request Method` is in `PUT`, `DELETE`
   - **Characteristics:** `IP`
   - **Rate:** e.g. `20 requests` per `10 seconds` (Free plan supports 10-second periods and 10-second block duration)
   - **Action:** `Block`
4. Optionally add a second rule (or broader match) if you also want to cap `GET` / WebSocket connection floods per IP.

## API

- `GET /health` — Health check.
- `PUT /sessions/:shareId` (`Authorization: Bearer <writeSecret>`) — Create or update a shared session (Origin-checked, SHA-256 verified write secret, rate-limited, broadcasts to connected WebSocket spectators, refreshes 48h TTL).
- `GET /sessions/:shareId` — Fetch the latest session snapshot.
- `GET /sessions/:shareId/ws` (`Upgrade: websocket`) — Live spectator WebSocket stream (Origin-checked, capped at `MAX_VIEWERS_PER_ROOM`).
- `DELETE /sessions/:shareId` (`Authorization: Bearer <writeSecret>`) — Stop sharing and disconnect spectators.
