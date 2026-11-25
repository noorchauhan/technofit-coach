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
  provider: (name: Env['llmProvider'], key?: string) => InsightProvider | null;
  /** AES key for secrets stored in the database (lazy: the key file is created on first use) */
  secretKey: () => Buffer;
  /** "Test key" check; tests inject a stub so nothing goes over the network */
  testApiKey: (provider: Env['llmProvider'], key: string, model: string) => Promise<{ ok: boolean; message: string }>;
  systemPrompt: string;
};

export type AppEnv = {
  Variables: {
    deps: Deps;
    user: UserRow;
    sessionId: string;
  };
};
