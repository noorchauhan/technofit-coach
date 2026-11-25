import type { DatabaseSync } from 'node:sqlite';
import type { Db } from './db/client';
import type { Env } from './env';
import type { Storage } from './storage';
import type { InsightProvider } from './llm/provider';
import type { users } from './db/schema';

export type UserRow = typeof users.$inferSelect;

export type Deps = {
  db: Db;
  sqlite: DatabaseSync;
  storage: Storage;
  env: Env;
  now: () => number;
  /** Returns the provider for a name, or null when it has no key. Tests inject a mock here. */
  provider: (name: Env['llmProvider']) => InsightProvider | null;
  systemPrompt: string;
};

export type AppEnv = {
  Variables: {
    deps: Deps;
    user: UserRow;
    sessionId: string;
  };
};
