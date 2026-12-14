import React, { useEffect, useState } from 'react';
import { RANKED_LEVELS } from './records.ts';
import type { LeaderboardEntry, RankedLevel, GameKind } from './records.ts';

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers }, signal: options?.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Scores could not sync. Please retry.');
  return data;
}
function cacheKey(game: GameKind) { return `${game}:leaderboard:v1`; }
function readCache(game: GameKind): Partial<Record<RankedLevel, LeaderboardEntry[]>> {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey(game)) || '{}');
    return Object.fromEntries(RANKED_LEVELS.map(level => [level, Array.isArray(cached[level]) ? cached[level].filter((p: LeaderboardEntry) => typeof p.id === 'string' && typeof p.name === 'string' && ['wins', 'draws', 'losses', 'points', 'rank'].every(key => Number.isSafeInteger(p[key as keyof LeaderboardEntry]))).slice(0, 50) : []]));
  } catch { return {}; }
}
export function Leaderboard({ activeId, refresh, game = 'tic-tac-toe' }: { activeId: string; refresh: number; game?: GameKind }) {
  const [level, setLevel] = useState<RankedLevel>('medium');
  const [cached, setCached] = useState(() => readCache(game));
  const [status, setStatus] = useState<'loading' | 'live' | 'offline'>('loading');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    api<{ entries: LeaderboardEntry[] }>(`/api/leaderboard/${level}?game=${game}`, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setCached(previous => ({ ...previous, [level]: data.entries }));
      setStatus('live');
    }).catch(() => { if (!controller.signal.aborted) setStatus('offline'); });
    return () => controller.abort();
  }, [level, refresh, retry, game]);
  useEffect(() => { try { localStorage.setItem(cacheKey(game), JSON.stringify(cached)); } catch { /* Cache is optional. */ } }, [cached, game]);
  const entries = cached[level] || [];
  return <section className="leaderboard" aria-label="Shared leaderboards">
    <div className="leaderboard-heading"><div><div className="eyebrow">A LITTLE FRIENDLY RIVALRY</div><h2>The leaderboard.</h2></div><button className="text-button" onClick={() => setRetry(value => value + 1)}>Refresh rankings</button></div>
    <p className="leaderboard-intro">{game === 'four-in-a-row' ? 'Four in a Row' : 'Tic-tac-toe'} rankings. Same players, a separate challenge.</p>
    <div className="leaderboard-tabs" role="group" aria-label="Leaderboard difficulty">{RANKED_LEVELS.map(difficulty => <button key={difficulty} aria-pressed={level === difficulty} onClick={() => setLevel(difficulty)}>{difficulty[0].toUpperCase() + difficulty.slice(1)}</button>)}</div>
    <div className="leaderboard-status" role="status">{status === 'live' ? 'Live shared rankings' : status === 'loading' ? 'Updating shared rankings…' : 'Can’t reach the rankings. Showing the last saved list, if available.'}</div>
    <div className="leaderboard-table-wrap"><table><caption className="sr-only">{level} leaderboard: three points per win, one per draw</caption><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Wins</th><th scope="col">Draws</th><th scope="col">Losses</th><th scope="col">Points</th></tr></thead><tbody>
      {entries.map(entry => <tr key={entry.id} className={entry.id === activeId ? 'your-ranking' : ''}><td>{entry.rank}</td><th scope="row">{entry.name}{entry.id === activeId && <span> · you</span>}</th><td>{entry.wins}</td><td>{entry.draws}</td><td>{entry.losses}</td><td>{entry.points}</td></tr>)}
      {!entries.length && <tr><td colSpan={6} className="leaderboard-empty">{status === 'live' ? 'No rounds yet. Add your name and be the first on the board.' : status === 'loading' ? 'Loading rankings…' : 'Rankings are unavailable. You can still play and save scores.'}</td></tr>}
    </tbody></table></div>
    <p className="leaderboard-note">3 points per win · 1 per draw · ties: more wins, then fewer losses. Top 50 players. Impossible keeps personal scores only — perfect play is its own reward.</p>
  </section>;
}
