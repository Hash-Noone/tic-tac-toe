import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMove, emptyBoard, evaluateMoves, explainReply, gameReducer, initialState } from './game.ts';
import type { Board } from './game.ts';

test('coach recognizes strong opening moves without inventing an advantage', () => {
  const board = emptyBoard();
  const review = analyzeMove(board, 4, 'X')!;
  assert.equal(review.grade, 'best');
  assert.equal(review.projection, 'Draw');
  assert.match(review.explanation, /four winning lines/);
  assert.equal(review.moveNumber, 1);
  assert.deepEqual(board, emptyBoard());
  assert.equal(analyzeMove(board, 0, 'X')!.grade, 'best');
});

test('coach identifies a missed block and the exact drawing alternative for either mark', () => {
  for (const [human, ai] of [['X', 'O'], ['O', 'X']] as const) {
    const board: Board = [human, human, ai, null, ai, null, null, null, null];
    const review = analyzeMove(board, 8, human)!;
    assert.equal(review.grade, 'mistake');
    assert.equal(review.projection, 'Forced loss');
    assert.equal(review.bestMove, 6);
    assert.equal(review.bestScore, 0);
    assert.match(review.explanation, /bottom left.*immediate AI win/);
    assert.deepEqual(board, [human, human, ai, null, ai, null, null, null, null]);
  }
});

test('coach distinguishes a missed win from a move that loses', () => {
  const review = analyzeMove(['O', null, 'X', null, 'X', null, 'O', null, 'X'], 5, 'O')!;
  assert.equal(review.grade, 'missed-win');
  assert.equal(review.projection, 'Draw');
  assert.equal(review.bestMove, 3);
  assert.match(review.explanation, /won immediately at middle left/);
});

test('coach explains wins, missed immediate wins, and successful blocks', () => {
  const board: Board = ['X', 'X', null, 'O', 'O', null, null, null, null];
  const win = analyzeMove(board, 2, 'X')!;
  assert.equal(win.grade, 'winning');
  assert.equal(win.projection, 'Forced win');
  const miss = analyzeMove(board, 8, 'X')!;
  assert.equal(miss.grade, 'mistake');
  assert.equal(miss.bestMove, 2);
  assert.match(miss.explanation, /won immediately at top right/);
  const block = analyzeMove(['X', 'X', null, null, 'O', null, null, null, null], 2, 'O')!;
  assert.match(block.explanation, /blocked an immediate AI win/);
});

test('coach recognizes a winning fork and does not promise recovery in a lost position', () => {
  const fork = analyzeMove(['X', 'O', null, null, 'X', null, null, null, 'O'], 6, 'X')!;
  assert.equal(fork.grade, 'best');
  assert.match(fork.title, /fork/);
  assert.equal(fork.projection, 'Forced win');
  const lost = analyzeMove(['X', 'O', null, null, 'X', null, null, null, null], 8, 'O')!;
  assert.equal(lost.grade, 'resistance');
  assert.equal(lost.projection, 'Forced loss');
  assert.match(lost.explanation, /already losing/);
});

test('coach and evaluator reject invalid or finished moves', () => {
  const board: Board = ['X', 'X', 'X', 'O', 'O', null, null, null, null];
  assert.deepEqual(evaluateMoves(board, 'O'), []);
  assert.equal(analyzeMove(board, 5, 'O'), null);
  for (const index of [-1, 9, 1.2, NaN]) assert.equal(analyzeMove(emptyBoard(), index, 'X'), null);
  assert.equal(analyzeMove(['X', null, null, null, null, null, null, null, null], 0, 'O'), null);
});

test('opponent explanations describe center openings, defensive blocks, and weaker replies', () => {
  assert.match(explainReply(emptyBoard(), 4, 'X')!.explanation, /opened in the center/);
  const board: Board = ['X', 'X', null, null, 'O', null, null, null, null];
  assert.match(explainReply(board, 2, 'O')!.explanation, /blocked your immediate win at top right/);
  assert.match(explainReply(board, 8, 'O')!.explanation, /top right was stronger/);
  assert.equal(explainReply(board, 8, 'O')!.projection, 'Forced win');
  const fork = explainReply(['X', 'O', null, null, 'X', null, null, null, 'O'], 6, 'X')!;
  assert.match(fork.explanation, /fork/);
  assert.equal(fork.projection, 'Forced loss');
  assert.match(explainReply(['X', 'X', null, 'O', 'O', null, 'X', null, null], 5, 'O')!.explanation, /complete three in a row/);
});

test('human feedback is immediate, survives the AI response, and clears for the next round', () => {
  const human = gameReducer(initialState(), { type: 'move', index: 0, player: 'X' });
  assert.ok(human.analysis);
  assert.equal(human.board.filter(Boolean).length, 1);
  assert.equal(human.reply, null);
  const ai = gameReducer(human, { type: 'move', index: 4, player: 'O' });
  assert.equal(ai.analysis, human.analysis);
  assert.ok(ai.reply);
  assert.equal(ai.reply.index, 4);
  const next = gameReducer(ai, { type: 'move', index: 8, player: 'X' });
  assert.equal(next.analysis!.index, 8);
  assert.equal(next.reply, null);
  for (const action of [{ type: 'new-round' }, { type: 'settings', human: 'O', difficulty: 'hard' }] as const) {
    const reset = gameReducer(ai, action);
    assert.equal(reset.analysis, null);
    assert.equal(reset.reply, null);
  }
});

test('turning coaching off preserves the game and skips reviews until re-enabled', () => {
  let state = gameReducer(initialState(), { type: 'move', index: 0, player: 'X' });
  const before = state.board;
  state = gameReducer(state, { type: 'toggle-coach', enabled: false });
  assert.equal(state.board, before);
  assert.equal(state.turn, 'O');
  assert.equal(state.analysis, null);
  state = gameReducer(state, { type: 'move', index: 4, player: 'O' });
  state = gameReducer(state, { type: 'move', index: 8, player: 'X' });
  assert.equal(state.analysis, null);
  assert.equal(state.reply, null);
  state = gameReducer(state, { type: 'new-round' });
  assert.equal(state.coachEnabled, false);
  state = gameReducer(state, { type: 'toggle-coach', enabled: true });
  state = gameReducer(state, { type: 'move', index: 4, player: 'X' });
  assert.ok(state.analysis);
  assert.equal(initialState(undefined, false).coachEnabled, false);
});
