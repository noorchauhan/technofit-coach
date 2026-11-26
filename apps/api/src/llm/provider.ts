import type { InsightInput } from '@stridewise/shared';

/** A key-moment photo for the vision check: JPEG bytes as base64, with a caption naming the moment. */
export type InsightImage = { caption: string; jpegBase64: string };

/**
 * docs/INSIGHTS.md provider interface. `retryNote` carries the validation errors for the retry turn.
 * `images` is set only when the admin has enabled the vision check.
 */
export interface InsightProvider {
  name: 'openrouter' | 'gemini' | 'anthropic';
  generate(
    input: InsightInput,
    opts: { model: string; system: string; jsonSchema: object; retryNote?: string; signal?: AbortSignal; images?: InsightImage[] },
  ): Promise<{ output: unknown; tokensIn: number; tokensOut: number }>;
}

export class ProviderError extends Error {}

export const TIMEOUT_MS = 30_000;
export const TEMPERATURE = 0.2;

export function userMessage(input: InsightInput, jsonSchema: object, retryNote?: string): string {
  let msg = `Input:\n${JSON.stringify(input)}\n\nReply with one JSON object that matches this JSON schema:\n${JSON.stringify(jsonSchema)}`;
  if (retryNote) msg += `\n\nYour previous reply was rejected for these reasons. Fix them and reply again with JSON only:\n${retryNote}`;
  return msg;
}

/** Parse JSON from model text, tolerating a ```json fence. */
export function parseModelJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{'),
      b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        /* fall through */
      }
    }
    throw new ProviderError('Model reply was not JSON');
  }
}

export async function postJson(url: string, headers: Record<string, string>, payload: unknown, signal?: AbortSignal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(payload),
    signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ProviderError(`Provider returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  return (await res.json()) as any;
}
