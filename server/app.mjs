import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { RANKED_LEVELS, playerName, validId, validateEvent } from '../src/records.ts';
import { ApiError } from './store.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
export function createApp(store, root, { proxy = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (proxy) app.set('trust proxy', 1);
  app.use((_request, response, next) => { response.set('X-Content-Type-Options', 'nosniff'); next(); });
  app.get('/api/health', (_request, response) => response.json({ ok: true, storage: store.kind }));
  app.use('/api', rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Please try again shortly.' } }));
  app.use('/api', express.json({ limit: '32kb' }));
  app.use('/api', (_request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });
  app.post('/api/players', async (request, response) => {
    const { id, token } = request.body ?? {};
    if (!validId(id) || !validId(token)) throw new ApiError(400, 'Invalid player identity.');
    const name = playerName(request.body.name);
    response.json(await store.register({ id: id.toLowerCase(), name, tokenHash: hash(token) }));
  });
  app.post('/api/players/:id/events', async (request, response) => {
    const token = request.get('Authorization')?.replace(/^Bearer /, '');
    if (!validId(request.params.id) || !validId(token)) throw new ApiError(401, 'Player verification is required.');
    if (!Array.isArray(request.body?.events) || request.body.events.length > 50) throw new ApiError(400, 'Send up to 50 score events at once.');
    response.json(await store.record(request.params.id.toLowerCase(), hash(token), request.body.events.map(validateEvent)));
  });
  app.get('/api/leaderboard/:level', async (request, response) => {
    if (!RANKED_LEVELS.includes(request.params.level)) throw new ApiError(404, 'Leaderboards are available for Easy, Medium, and Hard only.');
    const game = request.query.game ?? 'tic-tac-toe';
    if (!['tic-tac-toe', 'four-in-a-row'].includes(game)) throw new ApiError(400, 'Invalid game.');
    response.json({ level: request.params.level, game, entries: await store.leaderboard(request.params.level, game) });
  });
  app.use('/api', (_request, response) => response.status(404).json({ error: 'Not found.' }));
  app.use(express.static(root, { etag: true, setHeaders(response, path) { response.set('Cache-Control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'); } }));
  app.use((error, _request, response, _next) => {
    const status = error.status ?? (error instanceof SyntaxError ? 400 : /Invalid|name|completed rounds/.test(error.message) ? 400 : 500);
    if (status >= 500) console.error('Leaderboard request failed.');
    response.status(status).json({ error: status >= 500 ? 'Scores could not sync. Your game is saved on this device; please retry.' : error.message });
  });
  return app;
}
