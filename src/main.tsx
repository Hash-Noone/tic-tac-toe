import React, { useEffect, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, TooltipProvider } from '@devin/ds-kit';
import '@devin/ds-kit/styles.css';
import './style.css';
import { chooseMove, LEVELS, other, outcome, SQUARE_NAMES } from './game.ts';
import type { Action, Difficulty, Mark, MoveAnalysis, ReplyAnalysis, Scores } from './game.ts';
import { initialPlayState, loadPlayers, mergeLegacyGuests, PLAYERS_KEY, LEGACY_PLAYERS_KEY, playersForStorage, playReducer } from './players.ts';
import { newId, playerName } from './records.ts';
import { api, Leaderboard } from './leaderboard.tsx';
import { FourGame } from './four-game.tsx';
import type { GameKind } from './records.ts';

const details: Record<Difficulty, { label: string; hint: string; title: string; description: string }> = {
  easy: { label: 'Easy', hint: 'A friendly warm-up', title: 'Room to find your rhythm.', description: 'The AI plays random legal moves. Take your time, spot a line, and enjoy a few easy wins.' },
  medium: { label: 'Medium', hint: 'A little more thoughtful', title: 'A worthy little opponent.', description: 'The AI takes a win and blocks yours when it can. Watch for a chance to set up two threats at once.' },
  hard: { label: 'Hard', hint: 'Bring your best moves', title: 'Almost always one step ahead.', description: 'The AI usually chooses the best move, with an occasional opening for you. Make every square count.' },
  impossible: { label: 'Impossible', hint: 'Perfect play. No exceptions.', title: 'Unbeatable. Not undrawable.', description: 'Minimax explores every possible continuation and picks an optimal move. Play perfectly and you can earn a draw.' },
};
const STORAGE_KEY = 'tic-tac-toe:scores:v1';
const COACH_KEY = 'tic-tac-toe:coach:v1';
function readPlayers() {
  try {
    const raw = localStorage.getItem(PLAYERS_KEY), previous = localStorage.getItem(LEGACY_PLAYERS_KEY);
    const players = loadPlayers(raw ?? previous, localStorage.getItem(STORAGE_KEY));
    return raw && previous ? mergeLegacyGuests(players, loadPlayers(previous, null)) : players;
  }
  catch { return loadPlayers(null, null); }
}
function readCoachEnabled() {
  try { return localStorage.getItem(COACH_KEY) !== 'off'; }
  catch { return true; }
}

function Symbol({ mark, className = '' }: { mark: Mark; className?: string }) {
  return <svg className={`symbol symbol-${mark.toLowerCase()} ${className}`} viewBox="0 0 80 80" fill="none" aria-hidden="true">
    {mark === 'X' ? <path d="m20 20 40 40m0-40L20 60" /> : <circle cx="40" cy="40" r="25" />}
  </svg>;
}
function Arrow() { return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 12h16m-6-6 6 6-6 6" /></svg>; }
function MoveCoach({ analysis, reply, enabled, onToggle, className, result }: { analysis: MoveAnalysis | null; reply: ReplyAnalysis | null; enabled: boolean; onToggle: () => void; className: string; result: string | null }) {
  const alternative = analysis && !analysis.bestMoves.includes(analysis.index);
  const projection = reply?.projection ?? analysis?.projection;
  const position = projection === 'Forced win' ? 'win' : projection === 'Forced loss' ? 'loss' : 'draw';
  const positionLabel = result ?? (!projection ? 'Make a move for analysis' : projection === 'Forced win' ? 'You can force a win' : projection === 'Forced loss' ? 'AI can force a win' : 'Draw with perfect play');
  return <aside className={`move-coach ${className} ${analysis ? `grade-${analysis.grade}` : ''}`} aria-label="AI move coach">
    <div className="coach-heading"><svg className="coach-avatar" width="28" height="28" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="4" y="7" width="24" height="21" rx="8" /><path d="M16 7V3m-3 0h6M11 22q5 4 10 0" /><circle cx="11" cy="15" r="1.5" /><circle cx="21" cy="15" r="1.5" /></svg><strong>AI move coach</strong><button className={`coach-switch ${enabled ? 'is-on' : ''}`} role="switch" aria-checked={enabled} aria-label="AI move coach" onClick={onToggle}><span aria-hidden="true" />{enabled ? 'On' : 'Off'}</button></div>
    {enabled && <div className="coach-evaluation" aria-label={`${result ? 'Round result' : 'Perfect-play position'}: ${positionLabel}`}><div className={`evaluation-track position-${position}`} aria-hidden="true"><span /></div><span>{positionLabel}</span></div>}
    <div className="coach-feedback" role="status" aria-live="polite" aria-atomic="true" tabIndex={0} aria-label="Move explanations">
      <div className="coach-bubble">
      {!enabled ? <><h3>Play your way.</h3><p>Coaching is off. Your AI opponent keeps playing. Turn me on whenever you’d like a second opinion.</p></> : analysis ? <>
        <div className="coach-move">Move {analysis.moveNumber} · You played {SQUARE_NAMES[analysis.index]}</div>
        <h3>{analysis.title}</h3><p>{analysis.explanation}</p>
        {alternative && <p className="coach-alternative"><strong>Better on that turn:</strong> {SQUARE_NAMES[analysis.bestMove]} <span>(row {Math.floor(analysis.bestMove / 3) + 1}, column {analysis.bestMove % 3 + 1})</span></p>}
        <div className="coach-projection">{analysis.grade === 'winning' ? 'Outcome: ' : 'With perfect play: '}<strong>{analysis.grade === 'winning' ? 'You won' : analysis.projection}</strong></div>
      </> : <><h3>A second pair of eyes.</h3><p>Good luck, have fun — I’ll explain each move as you play, and point out stronger alternatives.</p></>}
      </div>
      {enabled && reply && <div className="coach-bubble coach-reply"><strong>Why the AI moved there</strong><p>{reply.explanation}</p></div>}
    </div>
    {enabled && <p className="coach-footnote">Instant analysis against perfect play, on every difficulty.</p>}
  </aside>;
}
function App() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [gameKind, setGameKind] = useState<GameKind>('tic-tac-toe');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('strategy:theme:v1', theme); } catch { /* Theme still works without storage. */ }
  }, [theme]);
  const [play, send] = useReducer(playReducer, undefined, () => initialPlayState(readPlayers(), readCoachEnabled(), newId()));
  const state = play.game;
  const dispatch = (action: Action) => send({ type: 'game', action, roundId: newId() });
  const activePlayer = play.players.find(player => player.id === play.activeId)!;
  const [addingPlayer, setAddingPlayer] = useState<false | 'add' | 'rename'>(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [syncErrors, setSyncErrors] = useState<Record<string, string>>({});
  const [syncing, setSyncing] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [retrySync, setRetrySync] = useState(0);
  const [storageError, setStorageError] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const { board, human, turn, difficulty, scores, lastMove, analysis, reply, coachEnabled } = state;
  const toggleCoach = () => dispatch({ type: 'toggle-coach', enabled: !coachEnabled });
  const { winner, line } = outcome(board);
  const coachResult = winner ? winner === 'draw' ? 'Draw' : winner === human ? 'You won' : 'AI won' : null;
  const thinking = !winner && turn !== human;
  const isEmpty = board.every(cell => cell === null);
  const computer = other(human);
  const currentLevel = details[difficulty];
  const score = scores[difficulty];
  const status = winner === 'draw' ? 'A well-played draw.' : winner === human ? 'That’s your win!' : winner ? 'The AI takes this one.' : thinking ? 'AI is thinking' : 'Your move.';
  const substatus = winner ? 'A new board, a fresh chance.' : thinking ? 'Finding its next move…' : isEmpty ? `${human === 'X' ? 'You go first' : 'Your turn'}. Pick any open square.` : 'Make your next move count.';

  useEffect(() => {
    try { localStorage.setItem(PLAYERS_KEY, JSON.stringify(playersForStorage(play, localStorage.getItem(PLAYERS_KEY)))); setStorageError(false); } catch { setStorageError(true); }
  }, [play.activeId, play.players]);
  const syncKey = play.players.filter(player => !player.guest).map(player => `${player.id}:${encodeURIComponent(player.name)}:${player.pending.map(event => event.id).join(',')}`).join('|');
  useEffect(() => {
    const controller = new AbortController();
    const players = play.players.filter(player => !player.guest);
    setSyncing(players.length > 0);
    Promise.all(players.map(async player => {
      try {
        const registered = await api<{ scores: Scores; fourScores: Scores }>('/api/players', { method: 'POST', body: JSON.stringify({ id: player.id, token: player.token, name: player.name }), signal: controller.signal });
        const result = player.pending.length ? await api<{ scores: Scores; fourScores: Scores; acknowledged: string[] }>(`/api/players/${player.id}/events`, { method: 'POST', headers: { Authorization: `Bearer ${player.token}` }, body: JSON.stringify({ events: player.pending.slice(0, 50) }), signal: controller.signal }) : { scores: registered.scores, fourScores: registered.fourScores, acknowledged: [] };
        if (controller.signal.aborted) return;
        send({ type: 'synced', id: player.id, scores: result.scores, fourScores: result.fourScores, acknowledged: result.acknowledged });
        setSyncErrors(previous => ({ ...previous, [player.id]: '' }));
        setRefresh(value => value + 1);
      } catch (error) {
        if (!controller.signal.aborted) setSyncErrors(previous => ({ ...previous, [player.id]: error instanceof TypeError || error instanceof SyntaxError ? 'Connection unavailable. Scores are saved here and will sync when you reconnect.' : (error as Error).message }));
      }
    })).finally(() => { if (!controller.signal.aborted) setSyncing(false); });
    return () => controller.abort();
  }, [syncKey, retrySync]);
  useEffect(() => {
    const retry = () => { setRetrySync(value => value + 1); setRefresh(value => value + 1); };
    const timer = window.setInterval(retry, 30000);
    window.addEventListener('online', retry);
    return () => { window.clearInterval(timer); window.removeEventListener('online', retry); };
  }, []);
  useEffect(() => {
    try { localStorage.setItem(COACH_KEY, coachEnabled ? 'on' : 'off'); } catch { /* Storage is optional. */ }
  }, [coachEnabled]);
  useEffect(() => {
    if (!thinking || gameKind !== 'tic-tac-toe') return;
    const timer = window.setTimeout(() => {
      const index = chooseMove(board, computer, difficulty);
      if (index !== null) dispatch({ type: 'move', index, player: computer });
    }, 480);
    return () => window.clearTimeout(timer);
  }, [board, computer, difficulty, thinking, gameKind]);

  return <TooltipProvider><div className="app-shell">
    <header className="site-header">
      <a className="brand" href="/" aria-label="Tic-tac-toe home"><span className="brand-marks"><Symbol mark="X" /><Symbol mark="O" /></span><span>tic-tac-toe<span className="brand-period">.</span></span></a>
      <div className="header-actions"><button className="theme-toggle" aria-pressed={theme === 'dark'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span> {theme === 'dark' ? 'Light mode' : 'Dark mode'}</button><button className="rules-toggle" onClick={() => setRulesOpen(!rulesOpen)} aria-expanded={rulesOpen} aria-controls="rules"><span className="question-icon">?</span> How to play</button></div>
    </header>
    <nav className="game-selector" aria-label="Choose a game">{(['tic-tac-toe', 'four-in-a-row'] as const).map(game => <button key={game} aria-pressed={gameKind === game} onClick={() => { if (game === gameKind) return; setGameKind(game); dispatch({ type: 'new-round' }); }}><span className="game-nav-icon" aria-hidden="true">{game === 'tic-tac-toe' ? '× ○' : '● ● ● ●'}</span><span><strong>{game === 'tic-tac-toe' ? 'Tic-tac-toe' : 'Four in a Row'}</strong><small>{game === 'tic-tac-toe' ? 'The original nine-square rivalry' : 'A new challenge. Just drop in.'}</small></span><span className="game-nav-arrow" aria-hidden="true">↗</span></button>)}</nav>
    {rulesOpen && <section className="rules" id="rules" aria-label="How to play"><strong>{gameKind === 'tic-tac-toe' ? 'Three in a row. You know the drill.' : 'Drop a disc. Connect four.'}</strong><p>{gameKind === 'tic-tac-toe' ? 'Take turns placing your mark. Connect three horizontally, vertically, or diagonally to win. X always starts.' : 'Choose one of seven columns. Your disc falls to the lowest open space. Connect four horizontally, vertically, or diagonally to win. Coral always starts.'} A full board without a winner is a draw. Changing the game, player, difficulty, or side starts a fresh round. Personal scores and shared rankings are separate for each game.</p></section>}
    <section className="player-panel" aria-label="Player profile"><div className="player-row"><label htmlFor="player-select">Playing as</label><select id="player-select" value={play.activeId} onChange={event => { send({ type: 'switch', id: event.target.value, roundId: newId() }); setAddingPlayer(false); setName(''); setNameError(''); }}>{play.players.map(player => <option key={player.id} value={player.id}>{player.name}{player.guest ? ' (this device)' : ''}</option>)}</select><button className="text-button" onClick={() => { setAddingPlayer(value => value ? false : 'add'); setName(''); setNameError(''); }}>Add player</button></div>
      <p className="player-sync" role="status">{storageError ? 'Browser storage is unavailable. Keep this tab open to keep your player identity.' : activePlayer.guest ? 'Guest scores stay on this device. Add your name to join the shared leaderboards.' : syncErrors[activePlayer.id] || (syncing ? 'Syncing your scores…' : activePlayer.pending.length ? 'Scores saved here. Waiting to sync…' : 'Your scores are synced. Player identity is saved in this browser.')}{!activePlayer.guest && syncErrors[activePlayer.id] && <button className="text-button" onClick={() => setRetrySync(value => value + 1)}>Retry sync</button>}</p>
      {syncErrors[activePlayer.id]?.startsWith('That name is already in use online.') && <button className="text-button" onClick={() => { setAddingPlayer('rename'); setName(activePlayer.name); setNameError(''); }}>Choose another name</button>}
      {addingPlayer && <form className="player-form" onSubmit={event => {
        event.preventDefault();
        try {
          const normalized = playerName(name);
          if (addingPlayer === 'rename') {
            if (play.players.some(player => player.id !== activePlayer.id && !player.guest && player.name.toLowerCase() === normalized.toLowerCase())) throw new Error('That name belongs to another player on this device. Choose a different name.');
            send({ type: 'rename', id: activePlayer.id, name: normalized });
          } else send({ type: 'add', name: normalized, id: newId(), token: newId(), roundId: newId() });
          setName(''); setAddingPlayer(false); setNameError('');
        } catch (error) { setNameError((error as Error).message); }
      }}><label htmlFor="player-name">{addingPlayer === 'rename' ? 'New player name' : 'Your player name'}<input id="player-name" value={name} onChange={event => setName(event.target.value)} maxLength={48} required autoComplete="nickname" autoFocus aria-describedby="name-help" /></label><button className="player-submit" type="submit">{addingPlayer === 'rename' ? 'Save name' : 'Save & play'}</button><button className="text-button" type="button" onClick={() => setAddingPlayer(false)}>Cancel</button><p id="name-help">{addingPlayer === 'rename' ? 'Your saved scores and queued rounds stay with you under the new name.' : 'Your name appears publicly in the rankings. Switching players starts a new round.'}</p>{nameError && <p role="alert">{nameError}</p>}</form>}
    </section>
    {gameKind === 'four-in-a-row' ? <FourGame key={activePlayer.id} playerId={activePlayer.id} playerName={activePlayer.name} scores={activePlayer.fourScores} refresh={refresh} coachEnabled={coachEnabled} onToggleCoach={toggleCoach} onEvent={event => send({ type: 'four-event', event })} /> : <><main className="main-layout">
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
        <MoveCoach analysis={analysis} reply={reply} enabled={coachEnabled} onToggle={toggleCoach} className="coach-desktop" result={coachResult} />
      </section>
      <section className="play-area" aria-label="Play tic-tac-toe">
        <div className="game-card">
          <div className="game-topline"><span>YOU <Symbol mark={human} /></span><span className="versus">VS</span><span><Symbol mark={computer} /> AI · {currentLevel.label.toUpperCase()}</span></div>
          <div className="game-status" role="status" aria-live="polite" aria-atomic="true"><h2>{status}{thinking && <span className="thinking-dots" aria-hidden="true">…</span>}</h2><p>{substatus}</p></div>
          <MoveCoach analysis={analysis} reply={reply} enabled={coachEnabled} onToggle={toggleCoach} className="coach-mobile" result={coachResult} />
          <div className={`board ${winner ? 'finished' : ''}`} role="group" aria-label="Tic-tac-toe board" aria-busy={thinking}>
            {board.map((cell, index) => <button key={index} className={`square ${cell ? 'occupied' : 'empty'} ${line.includes(index) ? 'winning' : ''} ${lastMove === index ? 'last-move' : ''}`} aria-label={`Row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}: ${cell || 'empty'}`} disabled={!!cell || !!winner || thinking} onClick={() => dispatch({ type: 'move', index, player: human })}>
              {cell ? <Symbol mark={cell} /> : <Symbol mark={human} className="ghost-mark" />}
              {coachEnabled && analysis?.index === index && <span className={`move-badge badge-${analysis.grade}`} aria-label={analysis.title}>{analysis.grade === 'mistake' || analysis.grade === 'missed-win' ? '?' : analysis.grade === 'resistance' ? '!' : '★'}</span>}
            </button>)}
          </div>
          <Button className="new-round" onClick={() => dispatch({ type: 'new-round' })} variant="secondary">{winner ? 'Play again' : 'New round'}<Arrow /></Button>
        </div>
        <div className="score-header"><span>{activePlayer.name.toUpperCase()}’S SCORE <span> / {currentLevel.label}</span></span><button onClick={() => dispatch({ type: 'reset-scores' })} aria-label={`Reset ${activePlayer.name}’s scores for all difficulties`}>Reset my scores</button></div>
        <div className="scoreboard" aria-label={`${activePlayer.name}’s ${currentLevel.label} scores`}><div><strong>{score.wins}</strong><span>{activePlayer.name}</span></div><div><strong>{score.draws}</strong><span>Draws</span></div><div><strong>{score.losses}</strong><span>AI</span></div></div>
      </section>
    </main>
    <Leaderboard activeId={play.activeId} refresh={refresh} />
    <aside className="insight" aria-live="polite"><span className="insight-icon" aria-hidden="true">↳</span><div><strong>{currentLevel.title}</strong><p>{currentLevel.description}</p></div><span className="insight-label">A LITTLE STRATEGY</span></aside></>}
    <footer><span>A little less scrolling. A little more strategy.</span></footer>
  </div></TooltipProvider>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
