/** OpenRouter (OpenAI-compatible chat completions) with structured JSON output. */
import { type InsightProvider, ProviderError, TEMPERATURE, parseModelJson, postJson, userMessage } from './provider';

export function openrouterProvider(apiKey: string): InsightProvider {
  return {
    name: 'openrouter',
    async generate(input, { model, system, jsonSchema, retryNote, signal }) {
      const data = await postJson(
        'https://openrouter.ai/api/v1/chat/completions',
        { authorization: `Bearer ${apiKey}`, 'x-title': 'Stridewise' },
        {
          model,
          temperature: TEMPERATURE,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: userMessage(input, jsonSchema, retryNote) },
          ],
          response_format: { type: 'json_schema', json_schema: { name: 'insight', strict: true, schema: jsonSchema } },
        },
        signal,
      );
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== 'string') throw new ProviderError('OpenRouter reply had no content');
      return { output: parseModelJson(text), tokensIn: data?.usage?.prompt_tokens ?? 0, tokensOut: data?.usage?.completion_tokens ?? 0 };
    },
  };
}
