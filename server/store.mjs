import { randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Pool } from 'pg';
import { emptyScores } from '../src/game.ts';
import { applyScoreEvent } from '../src/records.ts';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function authenticate(player, hash) {
  if (!player || player.tokenHash.length !== hash.length || !timingSafeEqual(Buffer.from(player.tokenHash), Buffer.from(hash))) throw new ApiError(401, 'This player could not be verified.');
}
const publicPlayer = player => ({ id: player.id, name: player.name, scores: player.scores, fourScores: player.fourScores ?? emptyScores() });
const nameKey = name => name.toLowerCase();

export async function fileStore(file) {
  await mkdir(dirname(file), { recursive: true });
  let data;
  try { data = JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; data = { players: [], events: {} }; }
  let queue = Promise.resolve();
  function transaction(change) {
    const result = queue.then(async () => {
      const next = structuredClone(data);
      const response = change(next);
      const temp = `${file}.${randomUUID()}.tmp`;
      await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
      await rename(temp, file);
      data = next;
      return response;
    });
    queue = result.catch(() => {});
    return result;
  }
  return {
    kind: 'file',
    register({ id, name, tokenHash }) {
      return transaction(next => {
        let player = next.players.find(p => p.id === id);
        if (player) authenticate(player, tokenHash);
        else {
          if (next.players.some(p => nameKey(p.name) === nameKey(name))) throw new ApiError(409, 'That name is already in use online. Try another name.');
          player = { id, name, tokenHash, scores: emptyScores(), fourScores: emptyScores() };
          next.players.push(player);
        }
        return publicPlayer(player);
      });
    },
    record(id, tokenHash, events) {
      return transaction(next => {
        const player = next.players.find(p => p.id === id);
        authenticate(player, tokenHash);
        for (const event of events) {
          if (next.events[event.id]) continue;
          const field = event.game === 'four-in-a-row' ? 'fourScores' : 'scores';
          player[field] = applyScoreEvent(player[field] ?? emptyScores(), event);
          next.events[event.id] = id;
        }
        return { ...publicPlayer(player), acknowledged: events.map(e => e.id) };
      });
    },
    async leaderboard(level, game = 'tic-tac-toe') {
      await queue;
      return data.players.map(p => {
        const score = (game === 'four-in-a-row' ? p.fourScores ?? emptyScores() : p.scores)[level];
        return { id: p.id, name: p.name, ...score, points: score.wins * 3 + score.draws };
      })
        .filter(p => p.wins + p.draws + p.losses > 0)
        .sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses || a.id.localeCompare(b.id))
        .slice(0, 50).map((p, i) => ({ ...p, rank: i + 1 }));
    },
    async close() { await queue; },
  };
}

export async function postgresStore(connectionString) {
  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
  pool.on('error', () => console.error('Leaderboard database connection interrupted.'));
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ttt_players (
      id uuid PRIMARY KEY, name varchar(48) NOT NULL, name_key text UNIQUE NOT NULL,
      token_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ttt_scores (
      player_id uuid REFERENCES ttt_players(id) ON DELETE CASCADE,
      difficulty text NOT NULL CHECK (difficulty IN ('easy','medium','hard','impossible')),
      wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
      draws integer NOT NULL DEFAULT 0 CHECK (draws >= 0),
      losses integer NOT NULL DEFAULT 0 CHECK (losses >= 0),
      PRIMARY KEY(player_id, difficulty)
    );
    CREATE TABLE IF NOT EXISTS ttt_events (
      id uuid PRIMARY KEY, player_id uuid NOT NULL REFERENCES ttt_players(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS four_scores (
      player_id uuid REFERENCES ttt_players(id) ON DELETE CASCADE,
      difficulty text NOT NULL CHECK (difficulty IN ('easy','medium','hard','impossible')),
      wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
      draws integer NOT NULL DEFAULT 0 CHECK (draws >= 0),
      losses integer NOT NULL DEFAULT 0 CHECK (losses >= 0),
      PRIMARY KEY(player_id, difficulty)
    );
  `);
  async function scoresFor(client, id, game = 'tic-tac-toe') {
    const scores = emptyScores();
    const table = game === 'four-in-a-row' ? 'four_scores' : 'ttt_scores';
    for (const row of (await client.query(`SELECT difficulty,wins,draws,losses FROM ${table} WHERE player_id=$1`, [id])).rows) scores[row.difficulty] = { wins: row.wins, draws: row.draws, losses: row.losses };
    return scores;
  }
  async function transaction(change) {
    const client = await pool.connect();
    try { await client.query('BEGIN'); const result = await change(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  return {
    kind: 'postgres',
    async register({ id, name, tokenHash }) {
      try {
        return await transaction(async client => {
          await client.query('INSERT INTO ttt_players(id,name,name_key,token_hash) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING', [id, name, nameKey(name), tokenHash]);
          const player = (await client.query('SELECT id,name,token_hash AS "tokenHash" FROM ttt_players WHERE id=$1', [id])).rows[0];
          authenticate(player, tokenHash);
          return { id: player.id, name: player.name, scores: await scoresFor(client, id), fourScores: await scoresFor(client, id, 'four-in-a-row') };
        });
      } catch (error) { if (error.code === '23505') throw new ApiError(409, 'That name is already in use online. Try another name.'); throw error; }
    },
    record(id, tokenHash, events) {
      return transaction(async client => {
        const player = (await client.query('SELECT id,name,token_hash AS "tokenHash" FROM ttt_players WHERE id=$1 FOR UPDATE', [id])).rows[0];
        authenticate(player, tokenHash);
        let scores = await scoresFor(client, id);
        let fourScores = await scoresFor(client, id, 'four-in-a-row');
        for (const event of events) {
          const inserted = await client.query('INSERT INTO ttt_events(id,player_id) VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING id', [event.id, id]);
          if (inserted.rowCount) {
            if (event.game === 'four-in-a-row') fourScores = applyScoreEvent(fourScores, event);
            else scores = applyScoreEvent(scores, event);
          }
        }
        for (const [level, score] of Object.entries(scores)) await client.query(`INSERT INTO ttt_scores(player_id,difficulty,wins,draws,losses) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(player_id,difficulty) DO UPDATE SET wins=$3,draws=$4,losses=$5`, [id, level, score.wins, score.draws, score.losses]);
        for (const [level, score] of Object.entries(fourScores)) await client.query(`INSERT INTO four_scores(player_id,difficulty,wins,draws,losses) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(player_id,difficulty) DO UPDATE SET wins=$3,draws=$4,losses=$5`, [id, level, score.wins, score.draws, score.losses]);
        return { id, name: player.name, scores, fourScores, acknowledged: events.map(e => e.id) };
      });
    },
    async leaderboard(level, game = 'tic-tac-toe') {
      const table = game === 'four-in-a-row' ? 'four_scores' : 'ttt_scores';
      const { rows } = await pool.query(`SELECT p.id,p.name,s.wins,s.draws,s.losses,(s.wins*3+s.draws) AS points
        FROM ttt_players p JOIN ${table} s ON s.player_id=p.id
        WHERE s.difficulty=$1 AND s.wins+s.draws+s.losses>0
        ORDER BY points DESC,s.wins DESC,s.losses ASC,p.id ASC LIMIT 50`, [level]);
      return rows.map((row, index) => ({ ...row, rank: index + 1 }));
    },
    close: () => pool.end(),
  };
}
