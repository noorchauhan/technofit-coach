export type Env = {
  nodeEnv: string;
  port: number;
  /** address to listen on; blank = every address (dev), 127.0.0.1 behind a proxy */
  host?: string;
  webOrigin: string;
  databaseUrl: string;
  cookieName: string;
  sessionDays: number;
  llmProvider: 'openrouter' | 'gemini' | 'anthropic';
  llmModel: string;
  keys: { openrouter: string; gemini: string; anthropic: string };
  filesDir?: string;
  webDist?: string;
  trustProxy: boolean;
  /** encrypts API keys saved through the admin UI; if unset, a random key file in data/ is used */
  settingsSecret?: string;
};

const provider = (v: string | undefined): Env['llmProvider'] =>
  v === 'gemini' || v === 'anthropic' || v === 'openrouter' ? v : 'openrouter';

export function readEnv(src: Record<string, string | undefined> = process.env): Env {
  return {
    nodeEnv: src.NODE_ENV ?? 'development',
    port: Number(src.PORT ?? 8787),
    host: src.HOST || undefined,
    webOrigin: src.WEB_ORIGIN ?? 'http://localhost:5173',
    databaseUrl: src.DATABASE_URL ?? 'file:./data/app.db',
    cookieName: src.SESSION_COOKIE_NAME || 'sid',
    sessionDays: Number(src.SESSION_DAYS ?? 14) || 14,
    llmProvider: provider(src.LLM_PROVIDER),
    llmModel: src.LLM_MODEL ?? '',
    keys: {
      openrouter: src.OPENROUTER_API_KEY ?? '',
      gemini: src.GEMINI_API_KEY ?? '',
      anthropic: src.ANTHROPIC_API_KEY ?? '',
    },
    filesDir: src.FILES_DIR || undefined,
    webDist: src.WEB_DIST || undefined,
    trustProxy: src.TRUST_PROXY === '1' || src.TRUST_PROXY === 'true',
    settingsSecret: src.SETTINGS_SECRET || undefined,
  };
}
