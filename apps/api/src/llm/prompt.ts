import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROOT } from '../db/client';

/** Bump whenever the system prompt, schema or input builder changes. Stored on every insight and analysis row. */
export const PROMPT_VERSION = '1.0.0';

const FALLBACK_SYSTEM = 'You are an experienced running coach. Use only the numbers in the input. Reply with JSON only, matching the provided schema.';

/** seed/system-prompt.md at the repo root. */
export function loadSystemPrompt(path = resolve(API_ROOT, '../../seed/system-prompt.md')): string {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : FALLBACK_SYSTEM;
}
