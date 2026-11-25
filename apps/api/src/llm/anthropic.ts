/**
 * Anthropic adapter on the official SDK (@anthropic-ai/sdk).
 * - Structured outputs: the reply is constrained to the insight schema, then Zod-validated here and again by the insights service.
 * - No temperature: current Claude models reject sampling parameters (400).
 * - Server-side refusal fallback on the models that support it; a refusal that still stands is a failure,
 *   so the insights service falls back to the rule-based notes.
 * The model is an admin setting (Admin › AI settings); blank means ANTHROPIC_DEFAULT_MODEL.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ANTHROPIC_DEFAULT_MODEL, CLAUDE_EFFORT_MODELS, CLAUDE_SERVER_FALLBACK_MODELS, insightOutput } from '@stridewise/shared';
import { type InsightProvider, ProviderError, TIMEOUT_MS, parseModelJson, userMessage } from './provider';

export { ANTHROPIC_DEFAULT_MODEL };

/** Build the request body (exported for tests). */
export function anthropicRequest(model: string, system: string, user: string) {
  const id = model.trim() || ANTHROPIC_DEFAULT_MODEL;
  const fallback = CLAUDE_SERVER_FALLBACK_MODELS.has(id);
  return {
    model: id,
    max_tokens: 16000,
    system,
    messages: [{ role: 'user' as const, content: user }],
    output_config: {
      format: betaZodOutputFormat(insightOutput),
      // Short coaching prose from finished numbers: medium effort is plenty.
      ...(CLAUDE_EFFORT_MODELS.has(id) ? { effort: 'medium' as const } : {}),
    },
    ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
  };
}

export function anthropicProvider(apiKey: string, fetchImpl?: typeof fetch): InsightProvider {
  // The insights service already retries once with the validation errors, so no SDK retries here.
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  return {
    name: 'anthropic',
    async generate(input, { model, system, jsonSchema, retryNote, signal }) {
      try {
        // create() (not parse()) so stop_reason is checked before any JSON parsing: a refusal has no JSON.
        const response = await client.beta.messages.create(anthropicRequest(model, system, userMessage(input, jsonSchema, retryNote)), { signal });
        if (response.stop_reason === 'refusal') throw new ProviderError('Claude declined this request');
        if (response.stop_reason === 'max_tokens') throw new ProviderError('Claude reply was cut off');
        const text = response.content
          .filter((b) => b.type === 'text')
          .map((b) => (b as { text: string }).text)
          .join('');
        if (!text) throw new ProviderError('Claude reply had no text');
        const parsed = insightOutput.safeParse(parseModelJson(text));
        if (!parsed.success) throw new ProviderError('Claude reply did not match the insight schema');
        return {
          output: parsed.data,
          tokensIn: response.usage?.input_tokens ?? 0,
          tokensOut: response.usage?.output_tokens ?? 0,
        };
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        if (e instanceof Anthropic.AuthenticationError) throw new ProviderError('Anthropic API key was rejected');
        if (e instanceof Anthropic.NotFoundError) throw new ProviderError('Unknown Claude model name');
        if (e instanceof Anthropic.BadRequestError) throw new ProviderError(`Anthropic rejected the request: ${e.message}`);
        if (e instanceof Anthropic.RateLimitError) throw new ProviderError('Anthropic rate limit reached');
        if (e instanceof Anthropic.APIError) throw new ProviderError(`Anthropic error ${e.status ?? ''}`.trim());
        throw new ProviderError((e as Error)?.message ?? 'Anthropic request failed');
      }
    },
  };
}
