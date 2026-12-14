import React, { useEffect, useState } from 'react';
import { LEVELS, other } from './game.ts';
import type { Difficulty, Mark, Scores } from './game.ts';
import { bestFour, chooseFour, fourOutcome, fourPosition, fourThreats, landing, reviewFour } from './four.ts';
import type { FourReview, FourScores } from './four.ts';
import { newId } from './records.ts';
import type { ScoreEvent } from './records.ts';
import { Leaderboard } from './leaderboard.tsx';

const labels = { easy: 'Random legal drops', medium: 'Wins, blocks, and a little luck', hard: 'Usually optimal, occasionally human', impossible: 'Exact perfect-play solver' };
type Round = { moves: number[]; id: string; human: Mark; difficulty: Difficulty; review: FourReview | null; reply: string | null };
const freshRound = (human: Mark = 'X', difficulty: Difficulty = 'medium'): Round => ({ moves: [], id: newId(), human, difficulty, review: null, reply: null });

export function FourGame({ playerId, playerName, scores, refresh, coachEnabled, onToggleCoach, onEvent }: {
  playerId: string; playerName: string; scores: Scores; refresh: number; coachEnabled: boolean; onToggleCoach: () => void; onEvent: (event: ScoreEvent) => void;
}) {
  const [round, setRound] = useState(freshRound);
  const [evaluation, setEvaluation] = useState<{ key: string; scores: FourScores } | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => { setRound(previous => ({ ...previous, review: null, reply: null })); }, [coachEnabled]);
  const { board, turn } = fourPosition(round.moves);
  const { winner, line } = fourOutcome(board);
  const thinking = !winner && turn !== round.human;
  const key = round.moves.join(',');
  const needsAnalysis = !winner && (coachEnabled || thinking && ['hard', 'impossible'].includes(round.difficulty));
  const ready = !needsAnalysis || evaluation?.key === key;
  const moveScores = evaluation?.key === key ? evaluation.scores : null;
  useEffect(() => {
    if (!needsAnalysis) return;
    setError('');
    let current = true;
    const worker = new Worker(new URL('./four.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = event => {
      if (!current) return;
      if (event.data.error) setError(event.data.error);
      else setEvaluation({ key, scores: event.data.scores });
    };
    worker.onerror = () => { if (current) setError('The analysis engine could not load. Retry to continue.'); };
    worker.postMessage({ moves: round.moves });
    return () => { current = false; worker.terminate(); };
  }, [key, needsAnalysis, retry]);
  function drop(column: number, mark: Mark) {
    if (winner || mark !== turn || !ready) return;
    const index = landing(board, column);
    if (index === null) return;
    const moves = [...round.moves, column];
    const after = [...board]; after[index] = mark;
    let review = round.review, reply = round.reply;
    if (coachEnabled && moveScores) {
      if (mark === round.human) { review = reviewFour(board, column, mark, moveScores); reply = null; }
      else {
        const score = moveScores[column]!;
        const reason = fourOutcome(after).winner === mark ? 'It completed four in a row.' : fourThreats(board, other(mark)).includes(column) ? 'It blocked your immediate winning drop.' : fourThreats(after, mark).length >= 2 ? 'It created two winning threats. A single block cannot stop both.' : score < Math.max(...moveScores.filter((v): v is number => v !== null)) ? 'It left a stronger continuation available in another column.' : score > 0 ? 'It kept a forced win available.' : score === 0 ? 'It kept a draw available against perfect play.' : 'It chose its strongest resistance in a losing position.';
        reply = `The AI dropped in column ${column + 1}. ${reason}`;
      }
    }
    setRound({ ...round, moves, review, reply });
    if (fourOutcome(after).winner) onEvent({ id: round.id, game: 'four-in-a-row', type: 'round', human: round.human, difficulty: round.difficulty, moves });
  }
  useEffect(() => {
    if (!thinking || !ready || error && needsAnalysis) return;
    const timer = window.setTimeout(() => drop(chooseFour(board, turn, round.difficulty, moveScores), turn), 420);
    return () => window.clearTimeout(timer);
  }, [key, thinking, ready, round.difficulty, round.human, moveScores, error, needsAnalysis]);
  function restart(human = round.human, difficulty = round.difficulty) { setRound(freshRound(human, difficulty)); }
  const score = scores[round.difficulty];
  const exactScore = moveScores ? moveScores[bestFour(moveScores)]! * (turn === round.human ? 1 : -1) : null;
  const result = winner === 'draw' ? 'A well-played draw.' : winner === round.human ? 'That’s your win!' : winner ? 'The AI takes this one.' : thinking ? 'AI is thinking…' : !ready ? 'Reading the board…' : 'Your drop.';
  const positionLabel = winner ? winner === 'draw' ? 'Draw' : winner === round.human ? 'You won' : 'AI won' : exactScore === null ? 'Analyzing the position…' : exactScore > 0 ? 'You can force a win' : exactScore < 0 ? 'AI can force a win' : 'Draw with perfect play';
  const coach = (className: string) => <aside className={`move-coach ${className}`} aria-label="Four in a Row move coach">
    <div className="coach-heading"><strong>AI move coach</strong><button className={`coach-switch ${coachEnabled ? 'is-on' : ''}`} role="switch" aria-checked={coachEnabled} aria-label="AI move coach" onClick={onToggleCoach}><span aria-hidden="true" />{coachEnabled ? 'On' : 'Off'}</button></div>
    {coachEnabled && <div className="coach-evaluation"><div className={`evaluation-track ${exactScore !== null && exactScore > 0 ? 'position-win' : exactScore !== null && exactScore < 0 ? 'position-loss' : ''}`} aria-hidden="true"><span /></div><span>{positionLabel}</span></div>}
    <div className="coach-feedback" role="status" aria-live="polite" tabIndex={0} aria-label="Move explanations">
      {!coachEnabled ? <div className="coach-bubble"><h3>Play your way.</h3><p>Coaching is off. The AI opponent keeps playing.</p></div> : <>
        <div className="coach-bubble"><h3>{round.review?.title ?? 'A bigger board. A deeper game.'}</h3><p>{round.review?.explanation ?? 'Drop a disc into any open column. I’ll explain your move, the AI’s reply, and stronger alternatives.'}</p>{round.review?.alternative !== null && round.review?.alternative !== undefined && <p className="coach-alternative"><strong>Better on that turn:</strong> column {round.review.alternative + 1}.</p>}</div>
        {round.reply && <div className="coach-bubble coach-reply"><strong>Why the AI moved there</strong><p>{round.reply}</p></div>}
      </>}
    </div>
    {coachEnabled && <p className="coach-footnote">Exact full-game analysis, running on your device. The first player has a winning advantage with perfect play.</p>}
  </aside>;
  return <>
    <main className="main-layout four-layout">
      <section className="setup" aria-label="Four in a Row settings"><div className="eyebrow"><span /> SEVEN COLUMNS. ENDLESS POSSIBILITIES.</div><h1>Drop in.<br /><span>Think ahead.</span></h1><p className="intro">Same rivalry. A little more gravity.<br />Connect four before the AI does.</p>
        <fieldset className="difficulty-picker"><legend>01 <span>Choose your challenge</span></legend><div className="levels">{LEVELS.map((level, i) => <button key={level} className={`level ${round.difficulty === level ? 'selected' : ''}`} aria-pressed={round.difficulty === level} onClick={() => restart(round.human, level)}><span className="level-bars" aria-hidden="true">{[0, 1, 2, 3].map(n => <i className={n <= i ? 'filled' : ''} key={n} />)}</span><span className="level-copy"><strong>{level[0].toUpperCase() + level.slice(1)}</strong><span>{labels[level]}</span></span><span className="radio-indicator" aria-hidden="true" /></button>)}</div></fieldset>
        <fieldset className="mark-picker"><legend>02 <span>Choose your disc</span></legend><div className="mark-row"><div className="mark-options">{(['X', 'O'] as const).map(mark => <button key={mark} className={round.human === mark ? 'selected' : ''} aria-pressed={round.human === mark} aria-label={`Play ${mark === 'X' ? 'coral, first' : 'sage, second'}`} onClick={() => restart(mark)}><span className={`disc disc-${mark.toLowerCase()}`} aria-hidden="true" /><span>{mark === 'X' ? 'First' : 'Second'}</span></button>)}</div><p>Coral goes first.<br /><span>{round.human === 'X' ? 'That’s you.' : 'The AI starts.'}</span></p></div></fieldset><p className="settings-note">Changing a setting starts a new round.</p>{coach('coach-desktop')}
      </section>
      <section className="play-area" aria-label="Play Four in a Row"><div className="game-card four-card"><div className="game-topline"><span>YOU <span className={`disc disc-${round.human.toLowerCase()}`} /></span><span className="versus">VS</span><span>AI · {round.difficulty.toUpperCase()}</span></div><div className="game-status" role="status" aria-live="polite"><h2>{result}</h2><p>{winner ? 'A new board, a fresh chance.' : 'Choose a column. Your disc falls to the lowest open space.'}</p></div>{coach('coach-mobile')}
        {error && needsAnalysis && <p role="alert" className="engine-error">{error} <button className="text-button" onClick={() => { setEvaluation(null); setRetry(n => n + 1); }}>Retry analysis</button></p>}
        <div className="four-column-buttons" role="group" aria-label="Drop a disc">{Array.from({ length: 7 }, (_, c) => <button key={c} disabled={!!winner || thinking || !ready || landing(board, c) === null} aria-label={`Drop in column ${c + 1}`} onClick={() => drop(c, round.human)}><span aria-hidden="true">↓</span><small>{c + 1}</small></button>)}</div>
        <div className="four-board" role="group" aria-label="Four in a Row board" aria-busy={thinking || !ready}>{board.map((cell, i) => <div key={i} className={`four-slot ${cell ? `disc-${cell.toLowerCase()} occupied` : ''} ${line.includes(i) ? 'four-winning' : ''}`} aria-label={`Row ${Math.floor(i / 7) + 1}, column ${i % 7 + 1}: ${cell === 'X' ? 'coral' : cell === 'O' ? 'sage' : 'empty'}`}><span />{cell && <span className="sr-only">{cell}</span>}</div>)}</div>
        <button className="four-new-round" onClick={() => restart()}>{winner ? 'Play again' : 'New round'} <span aria-hidden="true">↗</span></button>
      </div><div className="score-header"><span>{playerName.toUpperCase()}’S SCORE <span> / {round.difficulty}</span></span><button onClick={() => onEvent({ id: newId(), type: 'reset', game: 'four-in-a-row' })}>Reset my scores</button></div><div className="scoreboard" aria-label={`${playerName}’s Four in a Row scores`}><div><strong>{score.wins}</strong><span>{playerName}</span></div><div><strong>{score.draws}</strong><span>Draws</span></div><div><strong>{score.losses}</strong><span>AI</span></div></div></section>
    </main>
    <Leaderboard game="four-in-a-row" activeId={playerId} refresh={refresh} />
    <aside className="insight"><span className="insight-icon" aria-hidden="true">↳</span><div><strong>Perfect doesn’t mean unbeatable here.</strong><p>Unlike tic-tac-toe, Four in a Row gives the first player a forced win with perfect play. Impossible always chooses an optimal move, whether attacking or defending.</p></div></aside>
  </>;
}
