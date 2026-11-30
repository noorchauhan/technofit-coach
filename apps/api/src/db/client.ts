/**
 * SQLite through Node's built-in node:sqlite, exposed to Drizzle via the sqlite-proxy driver.
 * better-sqlite3 needs a native build; node:sqlite needs nothing (see docs/DECISIONS.md).
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import * as schema from './schema';

export type Db = SqliteRemoteDatabase<typeof schema>;
export type DbHandle = { db: Db; sqlite: DatabaseSync; close: () => void };

/**
 * The folder relative paths start from: apps/api in the repo, or the release folder when the bundled
 * server runs with STRIDEWISE_ROOT set (deploy/bookmyhost). The seed files sit at the repo root, or inside
 * the release folder.
 */
export const API_ROOT = process.env.STRIDEWISE_ROOT ? resolve(process.env.STRIDEWISE_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const SEED_DIR = process.env.STRIDEWISE_ROOT ? resolve(API_ROOT, 'seed') : resolve(API_ROOT, '../../seed');

/** `file:./data/app.db` (relative to apps/api), an absolute path, or `:memory:`. */
export function resolveDbPath(url: string | undefined): string {
  const raw = (url ?? 'file:./data/app.db').replace(/^file:/, '');
  if (raw === ':memory:') return raw;
  return isAbsolute(raw) ? raw : resolve(API_ROOT, raw);
}

export function openDb(url?: string): DbHandle {
  const path = resolveDbPath(url);
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') sqlite.exec('PRAGMA journal_mode = WAL;');
  const run = (sql: string, params: unknown[], method: 'run' | 'all' | 'values' | 'get') => {
    const stmt = sqlite.prepare(sql);
    const args = params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p)) as never[];
    if (method === 'run') {
      stmt.run(...args);
      return { rows: [] };
    }
    stmt.setReturnArrays(true);
    if (method === 'get') {
      const row = stmt.get(...args);
      return { rows: (row ?? undefined) as unknown as unknown[] };
    }
    return { rows: stmt.all(...args) as unknown[] };
  };
  const db = drizzle(async (sql, params, method) => run(sql, params, method), { schema });
  return { db, sqlite, close: () => sqlite.close() };
}
