export type Mark = 'X' | 'O';
export type Board = (Mark | null)[];
export type Difficulty = 'easy' | 'medium' | 'hard' | 'impossible';
export const LEVELS: Difficulty[] = ['easy', 'medium', 'hard', 'impossible'];
export const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
export const other = (mark: Mark): Mark => mark === 'X' ? 'O' : 'X';
export const emptyBoard = (): Board => Array<null>(9).fill(null);
export function outcome(board: Board): { winner: Mark | 'draw' | null; line: number[] } {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[b] === board[c]) return { winner: board[a], line };
  }
  return { winner: board.every(Boolean) ? 'draw' : null, line: [] };
}
export const legalMoves = (board: Board): number[] => [4, 0, 2, 6, 8, 1, 3, 5, 7].filter(index => !board[index]);

// Negamax is minimax with the score expressed from the current player's view.
// Terminal scores favor faster wins and postpone losses. A fresh cache per
// search makes scores independent of previous games and selected symbols.
function minimax(board: Board, turn: Mark, depth: number, cache: Map<string, number>): number {
  const { winner } = outcome(board);
  if (winner === 'draw') return 0;
  if (winner) return winner === turn ? 10 - depth : depth - 10;
  const key = board.map(cell => cell || '-').join('') + turn;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  let best = -Infinity;
  for (const index of legalMoves(board)) {
    board[index] = turn;
    best = Math.max(best, -minimax(board, other(turn), depth + 1, cache));
    board[index] = null;
  }
  cache.set(key, best);
  return best;
}

export function optimalMove(board: Board, turn: Mark): number | null {
  if (outcome(board).winner) return null;
  const copy = [...board];
  const cache = new Map<string, number>();
  let bestScore = -Infinity;
  let bestMove: number | null = null;
  for (const index of legalMoves(copy)) {
    copy[index] = turn;
    const score = -minimax(copy, other(turn), 1, cache);
    copy[index] = null;
    if (score > bestScore) { bestScore = score; bestMove = index; }
  }
  return bestMove;
}

function immediateMove(board: Board, turn: Mark): number | null {
  for (const index of legalMoves(board)) {
    const copy = [...board];
    copy[index] = turn;
    if (outcome(copy).winner === turn) return index;
  }
  return null;
}

export function chooseMove(board: Board, turn: Mark, difficulty: Difficulty, random = Math.random): number | null {
  if (outcome(board).winner) return null;
  const moves = legalMoves(board);
  if (!moves.length) return null;
  const pickRandom = () => moves[Math.min(moves.length - 1, Math.max(0, Math.floor(random() * moves.length)))];
  if (difficulty === 'easy') return pickRandom();
  if (difficulty === 'impossible') return optimalMove(board, turn);
  const win = immediateMove(board, turn);
  if (win !== null) return win;
  const block = immediateMove(board, other(turn));
  if (block !== null) return block;
  if (difficulty === 'hard' && random() < 0.85) return optimalMove(board, turn);
  return pickRandom();
}

export type Score = { wins: number; draws: number; losses: number };
export type Scores = Record<Difficulty, Score>;
export const emptyScores = (): Scores => Object.fromEntries(LEVELS.map(level => [level, { wins: 0, draws: 0, losses: 0 }])) as Scores;
export type GameState = { board: Board; turn: Mark; human: Mark; difficulty: Difficulty; scores: Scores; lastMove: number | null };
export type Action =
  | { type: 'move'; index: number; player: Mark }
  | { type: 'new-round' }
  | { type: 'settings'; human?: Mark; difficulty?: Difficulty }
  | { type: 'reset-scores' };
export function initialState(scores = emptyScores()): GameState {
  return { board: emptyBoard(), turn: 'X', human: 'X', difficulty: 'medium', scores, lastMove: null };
}
export function gameReducer(state: GameState, action: Action): GameState {
  if (action.type === 'reset-scores') return { ...state, scores: emptyScores() };
  if (action.type === 'new-round' || action.type === 'settings') {
    return { ...state, human: action.type === 'settings' ? action.human ?? state.human : state.human, difficulty: action.type === 'settings' ? action.difficulty ?? state.difficulty : state.difficulty, board: emptyBoard(), turn: 'X', lastMove: null };
  }
  if (action.player !== state.turn || !Number.isInteger(action.index) || action.index < 0 || action.index > 8 || state.board[action.index] || outcome(state.board).winner) return state;
  const board = [...state.board];
  board[action.index] = action.player;
  const { winner } = outcome(board);
  const scores = { ...state.scores };
  if (winner) {
    const field = winner === 'draw' ? 'draws' : winner === state.human ? 'wins' : 'losses';
    scores[state.difficulty] = { ...scores[state.difficulty], [field]: scores[state.difficulty][field] + 1 };
  }
  return { ...state, board, scores, turn: other(state.turn), lastMove: action.index };
}

export function loadScores(raw: string | null): Scores {
  try {
    const saved: unknown = JSON.parse(raw || 'null');
    if (!saved || typeof saved !== 'object') return emptyScores();
    const scores = emptyScores();
    for (const level of LEVELS) {
      const entry = (saved as Record<string, unknown>)[level];
      if (!entry || typeof entry !== 'object') continue;
      for (const field of ['wins', 'draws', 'losses'] as const) {
        const value = (entry as Record<string, unknown>)[field];
        if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) scores[level][field] = value;
      }
    }
    return scores;
  } catch { return emptyScores(); }
}
