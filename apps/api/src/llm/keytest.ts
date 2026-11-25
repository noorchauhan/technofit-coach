/**
 * "Test key" in Admin › AI settings. Uses free lookups only (no tokens are generated):
 * Anthropic retrieves the selected model; OpenRouter reads the key's own info; Gemini lists models.
 * The key is never logged or echoed back.
 */
import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_DEFAULT_MODEL } from '@stridewise/shared';
import type { Env } from '../env';

export type KeyTestResult = { ok: boolean; message: string };

export async function testApiKey(provider: Env['llmProvider'], key: string, model: string): Promise<KeyTestResult> {
  try {
    if (provider === 'anthropic') {
      const client = new Anthropic({ apiKey: key, maxRetries: 0, timeout: 15_000 });
      const id = model.trim() || ANTHROPIC_DEFAULT_MODEL;
      try {
        const m = await client.models.retrieve(id);
        return { ok: true, message: `Key works. ${m.display_name ?? id} is available.` };
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) return { ok: false, message: 'Anthropic rejected this key.' };
        if (e instanceof Anthropic.PermissionDeniedError) return { ok: false, message: 'This key does not have access to the API.' };
        if (e instanceof Anthropic.NotFoundError) return { ok: false, message: `The key works, but the model “${id}” was not found. Pick another model.` };
        if (e instanceof Anthropic.RateLimitError) return { ok: false, message: 'Anthropic is rate limiting this key right now. Try again shortly.' };
        if (e instanceof Anthropic.APIConnectionError) return { ok: false, message: 'Could not reach Anthropic from the server.' };
        if (e instanceof Anthropic.APIError) return { ok: false, message: `Anthropic returned an error (${e.status ?? 'unknown'}).` };
        throw e;
      }
    }
    const res =
      provider === 'openrouter'
        ? await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) })
        : await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
            headers: { 'x-goog-api-key': key },
            signal: AbortSignal.timeout(15_000),
          });
    if (res.ok) return { ok: true, message: 'Key works.' };
    if (res.status === 401 || res.status === 403 || res.status === 400) return { ok: false, message: 'The provider rejected this key.' };
    return { ok: false, message: `The provider returned an error (${res.status}).` };
  } catch {
    return { ok: false, message: 'Could not reach the provider from the server.' };
  }
}
