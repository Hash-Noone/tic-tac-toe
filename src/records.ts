import { emptyBoard, emptyScores, LEVELS, other, outcome } from './game.ts';
import type { Difficulty, Mark, Scores, Score } from './game.ts';
import { fourPosition, fourOutcome } from './four.ts';

export const RANKED_LEVELS = ['easy', 'medium', 'hard'] as const;
export type RankedLevel = typeof RANKED_LEVELS[number];
export type GameKind = 'tic-tac-toe' | 'four-in-a-row';
export type ScoreEvent = ({ id: string; type: 'round'; difficulty: Difficulty; human: Mark; moves: number[] } | { id: string; type: 'reset' }) & { game?: GameKind };
export type LeaderboardEntry = { id: string; name: string; wins: number; draws: number; losses: number; points: number; rank: number };
export const validId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function newId(): string {
  // getRandomValues also works over local-network HTTP, unlike randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function playerName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Enter a player name.');
  const name = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!name || [...name].length > 24 || /[\p{Cc}\p{Cf}]/u.test(name)) throw new Error('Use a name with 1–24 visible characters.');
  return name;
}
export function roundResult(event: Extract<ScoreEvent, { type: 'round' }>): keyof Score {
  if (!LEVELS.includes(event.difficulty) || !['X', 'O'].includes(event.human) || !Array.isArray(event.moves)) throw new Error('Invalid round.');
  if (event.game === 'four-in-a-row') {
    const { board } = fourPosition(event.moves);
    const result = fourOutcome(board).winner;
    if (!result) throw new Error('Only completed rounds count.');
    return result === 'draw' ? 'draws' : result === event.human ? 'wins' : 'losses';
  }
  if (event.moves.length > 9) throw new Error('Invalid round.');
  const board = emptyBoard();
  let turn: Mark = 'X';
  for (const index of event.moves) {
    if (!Number.isInteger(index) || index < 0 || index > 8 || board[index] || outcome(board).winner) throw new Error('Invalid move history.');
    board[index] = turn;
    turn = other(turn);
  }
  const result = outcome(board).winner;
  if (!result) throw new Error('Only completed rounds count.');
  return result === 'draw' ? 'draws' : result === event.human ? 'wins' : 'losses';
}
export function validateEvent(value: unknown): ScoreEvent {
  if (!value || typeof value !== 'object') throw new Error('Invalid score event.');
  const event = value as ScoreEvent;
  if (!validId(event.id) || !['round', 'reset'].includes(event.type)) throw new Error('Invalid score event.');
  if (event.game !== undefined && event.game !== 'tic-tac-toe' && event.game !== 'four-in-a-row') throw new Error('Invalid game.');
  const game = event.game ? { game: event.game } : {};
  if (event.type === 'reset') return { id: event.id.toLowerCase(), type: 'reset', ...game };
  roundResult(event);
  return { id: event.id.toLowerCase(), type: 'round', difficulty: event.difficulty, human: event.human, moves: [...event.moves], ...game };
}
export function applyScoreEvent(scores: Scores, event: ScoreEvent): Scores {
  if (event.type === 'reset') return emptyScores();
  const field = roundResult(event);
  return { ...scores, [event.difficulty]: { ...scores[event.difficulty], [field]: scores[event.difficulty][field] + 1 } };
}
