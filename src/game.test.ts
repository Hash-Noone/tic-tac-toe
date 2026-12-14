import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove, emptyBoard, emptyScores, gameReducer, initialState, legalMoves, LEVELS, LINES, loadScores, optimalMove, other, outcome } from './game.ts';
import type { Board, Mark } from './game.ts';

test('detects every winning line for either player, a draw, and an ongoing game', () => {
  for (const mark of ['X', 'O'] as const) for (const line of LINES) {
    const board = emptyBoard();
    line.forEach(index => { board[index] = mark; });
    assert.deepEqual(outcome(board), { winner: mark, line });
  }
  assert.equal(outcome(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']).winner, 'draw');
  assert.equal(outcome(emptyBoard()).winner, null);
});

for (const human of ['X', 'O'] as const) test(`Impossible never loses against every possible human response as ${human}`, () => {
  let terminalGames = 0;
  const ai = other(human);
  function play(board: Board, turn: Mark) {
    const { winner } = outcome(board);
    if (winner) {
      assert.notEqual(winner, human, `Human won on ${board.join(',')}`);
      terminalGames++;
      return;
    }
    const moves = turn === ai ? [chooseMove(board, ai, 'impossible')!] : legalMoves(board);
    for (const index of moves) {
      assert.equal(board[index], null);
      const next = [...board];
      next[index] = turn;
      play(next, other(turn));
    }
  }
  play(emptyBoard(), 'X');
  assert.ok(terminalGames > 50, `Explored ${terminalGames} finished games`);
});

test('optimal self-play draws and never mutates its input', () => {
  const board = emptyBoard();
  let turn: Mark = 'X';
  while (!outcome(board).winner) {
    const before = [...board];
    const index = optimalMove(board, turn);
    assert.deepEqual(board, before);
    assert.notEqual(index, null);
    board[index!] = turn;
    turn = other(turn);
  }
  assert.equal(outcome(board).winner, 'draw');
});

test('Impossible wins when available and blocks an immediate loss as either mark', () => {
  for (const ai of ['X', 'O'] as const) {
    const human = other(ai);
    const win: Board = [ai, ai, null, human, human, null, null, null, null];
    assert.equal(optimalMove(win, ai), 2);
    const block: Board = [human, human, null, null, ai, null, null, null, null];
    assert.equal(optimalMove(block, ai), 2);
  }
});

test('Medium and Hard win before blocking, and block immediate losses', () => {
  for (const difficulty of ['medium', 'hard'] as const) {
    assert.equal(chooseMove(['X', 'X', null, 'O', 'O', null, null, null, null], 'O', difficulty, () => 0.99), 5);
    assert.equal(chooseMove(['X', 'X', null, null, 'O', null, null, null, null], 'O', difficulty, () => 0.99), 2);
  }
});

test('Easy is random, Medium uses tactics, Hard usually searches, Impossible always searches', () => {
  const board: Board = ['X', null, null, null, null, null, null, null, null];
  assert.equal(chooseMove(board, 'O', 'easy', () => 0.99), 7);
  assert.equal(chooseMove(board, 'O', 'medium', () => 0.99), 7);
  assert.equal(chooseMove(board, 'O', 'hard', () => 0), 4);
  assert.equal(chooseMove(board, 'O', 'hard', () => 0.99), 7);
  assert.equal(chooseMove(board, 'O', 'impossible', () => 0.99), 4);
});

test('all difficulties return legal moves, preserve boards, and stop at terminal games', () => {
  for (const difficulty of LEVELS) {
    const board: Board = ['X', 'O', 'X', 'X', 'O', null, 'O', 'X', null];
    const before = [...board];
    assert.ok([5, 8].includes(chooseMove(board, 'O', difficulty, () => 0.5)!));
    assert.deepEqual(board, before);
    assert.equal(chooseMove(['X', 'X', 'X', 'O', 'O', null, null, null, null], 'O', difficulty), null);
    assert.equal(chooseMove(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'], 'X', difficulty), null);
  }
});

test('state ignores wrong turns, occupied cells, and invalid coordinates', () => {
  const start = initialState();
  for (const index of [-1, 9, 1.5, NaN]) assert.equal(gameReducer(start, { type: 'move', index, player: 'X' }), start);
  assert.equal(gameReducer(start, { type: 'move', index: 0, player: 'O' }), start);
  const next = gameReducer(start, { type: 'move', index: 0, player: 'X' });
  assert.equal(next.turn, 'O');
  assert.equal(gameReducer(next, { type: 'move', index: 0, player: 'O' }), next);
});

test('a finished game scores once, and new rounds and settings preserve scores', () => {
  let state = initialState();
  for (const index of [0, 3, 1, 4, 2]) state = gameReducer(state, { type: 'move', index, player: state.turn });
  assert.deepEqual(state.scores.medium, { wins: 1, draws: 0, losses: 0 });
  assert.equal(gameReducer(state, { type: 'move', index: 8, player: state.turn }), state);
  const restarted = gameReducer(state, { type: 'new-round' });
  assert.deepEqual(restarted.board, emptyBoard());
  assert.equal(restarted.scores.medium.wins, 1);
  const settings = gameReducer(state, { type: 'settings', difficulty: 'impossible', human: 'O' });
  assert.equal(settings.turn, 'X');
  assert.equal(settings.human, 'O');
  assert.equal(settings.difficulty, 'impossible');
  assert.equal(settings.scores.medium.wins, 1);
  assert.deepEqual(settings.scores.impossible, { wins: 0, draws: 0, losses: 0 });
  assert.deepEqual(settings.board, emptyBoard());
  assert.deepEqual(gameReducer(settings, { type: 'reset-scores' }).scores, emptyScores());
});

test('draws and losses are recorded from the selected human perspective', () => {
  let draw = initialState();
  for (const index of [0, 1, 2, 4, 3, 5, 7, 6, 8]) draw = gameReducer(draw, { type: 'move', index, player: draw.turn });
  assert.deepEqual(draw.scores.medium, { wins: 0, draws: 1, losses: 0 });
  let loss = gameReducer(initialState(), { type: 'settings', human: 'O', difficulty: 'hard' });
  for (const index of [0, 3, 1, 4, 2]) loss = gameReducer(loss, { type: 'move', index, player: loss.turn });
  assert.deepEqual(loss.scores.hard, { wins: 0, draws: 0, losses: 1 });
});

test('saved scores validate each field and tolerate missing or corrupt storage', () => {
  for (const raw of [null, 'invalid', 'null', '3', '"hello"', '[]']) assert.deepEqual(loadScores(raw), emptyScores());
  const saved = loadScores(JSON.stringify({ medium: { wins: 3, draws: -4, losses: '10' }, hard: { wins: 0.3, draws: 2 }, impossible: { wins: 1e30 } }));
  assert.deepEqual(saved.medium, { wins: 3, draws: 0, losses: 0 });
  assert.deepEqual(saved.hard, { wins: 0, draws: 2, losses: 0 });
  assert.deepEqual(saved.impossible, { wins: 0, draws: 0, losses: 0 });
});
