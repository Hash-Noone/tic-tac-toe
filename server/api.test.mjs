import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { createApp } from './app.mjs';
import { fileStore } from './store.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'tic-tac-toe-'));
  const store = await fileStore(join(dir, 'scores.json'));
  await writeFile(join(dir, 'index.html'), '<h1>Game</h1>');
  const server = createApp(store, dir).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await store.close(); await rm(dir, { recursive: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, body, token) {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json() };
  }
  async function player(name) {
    const p = { id: randomUUID(), token: randomUUID(), name };
    assert.equal((await request('/api/players', p)).status, 200);
    return p;
  }
  return { request, player, store, dir, base };
}
const round = (difficulty = 'easy', human = 'X') => ({ id: randomUUID(), type: 'round', difficulty, human, moves: [0, 3, 1, 4, 2] });
test('one online identity has isolated game rankings, idempotent offline sync, and game-specific reset', async t => {
  const { request, player, dir } = await fixture(t);
  const ada = await player('Ada');
  const path = `/api/players/${ada.id}/events`;
  const four = { ...round(), game: 'four-in-a-row', moves: [0, 1, 0, 1, 0, 1, 0] };
  const events = [round(), four, { ...four, id: randomUUID(), difficulty: 'impossible' }];
  for (let retry = 0; retry < 2; retry++) {
    const result = await request(path, { events }, ada.token);
    assert.equal(result.body.scores.easy.wins, 1);
    assert.equal(result.body.fourScores.easy.wins, 1);
    assert.equal(result.body.fourScores.impossible.wins, 1);
  }
  assert.equal((await request('/api/leaderboard/easy?game=four-in-a-row')).body.entries[0].points, 3);
  assert.equal((await request('/api/leaderboard/easy')).body.entries[0].points, 3);
  assert.equal((await request('/api/leaderboard/impossible?game=four-in-a-row')).status, 404);
  assert.equal((await request('/api/leaderboard/easy?game=invalid')).status, 400);
  assert.equal((await request(path, { events: [{ ...four, id: randomUUID(), moves: [0, 1, 0, 1, 0, 1, 0, 2] }] }, ada.token)).status, 400);
  const reopened = await fileStore(join(dir, 'scores.json'));
  const identity = await reopened.register({ id: ada.id, name: ada.name, tokenHash: createHash('sha256').update(ada.token).digest('hex') });
  assert.equal(identity.fourScores.easy.wins, 1);
  await reopened.close();
  await request(path, { events: [{ id: randomUUID(), type: 'reset', game: 'four-in-a-row' }] }, ada.token);
  assert.deepEqual((await request('/api/leaderboard/easy?game=four-in-a-row')).body.entries, []);
  assert.equal((await request('/api/leaderboard/easy')).body.entries[0].points, 3);
});

test('API shares ranked scores between independent players, authenticates updates, and deduplicates retries', async t => {
  const { request, player } = await fixture(t);
  const ada = await player('Ada'); const lin = await player('Lin');
  const event = round();
  const path = `/api/players/${ada.id}/events`;
  assert.equal((await request(path, { events: [event] })).status, 401);
  assert.equal((await request(path, { events: [event] }, lin.token)).status, 401);
  const replies = await Promise.all([request(path, { events: [event] }, ada.token), request(path, { events: [event] }, ada.token)]);
  assert.equal(replies[0].body.scores.easy.wins, 1);
  assert.equal(replies[1].body.scores.easy.wins, 1);
  assert.equal(JSON.stringify(replies).includes('tokenHash'), false);
  await request(`/api/players/${lin.id}/events`, { events: [round('easy', 'O'), round('medium'), round('impossible')] }, lin.token);
  const easy = await request('/api/leaderboard/easy');
  assert.equal(easy.body.entries[0].name, 'Ada');
  assert.equal(easy.body.entries[0].points, 3);
  assert.equal(easy.body.entries[1].name, 'Lin');
  assert.equal(easy.body.entries[1].losses, 1);
  assert.equal((await request('/api/leaderboard/medium')).body.entries[0].name, 'Lin');
  assert.deepEqual((await request('/api/leaderboard/hard')).body.entries, []);
  assert.equal((await request('/api/leaderboard/impossible')).status, 404);
  assert.equal((await request('/api/players', { ...ada, token: randomUUID() })).status, 401);
  assert.equal((await request('/api/players', { id: randomUUID(), token: randomUUID(), name: '  ada  ' })).status, 409);
});

test('API rejects fabricated totals, unfinished and illegal histories without changing stored scores', async t => {
  const { request, player } = await fixture(t);
  const ada = await player('Ada');
  const path = `/api/players/${ada.id}/events`;
  for (const moves of [[0], [0, 0, 1, 4, 2], [0, 3, 1, 4, 2, 8], [99]]) assert.equal((await request(path, { events: [{ ...round(), moves }] }, ada.token)).status, 400);
  assert.equal((await request(path, { events: [{ id: randomUUID(), type: 'totals', wins: 99 }] }, ada.token)).status, 400);
  assert.equal((await request(path, { events: [round('expert')] }, ada.token)).status, 400);
  assert.equal((await request('/api/players', { id: randomUUID(), token: randomUUID(), name: 'x'.repeat(25) })).status, 400);
  assert.deepEqual((await request('/api/leaderboard/easy')).body.entries, []);
});

test('scores and idempotency persist after reopening storage; personal reset leaves other players intact', async t => {
  const { request, player, dir } = await fixture(t);
  const ada = await player('Ada'); const lin = await player('Lin');
  const event = round();
  await request(`/api/players/${ada.id}/events`, { events: [event] }, ada.token);
  await request(`/api/players/${lin.id}/events`, { events: [round()] }, lin.token);
  const reopened = await fileStore(join(dir, 'scores.json'));
  const tokenHash = createHash('sha256').update(ada.token).digest('hex');
  const persisted = await reopened.record(ada.id, tokenHash, [event]);
  assert.equal(persisted.scores.easy.wins, 1);
  await reopened.close();
  const reset = { id: randomUUID(), type: 'reset' };
  await request(`/api/players/${ada.id}/events`, { events: [reset] }, ada.token);
  const rankings = (await request('/api/leaderboard/easy')).body.entries;
  assert.equal(rankings.length, 1);
  assert.equal(rankings[0].name, 'Lin');
  await request(`/api/players/${ada.id}/events`, { events: [event, reset] }, ada.token);
  assert.equal((await request('/api/players', ada)).body.scores.easy.wins, 0);
});

test('production HTTP app serves static content and exposes storage health', async t => {
  const { request, base } = await fixture(t);
  const response = await fetch(base);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Game/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual((await request('/api/health')).body, { ok: true, storage: 'file' });
  assert.equal((await request('/api/not-found')).status, 404);
});
