# Tic-tac-toe

A responsive, single-player tic-tac-toe game with four AI difficulties. No account, backend, API key, or external AI service is needed.

## Run locally

Use Node.js 24 and npm 10 or newer.

```sh
npm ci
npm run dev
```

For the production build:

```sh
npm run build
npm start
```

The production server listens on `0.0.0.0:4173`. Set `PORT` to change it.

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
- Separate score totals per difficulty, saved in local storage. Reset scores clears all four difficulty totals. Private browsing or blocked storage does not prevent play.
- Keyboard-accessible squares and settings, live turn announcements, and reduced-motion support.
- Mobile layout, app icons, and home screen metadata. No service worker or offline guarantee.

## Verification

```sh
npm test
npm run build
```

Tests explore every human response against Impossible as both marks, check optimal self-play, win/block behavior, legal moves, scoring, invalid input, restarts, and saved score validation.

## Project structure

- `src/game.ts`: independent AI, rules, score parsing, and state reducer.
- `src/main.tsx`: React UI and cancellable AI turn timer.
- `src/style.css`: responsive showroom-style theme using the bundled Devin controls.
- `server.mjs`: dependency-free production static server.

The design uses the bundled `@devin/ds-kit` controls with a custom cream and forest-green game theme. The package is vendored for reproducible installs. Google Fonts are optional; system sans-serif fallbacks work without network access.
