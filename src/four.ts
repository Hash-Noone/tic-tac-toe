import { other } from './game.ts';
import type { Mark, Difficulty } from './game.ts';

export const ROWS = 6;
export const COLS = 7;
export type FourBoard = (Mark | null)[];
export const emptyFour = (): FourBoard => Array(42).fill(null);
export function landing(board: FourBoard, column: number): number | null {
  if (!Number.isInteger(column) || column < 0 || column >= COLS) return null;
  for (let row = ROWS - 1; row >= 0; row--) if (!board[row * COLS + column]) return row * COLS + column;
  return null;
}
export function fourOutcome(board: FourBoard): { winner: Mark | 'draw' | null; line: number[] } {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const start = r * COLS + c;
    if (!board[start]) continue;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      if (r + 3 * dr >= ROWS || c + 3 * dc < 0 || c + 3 * dc >= COLS) continue;
      const line = Array.from({ length: 4 }, (_, i) => (r + i * dr) * COLS + c + i * dc);
      if (line.every(index => board[index] === board[start])) return { winner: board[start], line };
    }
  }
  return { winner: board.every(Boolean) ? 'draw' : null, line: [] };
}
export function fourPosition(moves: number[]): { board: FourBoard; turn: Mark } {
  if (!Array.isArray(moves) || moves.length > 42) throw new Error('Invalid move history.');
  const board = emptyFour();
  let turn: Mark = 'X';
  for (const column of moves) {
    const index = landing(board, column);
    if (index === null || fourOutcome(board).winner) throw new Error('Invalid move history.');
    board[index] = turn;
    turn = other(turn);
  }
  return { board, turn };
}
export function fourThreats(board: FourBoard, mark: Mark): number[] {
  return Array.from({ length: COLS }, (_, c) => c).filter(column => {
    const index = landing(board, column);
    if (index === null) return false;
    const copy = [...board]; copy[index] = mark;
    return fourOutcome(copy).winner === mark;
  });
}
export type FourScores = (number | null)[];
const order = [3, 2, 4, 1, 5, 0, 6];
export function bestFour(scores: FourScores): number {
  return order.filter(c => scores[c] !== null).reduce((best, c) => scores[c]! > scores[best]! ? c : best);
}
export function chooseFour(board: FourBoard, turn: Mark, difficulty: Difficulty, scores: FourScores | null, random = Math.random): number {
  const legal = order.filter(c => landing(board, c) !== null);
  const pick = () => legal[Math.min(legal.length - 1, Math.floor(Math.max(0, random()) * legal.length))];
  if (!legal.length || fourOutcome(board).winner) throw new Error('No moves available.');
  if (difficulty === 'easy') return pick();
  const win = fourThreats(board, turn)[0];
  if (win !== undefined) return win;
  const block = fourThreats(board, other(turn))[0];
  if (difficulty === 'medium') return block ?? pick();
  if (!scores) throw new Error('Perfect-play analysis is not ready.');
  if (difficulty === 'hard' && random() >= 0.85) return block ?? pick();
  return bestFour(scores);
}
export type FourReview = { title: string; explanation: string; alternative: number | null; score: number; grade: 'best' | 'winning' | 'mistake' | 'good' };
export function reviewFour(board: FourBoard, column: number, turn: Mark, scores: FourScores): FourReview {
  const best = bestFour(scores), score = scores[column]!;
  const after = [...board]; after[landing(board, column)!] = turn;
  const alternative = score < scores[best]! ? best : null;
  if (fourOutcome(after).winner === turn) return { title: 'Four in a row!', explanation: 'You connected four discs. That is the winning drop.', alternative: null, score, grade: 'winning' };
  const missed = fourThreats(board, turn)[0];
  const threat = fourThreats(after, other(turn))[0];
  let title = alternative === null ? 'Best move' : score >= 0 ? 'An opportunity missed' : 'A costly drop';
  let explanation: string;
  if (missed !== undefined && column !== missed) explanation = `Column ${missed + 1} would have won immediately. You gave the opponent another turn.`;
  else if (threat !== undefined) explanation = `This leaves an immediate opponent win in column ${threat + 1}. Look for a block before building your own line.`;
  else if (fourThreats(after, turn).length >= 2) { title = 'You found a fork!'; explanation = 'Two different columns now win next turn. The opponent can block only one.'; }
  else if (fourThreats(board, other(turn)).includes(column)) explanation = `You blocked the immediate threat in column ${column + 1}. Now look for a line of your own.`;
  else if (board.every(cell => !cell) && column === 3) explanation = 'The center joins the most potential lines. With perfect follow-up, the first player can force a win from here.';
  else explanation = score > 0 ? 'This keeps a forced win available with accurate follow-up.' : score === 0 ? 'This keeps a draw available against perfect play.' : alternative === null ? 'The position was already losing against perfect play. This is the strongest resistance.' : 'A stronger continuation was available. The opponent can force a win with accurate follow-up.';
  return { title, explanation, alternative, score, grade: alternative === null ? 'best' : score < 0 ? 'mistake' : 'good' };
}
