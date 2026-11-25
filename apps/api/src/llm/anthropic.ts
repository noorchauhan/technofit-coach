/** Anthropic Messages API. Asks for JSON only and parses the text reply. */
import { type InsightProvider, ProviderError, TEMPERATURE, parseModelJson, postJson, userMessage } from './provider';

export const ANTHROPIC_DEFAULT_MODEL = 'claude-sonnet-5-5';

export function anthropicProvider(apiKey: string): InsightProvider {
  return {
    name: 'anthropic',
    async generate(input, { model, system, jsonSchema, retryNote, signal }) {
      const data = await postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        {
          model: model || ANTHROPIC_DEFAULT_MODEL,
          max_tokens: 2000,
          temperature: TEMPERATURE,
          system: `${system}\n\nReply with a single JSON object only. No prose before or after it.`,
          messages: [{ role: 'user', content: userMessage(input, jsonSchema, retryNote) }],
        },
        signal,
      );
      const text = Array.isArray(data?.content)
        ? data.content
            .filter((b: any) => b.type === 'text')
            .map((b: any) => b.text)
            .join('')
        : '';
      if (!text) throw new ProviderError('Anthropic reply had no text');
      return { output: parseModelJson(text), tokensIn: data?.usage?.input_tokens ?? 0, tokensOut: data?.usage?.output_tokens ?? 0 };
    },
  };
}
