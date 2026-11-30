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
- **Auto-Saved Locally** — Session state persists in `localStorage` across page refreshes.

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
3. Push to `main` — your app will be live at `https://teguhash.github.io/tenplay/`.
