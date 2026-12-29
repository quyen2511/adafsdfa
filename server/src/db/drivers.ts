import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

export type Param = string | number | null;
export type Row = Record<string, unknown>;
export interface Statement { sql: string; params?: Param[] }

/** The little that the store needs from a database. SQL uses `?` placeholders. */
export interface Driver {
  query(sql: string, params?: Param[]): Promise<Row[]>;
  /** Runs all statements in one transaction. */
  batch(statements: Statement[]): Promise<void>;
  close(): Promise<void>;
}

export function sqliteDriver(path: string): Driver {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;');
  return {
    query: async (sql, params = []) => db.prepare(sql).all(...params) as Row[],
    batch: async (statements) => {
      db.exec('BEGIN');
      try {
        for (const s of statements) db.prepare(s.sql).run(...(s.params ?? []));
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: async () => db.close(),
  };
}

export function postgresDriver(url: string): Driver {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  pool.on('error', (e) => console.error('[db] idle client error', e.message));
  const numbered = (sql: string) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`); };
  return {
    query: async (sql, params = []) => (await pool.query(numbered(sql), params)).rows as Row[],
    batch: async (statements) => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        for (const s of statements) await c.query(numbered(s.sql), s.params ?? []);
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
  };
}
