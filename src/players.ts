import { emptyScores, gameReducer, initialState, loadScores } from './game.ts';
import type { Action, GameState, Scores } from './game.ts';
import { applyScoreEvent, playerName, validId, validateEvent } from './records.ts';
import type { ScoreEvent } from './records.ts';

export const PLAYERS_KEY = 'tic-tac-toe:players:v1';
export type Player = { id: string; token: string; name: string; guest: boolean; scores: Scores; pending: ScoreEvent[] };
export type Players = { activeId: string; players: Player[] };
export type PlayState = Players & { game: GameState; roundId: string; moves: number[] };
export type PlayAction =
  | { type: 'game'; action: Action; roundId?: string }
  | { type: 'switch'; id: string; roundId: string }
  | { type: 'add'; name: string; id: string; token: string; roundId: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'synced'; id: string; scores: Scores; acknowledged: string[] };

export function loadPlayers(raw: string | null, legacy: string | null, createId = () => crypto.randomUUID()): Players {
  try {
    const value = JSON.parse(raw || 'null');
    if (!value || !Array.isArray(value.players)) throw new Error('Missing players');
    const ids = new Set<string>();
    const players: Player[] = value.players.map((p: Player) => {
      if (!validId(p.id) || !validId(p.token) || ids.has(p.id)) throw new Error('Invalid player');
      ids.add(p.id);
      return { id: p.id, token: p.token, name: playerName(p.name), guest: p.guest === true, scores: loadScores(JSON.stringify(p.scores)), pending: Array.isArray(p.pending) ? p.pending.map(validateEvent) : [] };
    });
    if (!players.length) throw new Error('No players');
    return { activeId: players.some(p => p.id === value.activeId) ? value.activeId : players[0].id, players };
  } catch {
    const id = createId();
    return { activeId: id, players: [{ id, token: createId(), name: 'Guest', guest: true, scores: loadScores(legacy), pending: [] }] };
  }
}
export function initialPlayState(players: Players, coach: boolean, roundId: string): PlayState {
  return { ...players, game: initialState(players.players.find(p => p.id === players.activeId)!.scores, coach), roundId, moves: [] };
}
export function playersForStorage(current: Players, stored: string | null): Players {
  if (!stored) return current;
  try {
    const saved = JSON.parse(stored) as Players;
    if (!Array.isArray(saved?.players)) return current;
    const known = new Set(current.players.map(player => player.id));
    return { activeId: current.activeId, players: [...current.players, ...saved.players.filter(player => validId(player?.id) && !known.has(player.id))] };
  } catch { return current; }
}
function switchTo(state: PlayState, player: Player, roundId: string): PlayState {
  return { ...state, activeId: player.id, roundId, moves: [], game: { ...state.game, scores: player.scores, board: Array(9).fill(null), turn: 'X', lastMove: null, analysis: null, reply: null } };
}
export function playReducer(state: PlayState, action: PlayAction): PlayState {
  if (action.type === 'rename') {
    const name = playerName(action.name);
    return { ...state, players: state.players.map(player => player.id === action.id ? { ...player, name } : player) };
  }
  if (action.type === 'switch') {
    const player = state.players.find(p => p.id === action.id);
    return player ? switchTo(state, player, action.roundId) : state;
  }
  if (action.type === 'add') {
    const name = playerName(action.name);
    const duplicate = state.players.find(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase() && !p.guest);
    if (duplicate) return switchTo(state, duplicate, action.roundId);
    const player: Player = { id: action.id, token: action.token, name, guest: false, scores: emptyScores(), pending: [] };
    const players = [...state.players, player];
    return switchTo({ ...state, players }, player, action.roundId);
  }
  if (action.type === 'synced') {
    let activeScores: Scores | undefined;
    const players = state.players.map(player => {
      if (player.id !== action.id) return player;
      const pending = player.pending.filter(e => !action.acknowledged.includes(e.id));
      const scores = pending.reduce(applyScoreEvent, action.scores);
      if (player.id === state.activeId) activeScores = scores;
      return { ...player, scores, pending };
    });
    return { ...state, players, game: activeScores ? { ...state.game, scores: activeScores } : state.game };
  }
  const game = gameReducer(state.game, action.action);
  if (game === state.game) return state;
  const resetting = action.action.type === 'new-round' || action.action.type === 'settings';
  const moves = action.action.type === 'move' ? [...state.moves, action.action.index] : resetting ? [] : state.moves;
  const roundId = resetting ? action.roundId! : state.roundId;
  let event: ScoreEvent | null = null;
  if (action.action.type === 'move' && game.scores !== state.game.scores && game.scores[game.difficulty] !== state.game.scores[game.difficulty]) {
    event = { id: roundId, type: 'round', difficulty: game.difficulty, human: game.human, moves };
  } else if (action.action.type === 'reset-scores') event = { id: action.roundId!, type: 'reset' };
  const players = event ? state.players.map(p => p.id === state.activeId ? { ...p, scores: game.scores, pending: [...p.pending, event!] } : p) : state.players;
  return { ...state, game, players, moves, roundId };
}
