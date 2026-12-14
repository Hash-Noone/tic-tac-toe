import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from './server/app.mjs';
import { fileStore, postgresStore } from './server/store.mjs';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const store = process.env.DATABASE_URL
  ? await postgresStore(process.env.DATABASE_URL)
  : await fileStore(resolve(process.env.DATA_FILE || './data/leaderboard.json'));
const server = createApp(store, root, { proxy: process.env.RENDER === 'true' }).listen(Number(process.env.PORT || 4173), '0.0.0.0', () => console.log(`Tic-tac-toe ready on port ${process.env.PORT || 4173} (${store.kind} storage)`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(async () => { await store.close(); process.exit(0); }); });
