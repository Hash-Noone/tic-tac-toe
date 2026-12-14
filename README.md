# Tic-tac-toe + Four in a Row

A responsive tic-tac-toe game with four AI difficulties, instant local coaching, named players, and shared online leaderboards. Coaching and gameplay need no external AI service. A lightweight Express backend syncs player scores to a dedicated PostgreSQL database (or a local file for development).

Use the game selector to play classic 7-column, 6-row **Four in a Row** alongside the original game. Both games share your player identity and coach preference, but maintain independent personal scores, offline queues, resets, and Easy/Medium/Hard rankings. Impossible stays personal-only in both games. Selecting another game starts a fresh round and cancels pending AI work.

The light/dark toggle applies to the entire app, initially follows your system preference, and saves your choice on this browser. Storage restrictions do not prevent switching themes or playing.

### Four in a Row AI

Discs fall to the lowest open cell in a column. Connect four horizontally, vertically, or diagonally. Coral (X) always starts; choose first or second player. Easy drops randomly; Medium wins or blocks immediately before random play; Hard picks an optimal move 85% of the time; Impossible always selects an exact optimal move.

The MIT-licensed [connect-four-ai-wasm](https://github.com/benjaminrall/connect-four-ai) 1.0.0 solver runs locally in a cancellable Web Worker. It uses exact full-game negamax/alpha-beta search, a transposition table, and its bundled opening book, not a shallow depth limit or external AI API. Its approximately 1.26MB WASM asset loads only when Four in a Row needs analysis. The coach uses exact column scores to explain drops, blocks, forks, missed wins, and alternatives. Input waits for the position analysis when coaching is enabled; the page, theme control, game selector, and new-round control remain responsive. An engine-load failure offers retry rather than silently weakening Impossible. License attribution ships at `/third-party-licenses.txt`.

**Perfect play is not synonymous with unbeatable in Four in a Row:** the first player can force a win. Impossible cannot recover a mathematically lost position as second player against a perfect human; the UI states this explicitly. Tic-tac-toe Impossible is unchanged and remains unbeatable as either mark.

## Run locally

Use Node.js 24 and npm 10 or newer.

```sh
npm ci
npm run build
npm start
```

For frontend development, keep the server above running on port 4173, then in another terminal:

```sh
npm run dev
```

The production server listens on `0.0.0.0:4173`. Set `PORT` to change it.

The Vite dev proxy forwards `/api` to `http://localhost:4173`; set `API_PROXY_TARGET` to change the backend address.

## Difficulties

| Level | Strategy |
| --- | --- |
| Easy | Random legal moves. |
| Medium | Win immediately, block an immediate loss, otherwise play randomly. |
| Hard | Win or block immediately, otherwise use minimax 85% of the time and a random move 15% of the time. |
| Impossible | Full-depth minimax (negamax form), with memoization. Always selects an optimal move; cannot lose. |

Impossible evaluates every possible continuation to terminal wins or draws. Its score favors faster wins and delays forced losses. Equal scores prefer the center, corners, then edges. It works as either X or O. With perfect play on both sides, tic-tac-toe is a draw.

## Features

- Play as X or O; X always starts.
- An optional, instant AI move coach rates every human move, explains wins, blocks, forks, and missed opportunities, identifies a better alternative when available, and explains the opponent’s reply. The on/off preference is saved on this device; turning the coach off does not disable the opponent. Full-depth minimax evaluates the position before each move; your feedback remains visible after the AI replies and clears on a new round or settings change. Projections assume perfect play regardless of opponent difficulty; analysis runs locally without an API key or an external language model.
- Conversational speech bubbles, move-quality badges, and a position bar inspired by chess coaches. The bar shows a forced win, draw, or forced loss from your perspective, not a probability; it updates after the AI replies, too.
- Clear turn, thinking, win, loss, and draw states; highlighted winning lines.
- Restart at any time. Changing difficulty or mark cancels a pending AI turn and starts a fresh round.
- Named players have separate score totals for every difficulty. Switch profiles on the same browser without mixing scores; switching starts a fresh round. Existing pre-profile scores remain under Guest. Guest play stays local.
- Shared Easy, Medium, and Hard leaderboards award three points per win and one per draw, with ties decided by wins, then fewer losses, then stable player ID. Impossible has personal scores only and no leaderboard endpoint.
- Scores update immediately in localStorage and sync completed rounds in the background. Offline rounds queue for retry on reconnect, every 30 seconds, or manually; cached rankings remain visible during outages. Reset my scores clears only that player’s four totals locally and online, without affecting anyone else.
- Player identity is an anonymous, randomly generated bearer credential saved in this browser, not a password-protected account. Names are public and unique online. Switching browsers or clearing browser data does not recover the profile. Blocked storage still permits play, but the UI reports that identity cannot persist.
- Keyboard-accessible squares and settings, live turn announcements, and reduced-motion support.
- Mobile layout, app icons, and home screen metadata. No service worker or offline guarantee.

## Verification

```sh
npm test
npm run build
```

Tests explore every human response against Impossible as both marks, check optimal self-play, win/block behavior, legal moves, scoring, invalid input, restarts, and saved score validation.

Tests also exercise coaching, player isolation, legacy migration, concurrent sync reconciliation, HTTP API authentication, legal completed move histories, idempotent retry, ranking separation, personal resets, and file persistence across reopening.

## Server and persistence

- `GET /api/health` reports readiness and the active storage driver.
- `POST /api/players` creates or verifies a player using `{ id, token, name }`.
- `POST /api/players/:id/events` accepts up to 50 round/reset events with `Authorization: Bearer <player token>`. The server validates complete legal move histories, computes results itself, and counts each event ID once.
- `GET /api/leaderboard/easy` (or `medium`, `hard`) returns the top 50 players. `impossible` returns 404; a player’s Impossible total is available only through their authenticated sync.

Set `DATABASE_URL` to a **dedicated database for this app**. The server creates its `ttt_players`, `ttt_scores`, `four_scores`, and `ttt_events` tables automatically using parameterized queries and transactions. The additive `four_scores` table shares the existing player identities without rewriting existing tic-tac-toe scores. Do not reuse another project’s database. Player credentials are hashed at rest and omitted from public responses. API requests are rate-limited and request bodies are capped.

Existing clients and events default to tic-tac-toe. Four in a Row score events add `game: "four-in-a-row"`; completed histories contain zero-based column numbers rather than square indices. Reset events target only their game. `GET /api/leaderboard/easy?game=four-in-a-row` selects the new rankings (also `medium` and `hard`); omitted `game` preserves the original API. Player registration and authenticated event responses include `scores` and `fourScores`. Full columns, out-of-range columns, unfinished games, and moves after a win are rejected server-side. UUID event deduplication spans both games.

Browser profiles migrate from `tic-tac-toe:players:v1` to `tic-tac-toe:players:v2` on first updated load, preserving identity, old scores, and pending events. Missing Four in a Row scores default to zero. The separate schema key prevents old, still-running tabs from overwriting the new game's saved data. Reload pre-update tabs to see the new game and theme controls.

This is a one-time snapshot migration: reload **all** pre-update tabs before continuing to play. Later guest rounds or resets made in an old tab remain in the untouched v1 data and are not replayed into v2, because those old events have no timestamps to order them safely against new-tab resets. Named-player totals continue to reconcile with the server. Same-version concurrent guest tabs retain the original whole-profile-save limitation; play one guest tab at a time.

Without `DATABASE_URL`, the server atomically stores scores in `data/leaderboard.json`; override the path with `DATA_FILE`. Keep this file on persistent storage for any deployment without PostgreSQL. Render’s ordinary filesystem is ephemeral, so PostgreSQL is the deployed persistence layer. Free Render PostgreSQL databases expire after 30 days; upgrade or migrate before expiry to retain the shared rankings. Do not commit database URLs or player data.

These are casual leaderboards, not cheat-proof competitions: complete legal histories are verified, but gameplay runs in the client and does not prove the identity of a player or that a human played their moves.

## Render deployment

Create a free Node web service with Node 24, build command `npm ci && npm test && npm run build`, start command `npm start`, and health check `/api/health`. Attach a separate Render PostgreSQL database in the same region via the service’s private `DATABASE_URL` environment variable. No AI keys are required. Until the PR is merged, deploy its feature branch; switch the service to `main` after merge.

## Project structure

- `src/game.ts`: independent AI, rules, score parsing, and state reducer.
- `src/main.tsx`: React UI and cancellable AI turn timer.
- `src/style.css`: responsive showroom-style theme using the bundled Devin controls.
- `src/players.ts`, `src/records.ts`: per-player state, offline queue, move-history validation, and score reconciliation.
- `src/leaderboard.tsx`: cached shared rankings and refresh controls.
- `server.mjs`, `server/`: Express API/static server with transactional Postgres or atomic file storage.

The design uses the bundled `@devin/ds-kit` controls with a custom cream and forest-green game theme. The package is vendored for reproducible installs. Google Fonts are optional; system sans-serif fallbacks work without network access.
