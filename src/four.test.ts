import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initSync, Position, Solver } from 'connect-four-ai-wasm';
import { bestFour, chooseFour, emptyFour, fourOutcome, fourPosition, landing, reviewFour } from './four.ts';
import { roundResult, validateEvent } from './records.ts';
import { randomUUID } from 'node:crypto';
import type { FourScores } from './four.ts';

test('Four in a Row obeys gravity, full columns, all four directions, and terminal histories', () => {
  for (const line of [[35, 36, 37, 38], [0, 7, 14, 21], [0, 8, 16, 24], [6, 12, 18, 24]]) {
    for (const mark of ['X', 'O'] as const) {
      const board = emptyFour(); line.forEach(i => { board[i] = mark; });
      assert.equal(fourOutcome(board).winner, mark);
      assert.deepEqual(fourOutcome(board).line, line);
    }
  }
  const board = emptyFour(); [5, 6, 7, 8].forEach(i => { board[i] = 'X'; });
  assert.equal(fourOutcome(board).winner, null, 'rows must not wrap');
  assert.equal(landing(emptyFour(), 3), 38);
  const position = fourPosition([0, 0, 0, 0, 0, 0]);
  assert.equal(landing(position.board, 0), null);
  for (const moves of [[-1], [7], [0.5], [0, 0, 0, 0, 0, 0, 0], [0, 1, 0, 1, 0, 1, 0, 2]]) assert.throws(() => fourPosition(moves));
  const event = { id: randomUUID(), type: 'round', game: 'four-in-a-row', human: 'X', difficulty: 'easy', moves: [0, 1, 0, 1, 0, 1, 0] } as const;
  assert.equal(roundResult(validateEvent(event) as Parameters<typeof roundResult>[0]), 'wins');
  assert.throws(() => validateEvent({ ...event, moves: [0, 1] }));
  assert.throws(() => validateEvent({ ...event, game: 'unknown' }));
  const draw = [5,4,3,2,6,2,6,6,5,0,0,3,2,5,4,0,0,4,5,2,3,6,2,5,5,6,0,0,4,3,6,4,3,1,1,1,2,3,1,1,1,4];
  assert.equal(fourOutcome(fourPosition(draw).board).winner, 'draw');
  assert.equal(roundResult(validateEvent({ ...event, moves: draw }) as Parameters<typeof roundResult>[0]), 'draws');
});

test('exact WASM solver supplies optimal Impossible play, full-column handling, and truthful coaching', async () => {
  initSync({ module: await readFile(new URL('../node_modules/connect-four-ai-wasm/connect_four_ai_wasm_bg.wasm', import.meta.url)) });
  const solver = new Solver();
  const evaluate = (moves: number[]): FourScores => {
    const position = Position.fromMoves(moves.map(c => c + 1).join(''));
    try { return solver.getAllMoveScores(position).map(v => v ?? null); } finally { position.free(); }
  };
  try {
    const start = evaluate([]);
    assert.deepEqual(start, [-2, -1, 0, 1, 0, -1, -2]);
    assert.equal(bestFour(start), 3);
    assert.equal(chooseFour(emptyFour(), 'X', 'impossible', start), 3);
    assert.equal(chooseFour(emptyFour(), 'X', 'easy', null, () => 0.999), 6);
    assert.equal(chooseFour(emptyFour(), 'X', 'medium', null, () => 0.999), 6);
    assert.equal(chooseFour(emptyFour(), 'X', 'hard', start, () => 0), 3);
    assert.equal(chooseFour(emptyFour(), 'X', 'hard', start, () => 0.999), 6);
    assert.equal(chooseFour(emptyFour(), 'X', 'impossible', start, () => 0.999), 3);
    assert.match(reviewFour(emptyFour(), 3, 'X', start).explanation, /first player can force a win/);
    const mistake = reviewFour(emptyFour(), 0, 'X', start);
    assert.equal(mistake.alternative, 3); assert.equal(mistake.grade, 'mistake');
    const full = [0, 0, 0, 0, 0, 0];
    assert.equal(evaluate(full)[0], null);
    const { board, turn } = fourPosition([0, 1, 0, 1, 0, 2]);
    for (const level of ['medium', 'hard', 'impossible'] as const) assert.equal(chooseFour(board, turn, level, evaluate([0, 1, 0, 1, 0, 2])), 0);
    assert.equal(reviewFour(board, 0, turn, evaluate([0, 1, 0, 1, 0, 2])).grade, 'winning');
    const blocked = fourPosition([0, 1, 0, 1, 2, 1]);
    assert.equal(chooseFour(blocked.board, blocked.turn, 'medium', null), 1);
    const moves: number[] = [];
    while (!fourOutcome(fourPosition(moves).board).winner) {
      const { board, turn } = fourPosition(moves);
      const scores = evaluate(moves);
      const column = chooseFour(board, turn, 'impossible', scores);
      assert.equal(scores[column], Math.max(...scores.filter((v): v is number => v !== null)));
      moves.push(column);
    }
    assert.equal(fourOutcome(fourPosition(moves).board).winner, 'X', 'perfect first player wins; second-player AI is not falsely called unbeatable');
  } finally { solver.free(); }
});
