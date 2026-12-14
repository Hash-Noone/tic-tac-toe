import React, { useEffect, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, TooltipProvider } from '@devin/ds-kit';
import '@devin/ds-kit/styles.css';
import './style.css';
import { chooseMove, gameReducer, initialState, LEVELS, loadScores, other, outcome } from './game.ts';
import type { Difficulty, Mark } from './game.ts';

const details: Record<Difficulty, { label: string; hint: string; title: string; description: string }> = {
  easy: { label: 'Easy', hint: 'A friendly warm-up', title: 'Room to find your rhythm.', description: 'The AI plays random legal moves. Take your time, spot a line, and enjoy a few easy wins.' },
  medium: { label: 'Medium', hint: 'A little more thoughtful', title: 'A worthy little opponent.', description: 'The AI takes a win and blocks yours when it can. Watch for a chance to set up two threats at once.' },
  hard: { label: 'Hard', hint: 'Bring your best moves', title: 'Almost always one step ahead.', description: 'The AI usually chooses the best move, with an occasional opening for you. Make every square count.' },
  impossible: { label: 'Impossible', hint: 'Perfect play. No exceptions.', title: 'Unbeatable. Not undrawable.', description: 'Minimax explores every possible continuation and picks an optimal move. Play perfectly and you can earn a draw.' },
};
const STORAGE_KEY = 'tic-tac-toe:scores:v1';
function readSavedScores() {
  try { return loadScores(localStorage.getItem(STORAGE_KEY)); }
  catch { return loadScores(null); }
}

function Symbol({ mark, className = '' }: { mark: Mark; className?: string }) {
  return <svg className={`symbol symbol-${mark.toLowerCase()} ${className}`} viewBox="0 0 80 80" fill="none" aria-hidden="true">
    {mark === 'X' ? <path d="m20 20 40 40m0-40L20 60" /> : <circle cx="40" cy="40" r="25" />}
  </svg>;
}
function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 12h16m-6-6 6 6-6 6" /></svg>; }
function App() {
  const [state, dispatch] = useReducer(gameReducer, undefined, () => initialState(readSavedScores()));
  const [rulesOpen, setRulesOpen] = useState(false);
  const { board, human, turn, difficulty, scores, lastMove } = state;
  const { winner, line } = outcome(board);
  const thinking = !winner && turn !== human;
  const isEmpty = board.every(cell => cell === null);
  const computer = other(human);
  const currentLevel = details[difficulty];
  const score = scores[difficulty];
  const status = winner === 'draw' ? 'A well-played draw.' : winner === human ? 'That’s your win!' : winner ? 'The AI takes this one.' : thinking ? 'AI is thinking' : 'Your move.';
  const substatus = winner ? 'A new board, a fresh chance.' : thinking ? 'Finding its next move…' : isEmpty ? `${human === 'X' ? 'You go first' : 'Your turn'}. Pick any open square.` : 'Make your next move count.';

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(scores)); } catch { /* Storage is optional. */ }
  }, [scores]);
  useEffect(() => {
    if (!thinking) return;
    const timer = window.setTimeout(() => {
      const index = chooseMove(board, computer, difficulty);
      if (index !== null) dispatch({ type: 'move', index, player: computer });
    }, 480);
    return () => window.clearTimeout(timer);
  }, [board, computer, difficulty, thinking]);

  return <TooltipProvider><div className="app-shell">
    <header className="site-header">
      <a className="brand" href="/" aria-label="Tic-tac-toe home"><span className="brand-marks"><Symbol mark="X" /><Symbol mark="O" /></span><span>tic-tac-toe<span className="brand-period">.</span></span></a>
      <button className="rules-toggle" onClick={() => setRulesOpen(!rulesOpen)} aria-expanded={rulesOpen} aria-controls="rules"><span className="question-icon">?</span> How to play</button>
    </header>
    {rulesOpen && <section className="rules" id="rules" aria-label="How to play"><strong>Three in a row. You know the drill.</strong><p>Take turns placing your mark. Connect three horizontally, vertically, or diagonally to win. X always starts. A full board without a winner is a draw. Changing difficulty or your mark starts a fresh round; scores are saved separately for each difficulty on this device.</p></section>}
    <main className="main-layout">
      <section className="setup" aria-label="Game settings">
        <div className="eyebrow"><span /> THE CLASSIC. A NEW CHALLENGE.</div>
        <h1>Small board.<br /><span>Big challenge.</span></h1>
        <p className="intro">You, nine squares, and a mind to match.<br className="desktop-break" /> How far can you take it?</p>
        <fieldset className="difficulty-picker"><legend>01 <span>Choose your challenge</span></legend>
          <div className="levels">{LEVELS.map((level, index) => <button key={level} className={`level ${difficulty === level ? 'selected' : ''}`} aria-pressed={difficulty === level} onClick={() => dispatch({ type: 'settings', difficulty: level })}>
            <span className="level-bars" aria-hidden="true">{[0, 1, 2, 3].map(bar => <i className={bar <= index ? 'filled' : ''} key={bar} />)}</span>
            <span className="level-copy"><strong>{details[level].label}</strong><span>{details[level].hint}</span></span>
            <span className="radio-indicator" aria-hidden="true" />
          </button>)}</div>
        </fieldset>
        <fieldset className="mark-picker"><legend>02 <span>Make your mark</span></legend><div className="mark-row">
          <div className="mark-options">{(['X', 'O'] as const).map(mark => <button key={mark} className={human === mark ? 'selected' : ''} aria-pressed={human === mark} aria-label={`Play as ${mark}`} onClick={() => dispatch({ type: 'settings', human: mark })}><Symbol mark={mark} /><span>{mark}</span></button>)}</div>
          <p>X goes first.<br /><span>{human === 'X' ? 'That’s you.' : 'The AI starts.'}</span></p>
        </div></fieldset>
        <p className="settings-note">Changing a setting starts a new round.</p>
      </section>
      <section className="play-area" aria-label="Play tic-tac-toe">
        <div className="game-card">
          <div className="game-topline"><span>YOU <Symbol mark={human} /></span><span className="versus">VS</span><span><Symbol mark={computer} /> AI · {currentLevel.label.toUpperCase()}</span></div>
          <div className="game-status" role="status" aria-live="polite" aria-atomic="true"><h2>{status}{thinking && <span className="thinking-dots" aria-hidden="true">…</span>}</h2><p>{substatus}</p></div>
          <div className={`board ${winner ? 'finished' : ''}`} role="group" aria-label="Tic-tac-toe board" aria-busy={thinking}>
            {board.map((cell, index) => <button key={index} className={`square ${cell ? 'occupied' : 'empty'} ${line.includes(index) ? 'winning' : ''} ${lastMove === index ? 'last-move' : ''}`} aria-label={`Row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}: ${cell || 'empty'}`} disabled={!!cell || !!winner || thinking} onClick={() => dispatch({ type: 'move', index, player: human })}>
              {cell ? <Symbol mark={cell} /> : <Symbol mark={human} className="ghost-mark" />}
            </button>)}
          </div>
          <Button className="new-round" onClick={() => dispatch({ type: 'new-round' })} variant="secondary">{winner ? 'Play again' : 'New round'}<Arrow /></Button>
        </div>
        <div className="score-header"><span>THE SCORE <span> / {currentLevel.label}</span></span><button onClick={() => dispatch({ type: 'reset-scores' })} aria-label="Reset scores for all difficulties">Reset scores</button></div>
        <div className="scoreboard" aria-label={`${currentLevel.label} scores`}><div><strong>{score.wins}</strong><span>You</span></div><div><strong>{score.draws}</strong><span>Draws</span></div><div><strong>{score.losses}</strong><span>AI</span></div></div>
      </section>
    </main>
    <aside className="insight" aria-live="polite"><span className="insight-icon" aria-hidden="true">↳</span><div><strong>{currentLevel.title}</strong><p>{currentLevel.description}</p></div><span className="insight-label">A LITTLE STRATEGY</span></aside>
    <footer><span>A little less scrolling. A little more strategy.</span><a href="https://app.devin.ai/sessions/cb3198e0530e4486b3bbce645c27d0b8" target="_blank" rel="noreferrer">Request changes <span aria-hidden="true">↗</span></a></footer>
  </div></TooltipProvider>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
