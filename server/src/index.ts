import { createApp } from './app';
import { config } from './config';
import { postgresDriver, sqliteDriver } from './db/drivers';
import { Store } from './db/store';

const store = new Store(config.databaseUrl ? postgresDriver(config.databaseUrl) : sqliteDriver(config.sqlitePath));
await store.init();

const { http, io } = createApp({ store, ...config });
http.listen(config.port, config.host, () => {
  console.log(`Poker server on http://localhost:${config.port} (${config.databaseUrl ? 'PostgreSQL' : 'SQLite'})`);
});

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await io.close();
    await store.close();
    process.exit(0);
  });
}
