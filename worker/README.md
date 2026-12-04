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

## API

- `GET /health` — Health check.
- `PUT /sessions/:shareId` (`Authorization: Bearer <writeSecret>`) — Create or update a shared session (SHA-256 verified write secret; broadcasts to connected WebSocket spectators; refreshes 48h TTL).
- `GET /sessions/:shareId` — Fetch the latest session snapshot.
- `GET /sessions/:shareId/ws` (`Upgrade: websocket`) — Live spectator WebSocket stream.
- `DELETE /sessions/:shareId` (`Authorization: Bearer <writeSecret>`) — Stop sharing and disconnect spectators.
