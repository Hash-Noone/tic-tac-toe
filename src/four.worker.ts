import init, { Position, Solver } from 'connect-four-ai-wasm';
import wasmUrl from 'connect-four-ai-wasm/connect_four_ai_wasm_bg.wasm?url';
import { fourPosition, fourOutcome } from './four.ts';

const ready = init({ module_or_path: wasmUrl }).then(() => new Solver());
self.onmessage = async (event: MessageEvent<{ moves: number[] }>) => {
  try {
    const { moves } = event.data;
    const { board } = fourPosition(moves);
    if (fourOutcome(board).winner) throw new Error('The round is already finished.');
    const solver = await ready;
    const position = Position.fromMoves(moves.map(c => c + 1).join(''));
    try { self.postMessage({ scores: solver.getAllMoveScores(position).map(score => score ?? null) }); }
    finally { position.free(); }
  } catch { self.postMessage({ error: 'The analysis engine could not load. Retry to continue.' }); }
};
