import { resolve } from 'node:path';

const env = process.env;
export const config = {
  port: Number(env.PORT ?? 3001),
  host: env.HOST ?? '0.0.0.0',
  /** Set to use PostgreSQL. Otherwise SQLite is used. */
  databaseUrl: env.DATABASE_URL || null,
  sqlitePath: resolve(env.SQLITE_PATH ?? '../data/poker.db'),
  /** Comma-separated origins, needed only when the client is hosted on another domain. */
  corsOrigins: env.CORS_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? [],
  /** Set to 1 behind a reverse proxy so rate limits use the real client address. */
  trustProxy: env.TRUST_PROXY === '1',
  clientDir: resolve(env.CLIENT_DIR ?? '../client/dist'),
};
