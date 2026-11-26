/**
 * Claude models offered in Admin › AI settings when the provider is Anthropic.
 * Exact model IDs (no date suffixes). Admins can also type any other model name.
 */
export type ClaudeModelOption = { id: string; label: string; note: string };

export const ANTHROPIC_DEFAULT_MODEL = 'claude-opus-5-5';

export const ANTHROPIC_MODELS: ClaudeModelOption[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Recommended default. Higher cost.' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Fast and capable. Medium cost.' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Fastest and lowest cost.' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2', note: 'Most capable, highest cost.' },
  { id: 'claude-opus-5', label: 'Claude Opus 5 (previous)', note: 'Previous Opus.' },
  { id: 'claude-sonnet-5', label: 'Claude Sonnet 5 (previous)', note: 'Previous Sonnet.' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (previous)', note: 'Previous Haiku.' },
];

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
export const CLAUDE_SERVER_FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

/** Models that accept `output_config.effort` (not Haiku 4.5). Unknown typed-in names get no effort setting. */
export const CLAUDE_EFFORT_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-fable-5',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-opus-4-8',
  'claude-opus-4-7',
  'claude-opus-4-6',
  'claude-sonnet-5-5',
  'claude-sonnet-5',
  'claude-sonnet-4-6',
  'claude-haiku-5-5',
]);
