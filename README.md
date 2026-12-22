# Tic-tac-toe + Four in a Row

## Overview

Play Tic-tac-toe or classic 7-column, 6-row Four in a Row against a computer opponent. Both games offer four difficulty levels, an optional move coach, and shared online leaderboards. Opponents and coaching run in the browser without an external AI service or API key.

## Problem Statement

A quick board game can show who won without making it clear which move changed the outcome. This app lets players adjust the challenge, see why a move worked or what it missed, and compare results without mixing scores across games or difficulty levels.

**Key Features**

- **Two games:** Play either mark in Tic-tac-toe or choose first or second in Four in a Row. Switching games starts a fresh round and cancels pending AI work.
- **Move coaching:** Get feedback on wins, blocks, forks, missed opportunities, and better alternatives. The position indicator shows a forced win, draw, or loss under perfect play, not a probability.
- **Profiles and scores:** Both games share player identity and coach preference but keep separate personal scores, pending sync events, and resets. Guest scores stay local.
- **Shared rankings:** Each game has Easy, Medium, and Hard leaderboards. A win earns three points and a draw earns one; ties are broken by more wins, fewer losses, then stable player ID. Impossible scores are personal only.
- **Accessible play:** Keyboard controls, live turn announcements, reduced-motion support, and a light/dark theme that follows system preference until changed.

## Tech Stack

- **Web:** React, TypeScript, Vite, and vendored `@devin/ds-kit` controls.
- **Game AI:** Full-depth minimax for Tic-tac-toe; `connect-four-ai-wasm` in a Web Worker for exact Four in a Row analysis.
- **Server and storage:** Node.js 24, Express, PostgreSQL, or a local JSON file.

### Install and Run Locally

Use Node.js 24 and npm 10 or newer. Leave `DATABASE_URL` unset to use file-backed storage.

```sh
npm ci
npm run build
npm start
```

The server binds to `0.0.0.0:4173` by default. Open [http://localhost:4173](http://localhost:4173) to use the production build and API, or set `PORT` to use a different port.

### Frontend Development

Keep the server above running and open a second terminal:

```sh
npm run dev
```

Vite proxies `/api` to `http://localhost:4173`. Set `API_PROXY_TARGET` if the backend uses a different address.

### Checks

```sh
npm test
npm run build
```

Tests cover both games, optimal play, coaching, score reconciliation, legal move validation, API authentication, ranking separation, and file persistence. The build type-checks TypeScript and generates `dist/`.

## Deployment

**Render:** Use a Node.js 24 web service on `main` with build command `npm ci && npm test && npm run build`, start command `npm start`, and health check `/api/health`. Attach a dedicated Render PostgreSQL database in the same region through the service's private `DATABASE_URL`. No AI keys are required.

| Setting | Behavior |
| --- | --- |
| `DATABASE_URL` | Selects PostgreSQL when set. Use a database dedicated to this app. |
| `DATA_FILE` | Overrides `data/leaderboard.json` when `DATABASE_URL` is unset. Use a persistent disk for file storage in a hosted deployment. |
| `PORT` | HTTP port; defaults to `4173`. |
| `RENDER` | The server trusts one proxy hop when Render sets this to `true`. |
| `API_PROXY_TARGET` | Vite development proxy target; not needed for the bundled production server. |

Render's ordinary filesystem is ephemeral. Use PostgreSQL there for durable rankings and check the database plan's expiration policy before relying on a free instance. Do not commit database URLs or stored player data.

## Architecture & Design Decisions

### Browser-Based Opponents

| Level | Tic-tac-toe | Four in a Row |
| --- | --- | --- |
| Easy | Random legal move | Random legal drop |
| Medium | Win or block immediately; otherwise random | Win or block immediately; otherwise random |
| Hard | Win or block immediately; otherwise use minimax 85% of the time, random play 15% | Take an immediate win; otherwise use the exact solver 85% of the time, falling back to a block or random drop |
| Impossible | Always choose an optimal move using full-depth minimax | Always choose an optimal move using the exact solver |

Tic-tac-toe Impossible is unbeatable as either mark; perfect play on both sides draws. In Four in a Row, the first player can force a win, so an optimal second player cannot recover against perfect play.

Four in a Row loads the MIT-licensed [WebAssembly solver](https://github.com/benjaminrall/connect-four-ai) only when needed. Exact search runs in a cancellable worker, so other controls remain responsive while coaching waits for the current position. An engine-load failure offers retry rather than silently weakening Impossible. See [third-party licenses](public/third-party-licenses.txt).

### Score Sync and Storage

- **Local-first scores:** The browser updates scores immediately and queues named-player events for sync on reconnect, every 30 seconds, or on manual retry. Cached rankings remain visible when offline; there is no service worker or guarantee the app itself loads offline.
- **Browser-bound profiles:** Online names are public and unique. A generated bearer credential identifies the browser profile; it is not a password-based account and cannot be recovered after switching browsers or clearing local data. The server stores only the credential hash. If storage is blocked, play still works but profiles cannot persist.
- **Server validation:** Express rate-limits API requests and caps request bodies. The server verifies complete legal histories, computes results itself, and counts each event ID once across both games. A legal history does not prove who played or whether a human made the moves; these are casual rankings.
- **Persistence:** In PostgreSQL mode, the server creates separate `ttt_scores` and `four_scores` tables and shares player and event tables across both games. File mode writes scores atomically. A reset affects only the current player's scores for the selected game.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Readiness and active storage driver |
| `POST /api/players` | Register or verify a player with `{ id, token, name }`; returns `scores` and `fourScores` |
| `POST /api/players/:id/events` | Sync up to 50 round or reset events with the player bearer token |
| `GET /api/leaderboard/:level` | Top 50 for `easy`, `medium`, or `hard`; add `?game=four-in-a-row` for that game |

Omitting `game` selects Tic-tac-toe in events and ranking requests. Four in a Row events use `game: "four-in-a-row"` and zero-based column numbers instead of square indices. Impossible has no public rankings endpoint.

**Upgrading from the original Tic-tac-toe app:** Profiles migrate once from `tic-tac-toe:players:v1` to `tic-tac-toe:players:v2`, preserving identity, scores, and queued events. Reload all old tabs before playing: later guest rounds and resets in an old tab are not replayed. Named-player totals still reconcile through the server. Use one guest tab at a time to avoid concurrent local saves overwriting each other.

## Current Status

Both games are playable on `main`, with browser-local AI and separate leaderboards.

Completed:

- Four difficulty levels and an optional coach in both games.
- Browser profiles, queued score sync, public rankings, and file or PostgreSQL storage.

Next Steps:

- No release milestone is specified in the repository.

## Future Improvements

- Possible extensions include recoverable profiles and conflict-safe score saves across guest tabs.

## Why This Project Exists

Short games make it easy to experiment with a tactic and try again. Keeping analysis in the browser makes move-by-move feedback available without an AI subscription, while optional score sync adds a friendly reason to improve.

## Author

Originally built by [Hash-Noone](https://github.com/Hash-Noone), with contributions from Ikpe Moses Agiga.
