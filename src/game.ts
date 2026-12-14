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

export function evaluateMoves(board: Board, turn: Mark): { index: number; score: number }[] {
  if (outcome(board).winner) return [];
  const copy = [...board];
  const cache = new Map<string, number>();
  return legalMoves(copy).map(index => {
    copy[index] = turn;
    const score = -minimax(copy, other(turn), 1, cache) || 0;
    copy[index] = null;
    return { index, score };
  });
}

export function optimalMove(board: Board, turn: Mark): number | null {
  const moves = evaluateMoves(board, turn);
  return moves.length ? moves.reduce((best, move) => move.score > best.score ? move : best).index : null;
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

export const SQUARE_NAMES = ['top left', 'top middle', 'top right', 'middle left', 'center', 'middle right', 'bottom left', 'bottom middle', 'bottom right'];
export type MoveAnalysis = {
  index: number;
  bestMove: number;
  bestMoves: number[];
  score: number;
  bestScore: number;
  grade: 'winning' | 'best' | 'good' | 'missed-win' | 'mistake' | 'resistance';
  title: string;
  explanation: string;
  projection: 'Forced win' | 'Draw' | 'Forced loss';
  moveNumber: number;
};

// Feedback is synchronous and independent of opponent difficulty. Every claim
// about future outcomes assumes optimal replies, not the AI's random easy moves.
export function analyzeMove(board: Board, index: number, player: Mark): MoveAnalysis | null {
  if (!Number.isInteger(index) || index < 0 || index > 8 || board[index] || outcome(board).winner) return null;
  const moves = evaluateMoves(board, player);
  const played = moves.find(move => move.index === index)!;
  const best = moves.reduce((current, move) => move.score > current.score ? move : current);
  const bestMoves = moves.filter(move => move.score === best.score).map(move => move.index);
  const next = [...board];
  next[index] = player;
  const opponent = other(player);
  const missedWin = immediateMove(board, player);
  const threatBefore = immediateMove(board, opponent);
  const threatAfter = immediateMove(next, opponent);
  const winningThreats = legalMoves(next).filter(square => {
    const threat = [...next];
    threat[square] = player;
    return outcome(threat).winner === player;
  });
  const projection = played.score > 0 ? 'Forced win' : played.score < 0 ? 'Forced loss' : 'Draw';
  let grade: MoveAnalysis['grade'];
  let title: string;
  let explanation: string;
  if (outcome(next).winner === player) {
    grade = 'winning'; title = 'Winning move!';
    explanation = 'You completed three in a row. That’s how you finish a round.';
  } else if (played.score === best.score) {
    grade = best.score < 0 ? 'resistance' : 'best';
    title = best.score < 0 ? 'Best resistance' : 'Best move';
    if (best.score < 0) explanation = 'The position was already losing against perfect play. You chose the move that holds out longest.';
    else if (threatBefore === index) explanation = `You blocked an immediate AI win at ${SQUARE_NAMES[index]}. ${played.score > 0 ? 'A forced win is still available to you.' : 'You kept the game from slipping away.'}`;
    else if (winningThreats.length >= 2) {
      title = 'Nice — you found a fork!';
      explanation = 'Two ways to win next turn! The AI can block only one. You’ve put it in a tough spot.';
    }
    else if (board.every(cell => !cell) && index === 4) explanation = 'The center joins four winning lines. A strong start that keeps a draw available against perfect play.';
    else if (played.score > 0) explanation = 'You kept a forced win available. Keep following through on your threats.';
    else explanation = 'This preserves a draw against perfect play. Stay alert for an opening if the AI slips.';
  } else if (played.score > 0) {
    grade = 'good'; title = 'Good move';
    explanation = 'You still have a forced win, but another move could finish the game sooner.';
  } else if (best.score < 0) {
    grade = 'resistance'; title = 'A tough position';
    explanation = 'The position was already losing against perfect play. Another move would have delayed defeat longer.';
  } else {
    grade = played.score < 0 ? 'mistake' : 'missed-win';
    title = grade === 'mistake' ? 'A costly move' : 'Missed opportunity';
    if (missedWin !== null) explanation = `You could have won immediately at ${SQUARE_NAMES[missedWin]}. ${played.score < 0 ? 'Now the AI can force a win.' : 'This lets the game become a draw with perfect replies.'}`;
    else if (threatAfter !== null) explanation = `This leaves ${SQUARE_NAMES[threatAfter]} open for an immediate AI win. ${best.score > 0 ? 'A winning continuation was available.' : 'Another move would have held a draw.'}`;
    else explanation = played.score < 0 ? `This gives the AI a forced win after accurate replies. ${best.score > 0 ? 'You had a winning continuation.' : 'You could have kept a draw available.'}` : 'You had a forced win, but this move lets the AI hold a draw with perfect replies.';
  }
  return { index, bestMove: best.index, bestMoves, score: played.score, bestScore: best.score, grade, title, explanation, projection, moveNumber: board.filter(Boolean).length + 1 };
}

export type ReplyAnalysis = { index: number; explanation: string; projection: MoveAnalysis['projection'] };
export function explainReply(board: Board, index: number, player: Mark): ReplyAnalysis | null {
  const review = analyzeMove(board, index, player);
  if (!review) return null;
  const next = [...board];
  next[index] = player;
  const threats = legalMoves(next).filter(square => {
    const candidate = [...next];
    candidate[square] = player;
    return outcome(candidate).winner === player;
  });
  const square = SQUARE_NAMES[index];
  let explanation: string;
  if (outcome(next).winner === player) explanation = `The AI took ${square} to complete three in a row. Watch for that line next round.`;
  else if (outcome(next).winner === 'draw') explanation = `The AI filled ${square}, the last open square. Neither side has three in a row, so it’s a draw.`;
  else if (!review.bestMoves.includes(index)) explanation = `The AI chose ${square}, but ${SQUARE_NAMES[review.bestMove]} was stronger. ${review.score > 0 ? 'It still has a winning continuation.' : review.score < 0 ? 'You can now force a win with accurate play.' : 'You can hold a draw with accurate play.'}`;
  else if (immediateMove(board, other(player)) === index) explanation = `The AI blocked your immediate win at ${square}. Try setting up two threats at once so one block isn’t enough.`;
  else if (threats.length >= 2) explanation = `The AI played ${square} to create a fork: two different squares would complete a winning line next turn. One block won’t stop both.`;
  else if (board.every(cell => !cell) && index === 4) explanation = 'The AI opened in the center, which belongs to four winning lines. A corner is a solid reply.';
  else if (index === 4 && review.score === 0) explanation = 'The AI took the center, which joins four winning lines, and kept a draw available against perfect play.';
  else if (review.score > 0) explanation = `The AI chose ${square} to keep a forced win available. That means it can win if it follows up accurately.`;
  else if (review.score < 0) explanation = `The AI chose ${square} as its strongest defense, but you can still force a win with accurate play.`;
  else explanation = `The AI chose ${square} to preserve a draw against perfect play. Keep an eye on its rows, columns, and diagonals.`;
  const projection = review.score > 0 ? 'Forced loss' : review.score < 0 ? 'Forced win' : 'Draw';
  return { index, explanation, projection };
}

export type Score = { wins: number; draws: number; losses: number };
export type Scores = Record<Difficulty, Score>;
export const emptyScores = (): Scores => Object.fromEntries(LEVELS.map(level => [level, { wins: 0, draws: 0, losses: 0 }])) as Scores;
export type GameState = { board: Board; turn: Mark; human: Mark; difficulty: Difficulty; scores: Scores; lastMove: number | null; analysis: MoveAnalysis | null; reply: ReplyAnalysis | null; coachEnabled: boolean };
export type Action =
  | { type: 'move'; index: number; player: Mark }
  | { type: 'new-round' }
  | { type: 'settings'; human?: Mark; difficulty?: Difficulty }
  | { type: 'toggle-coach'; enabled: boolean }
  | { type: 'reset-scores' };
export function initialState(scores = emptyScores(), coachEnabled = true): GameState {
  return { board: emptyBoard(), turn: 'X', human: 'X', difficulty: 'medium', scores, lastMove: null, analysis: null, reply: null, coachEnabled };
}
export function gameReducer(state: GameState, action: Action): GameState {
  if (action.type === 'reset-scores') return { ...state, scores: emptyScores() };
  if (action.type === 'toggle-coach') return { ...state, coachEnabled: action.enabled, analysis: null, reply: null };
  if (action.type === 'new-round' || action.type === 'settings') {
    return { ...state, human: action.type === 'settings' ? action.human ?? state.human : state.human, difficulty: action.type === 'settings' ? action.difficulty ?? state.difficulty : state.difficulty, board: emptyBoard(), turn: 'X', lastMove: null, analysis: null, reply: null };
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
  const analysis = state.coachEnabled && action.player === state.human ? analyzeMove(state.board, action.index, state.human) : state.analysis;
  const reply = state.coachEnabled && action.player !== state.human ? explainReply(state.board, action.index, action.player) : null;
  return { ...state, board, scores, turn: other(state.turn), lastMove: action.index, analysis, reply };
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
