<img src="assets/icon.svg" width="64" height="64" alt="">

# Tenplay

A lightweight, courtside-friendly web app for organizing casual tennis sessions—built for static hosting on GitHub Pages.

## Features

- **Singles & Doubles** — Choose 1v1 (min 2 players) or 2v2 (min 4 players).
- **Fixed or Randomized Partners** — Keep fixed doubles pairs together, or let the scheduler mix partners while minimizing repeat partnerships and opponents.
- **Fair Game Equalization** — Tracks games played and rest priority so everyone gets balanced court time.
- **Mid-Session Additions** — Add new players (or fixed pairs) and extra courts anytime during play. Latecomers automatically receive an equal-rate scheduling baseline so they enter rotation smoothly without starving other players.
- **Flexible Court Flow** — Choose between **Independent Courts** (assign next match as soon as a court finishes) or **Synchronized Rounds** (wait for all courts to finish before starting the next round), switchable anytime.
- **Optional Scoring & Controls** — Finish matches with one tap or log optional scores/winners, reroll matchups, tap any player to swap, pause/resume players, undo the last match, and copy a group-chat summary.
- **Upcoming Roster Preview & Auto-Next** — Preview the next 4 upcoming matches (or next 3 rounds) deterministically, reshuffle future pairings, and auto-load the next match as soon as a court finishes.
- **Final Rankings & Past Session History** — End a session to view podium winners, tie-aware standings (W–L, Win %, Point Diff), and automatically archive past sessions locally so you can revisit results or reuse rosters.
- **Import / Export & Transfer Links** — Export individual sessions or full backups as `.json`, share a session to another device via a transfer link, or import/merge backups anytime.
- **Live Read-Only Spectator Sharing** — Share a link (`#live=<id>`) so players can follow active courts, live scores, upcoming matches, rankings, and history on their own phones in real time, backed by a tiny free-tier Cloudflare Worker + SQLite Durable Object (`worker/`), plus an instant zero-backend compressed snapshot link (`#view=...`).

## Local Development

```bash
npm install
npm run dev
```

## Testing & Build

```bash
npm test
npm run typecheck
npm run build
```

## Publishing to GitHub Pages

This repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which runs tests, builds `dist/`, and publishes to GitHub Pages on every push to `main`.

To enable it once on GitHub:
1. Open **Settings → Pages** in your repository.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Push to `main` — your app will be live at `https://tenplay.app/` (custom domain, set in repo Settings → Pages).

## Enabling Live Spectator Sharing (Optional Free Cloudflare Worker)

Snapshot spectator links (`#view=...`) work out of the box on GitHub Pages with no backend. To enable **auto-updating live spectator links** (`#live=<id>`):

1. Deploy the tiny Cloudflare Worker + SQLite Durable Object in [`worker/`](worker/README.md) (runs on Cloudflare's free plan and never pauses):
   ```bash
   cd worker
   npm install
   npx wrangler login
   npm run deploy
   ```
2. In your GitHub repo, open **Settings → Secrets and variables → Actions → Variables** and add `VITE_LIVE_SHARE_URL` set to the deployed worker URL (e.g. `https://tenplay-live.<your-subdomain>.workers.dev`).
3. Re-run the GitHub Pages deploy workflow — the **Share** button in Tenplay will automatically offer one-tap live spectator links.
