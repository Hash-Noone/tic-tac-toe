import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { emptyScores } from './game.ts';
import { initialPlayState, loadPlayers, mergeLegacyGuests, playersForStorage, playReducer } from './players.ts';
import { applyScoreEvent, newId, playerName, roundResult, validId, validateEvent } from './records.ts';
import type { ScoreEvent } from './records.ts';

const round = (difficulty: 'easy' | 'medium' | 'hard' | 'impossible' = 'medium'): ScoreEvent => ({ id: randomUUID(), type: 'round', human: 'X', difficulty, moves: [0, 3, 1, 4, 2] });
const setup = () => initialPlayState(loadPlayers(null, null), true, randomUUID());
test('guest rounds completed in a pre-update tab merge once without overwriting the new game or resurrecting resets', () => {
  const beforeMigration = setup();
  const four = { ...round('easy'), game: 'four-in-a-row', moves: [0, 1, 0, 1, 0, 1, 0] } as const;
  let current = playReducer(beforeMigration, { type: 'four-event', event: validateEvent(four) });
  const oldTab = win(beforeMigration);
  const merged = mergeLegacyGuests(current, oldTab);
  assert.equal(merged.players[0].scores.medium.wins, 1);
  assert.equal(merged.players[0].fourScores.easy.wins, 1);
  assert.deepEqual(mergeLegacyGuests(merged, oldTab), merged);
  current = initialPlayState(merged, true, randomUUID());
  current = playReducer(current, { type: 'game', action: { type: 'reset-scores' }, roundId: randomUUID() });
  assert.equal(mergeLegacyGuests(current, oldTab).players[0].scores.medium.wins, 0);
  let later = playReducer(oldTab, { type: 'game', action: { type: 'new-round' }, roundId: randomUUID() });
  later = win(later);
  const afterLater = mergeLegacyGuests(current, later);
  assert.equal(afterLater.players[0].scores.medium.wins, 1);
  assert.equal(afterLater.players[0].fourScores.easy.wins, 1);
});
test('game-specific offline rounds, resets, and acknowledgements preserve both games and old profiles', () => {
  let state = setup();
  const event: ScoreEvent = { id: randomUUID(), game: 'four-in-a-row', type: 'round', human: 'X', difficulty: 'easy', moves: [0, 1, 0, 1, 0, 1, 0] };
  state = playReducer(state, { type: 'four-event', event });
  state = playReducer(state, { type: 'four-event', event });
  assert.equal(state.players[0].fourScores.easy.wins, 1);
  assert.equal(state.players[0].scores.easy.wins, 0);
  const uploaded = emptyScores(); uploaded.easy.wins = 1;
  state = playReducer(state, { type: 'synced', id: state.activeId, scores: emptyScores(), fourScores: uploaded, acknowledged: [event.id] });
  assert.equal(state.players[0].fourScores.easy.wins, 1);
  assert.equal(state.players[0].pending.length, 0);
  state = win(state);
  const oldTtt = state.players[0].scores;
  const pending = { ...event, id: randomUUID() };
  state = playReducer(state, { type: 'four-event', event: pending });
  state = playReducer(state, { type: 'synced', id: state.activeId, scores: emptyScores(), fourScores: uploaded, acknowledged: [] });
  assert.equal(state.players[0].fourScores.easy.wins, 2, 'pending round applies once over server totals');
  assert.deepEqual(state.players[0].scores, oldTtt);
  state = playReducer(state, { type: 'four-event', event: { id: randomUUID(), type: 'reset', game: 'four-in-a-row' } });
  assert.deepEqual(state.players[0].fourScores, emptyScores());
  assert.deepEqual(state.players[0].scores, oldTtt);
  const raw = JSON.parse(JSON.stringify(state)); delete raw.players[0].fourScores;
  const loaded = loadPlayers(JSON.stringify(raw), null);
  assert.equal(loaded.activeId, state.activeId);
  assert.deepEqual(loaded.players[0].scores, oldTtt);
  assert.deepEqual(loaded.players[0].fourScores, emptyScores());
});
function add(state: ReturnType<typeof setup>, name: string) { return playReducer(state, { type: 'add', name, id: randomUUID(), token: randomUUID(), roundId: randomUUID() }); }
function win(state: ReturnType<typeof setup>) {
  for (const index of [0, 3, 1, 4, 2]) state = playReducer(state, { type: 'game', action: { type: 'move', index, player: state.game.turn }, roundId: randomUUID() });
  return state;
}
test('named players keep isolated scores, and switching cancels a round without changing preferences', () => {
  let state = add(setup(), 'Ada');
  const ada = state.activeId;
  state = win(state);
  assert.equal(state.game.scores.medium.wins, 1);
  assert.equal(state.players.find(p => p.id === ada)!.pending.length, 1);
  const finished = state;
  state = playReducer(state, { type: 'game', action: { type: 'move', index: 8, player: state.game.turn } });
  assert.equal(state, finished);
  state = add(state, 'Lin');
  assert.equal(state.game.scores.medium.wins, 0);
  state = playReducer(state, { type: 'switch', id: ada, roundId: randomUUID() });
  assert.equal(state.game.scores.medium.wins, 1);
  assert.equal(state.game.board.filter(Boolean).length, 0);
  assert.equal(state.game.coachEnabled, true);
  state = playReducer(state, { type: 'game', action: { type: 'reset-scores' }, roundId: randomUUID() });
  assert.equal(state.players.find(p => p.id === ada)!.pending.at(-1)!.type, 'reset');
  assert.deepEqual(state.game.scores, emptyScores());
});
test('sync merges newer pending rounds without double counting or resetting an active board', () => {
  let state = win(add(setup(), 'Ada'));
  const player = state.players.find(p => p.id === state.activeId)!;
  const firstId = player.pending[0].id;
  state = playReducer(state, { type: 'game', action: { type: 'new-round' }, roundId: randomUUID() });
  state = win(state);
  const scores = emptyScores(); scores.medium.wins = 1;
  state = playReducer(state, { type: 'synced', id: player.id, scores, acknowledged: [firstId] });
  assert.equal(state.game.scores.medium.wins, 2);
  assert.equal(state.players.find(p => p.id === player.id)!.pending.length, 1);
  assert.equal(state.game.board[0], 'X');
  const other = add(state, 'Lin');
  const syncOther = playReducer(other, { type: 'synced', id: player.id, scores, acknowledged: [firstId] });
  assert.equal(syncOther.game.scores.medium.wins, 0);
});
test('saved profiles, pending sync, selected player, and legacy guest scores survive loading', () => {
  const state = win(add(setup(), 'Ada'));
  const loaded = loadPlayers(JSON.stringify(state), null);
  assert.equal(loaded.activeId, state.activeId);
  assert.deepEqual(loaded.players, state.players);
  const legacy = emptyScores(); legacy.hard.wins = 4;
  const migrated = loadPlayers(null, JSON.stringify(legacy));
  assert.equal(migrated.players[0].scores.hard.wins, 4);
  assert.equal(migrated.players[0].guest, true);
  assert.equal(loadPlayers('{bad', null).players.length, 1);
  assert.equal(add(state, ' ada ').activeId, state.activeId);
});
test('score events require legal completed rounds and names are bounded and normalized', () => {
  const event = round();
  assert.deepEqual(validateEvent(event), event);
  assert.equal(roundResult(event as Extract<ScoreEvent, { type: 'round' }>), 'wins');
  assert.equal(applyScoreEvent(emptyScores(), round('impossible')).impossible.wins, 1);
  for (const moves of [[0], [0, 0, 1, 4, 2], [0, 3, 1, 4, 2, 8], [9, 3, 1, 4, 2]]) assert.throws(() => validateEvent({ ...event, moves }));
  assert.throws(() => validateEvent({ ...event, id: '__proto__' }));
  assert.equal(playerName('  Ada   Lovelace  '), 'Ada Lovelace');
  assert.throws(() => playerName('  '));
  assert.throws(() => playerName('x'.repeat(25)));
});
test('a stale tab preserves profiles and queued rounds added by another tab', () => {
  const older = add(setup(), 'Ada');
  const newer = win(add(older, 'Lin'));
  const lin = newer.players.find(player => player.id === newer.activeId)!;
  const saved = playersForStorage(older, JSON.stringify(newer));
  const reloaded = loadPlayers(JSON.stringify(saved), null);
  assert.equal(reloaded.activeId, older.activeId);
  assert.deepEqual(reloaded.players.find(player => player.id === lin.id), lin);
  assert.equal(reloaded.players.length, newer.players.length);
  assert.equal(playersForStorage(older, '{bad'), older);
});
test('all saved profiles survive beyond fifty players', () => {
  let state = setup();
  for (let index = 0; index < 51; index++) state = add(state, `Player ${index}`);
  state = win(state);
  const loaded = loadPlayers(JSON.stringify(state), null);
  assert.equal(loaded.activeId, state.activeId);
  assert.deepEqual(loaded.players, state.players);
});
test('renaming a conflicting profile preserves its identity and completed rounds for retry', () => {
  const state = win(add(setup(), 'Taken name'));
  const original = state.players.find(player => player.id === state.activeId)!;
  const renamed = playReducer(state, { type: 'rename', id: state.activeId, name: 'Available name' });
  assert.deepEqual(renamed.players.find(player => player.id === state.activeId), { ...original, name: 'Available name' });
  assert.equal(renamed.game, state.game);
  assert.equal(renamed.activeId, state.activeId);
  const synced = playReducer(renamed, { type: 'synced', id: state.activeId, scores: original.scores, acknowledged: original.pending.map(event => event.id) });
  assert.equal(synced.players.find(player => player.id === state.activeId)!.pending.length, 0);
  assert.equal(synced.game.scores.medium.wins, 1);
});
test('browser identities initialize securely even when randomUUID is unavailable', () => {
  const descriptor = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined });
  try {
    const ids = new Set(Array.from({ length: 100 }, () => newId()));
    assert.equal(ids.size, 100);
    assert.ok([...ids].every(validId));
    const state = initialPlayState(loadPlayers(null, null), true, newId());
    assert.ok(validId(state.activeId));
    assert.ok(validId(state.players[0].token));
  } finally {
    if (descriptor) Object.defineProperty(crypto, 'randomUUID', descriptor);
    else Reflect.deleteProperty(crypto, 'randomUUID');
  }
});
