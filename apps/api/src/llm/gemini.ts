/** Google Gemini generateContent with JSON response mode. */
import { type InsightProvider, ProviderError, TEMPERATURE, parseModelJson, postJson, userMessage } from './provider';

/** Gemini's responseSchema accepts an OpenAPI subset: drop keys it rejects. */
function toGeminiSchema(s: any): any {
  if (Array.isArray(s)) return s.map(toGeminiSchema);
  if (!s || typeof s !== 'object') return s;
  const out: any = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'additionalProperties' || k === 'minLength' || k === 'maxLength') continue;
    out[k] = toGeminiSchema(v);
  }
  return out;
}

export function geminiProvider(apiKey: string): InsightProvider {
  return {
    name: 'gemini',
    async generate(input, { model, system, jsonSchema, retryNote, signal, images }) {
      const photoParts = (images ?? []).flatMap((im) => [{ text: im.caption }, { inlineData: { mimeType: 'image/jpeg', data: im.jpegBase64 } }]);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const data = await postJson(
        url,
        { 'x-goog-api-key': apiKey },
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [...photoParts, { text: userMessage(input, jsonSchema, retryNote) }] }],
          generationConfig: {
            temperature: TEMPERATURE,
            responseMimeType: 'application/json',
            responseSchema: toGeminiSchema(jsonSchema),
          },
        },
        signal,
      );
      const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('');
      if (!text) throw new ProviderError('Gemini reply had no content');
      return {
        output: parseModelJson(text),
        tokensIn: data?.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: data?.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
}
