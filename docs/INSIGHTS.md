# LLM insights contract

The LLM turns finished metrics into coaching prose. It never measures, never sees video (unless the admin enables the optional vision check), and never chooses a drill outside the allow-list.

## Provider interface

```ts
export interface InsightProvider {
  name: 'openrouter' | 'gemini' | 'anthropic';
  generate(input: InsightInput, opts: { model: string; system: string; jsonSchema: object }): Promise<{ output: unknown; tokensIn: number; tokensOut: number }>;
}
```

Start with OpenRouter (`POST https://openrouter.ai/api/v1/chat/completions`, OpenAI-compatible, `response_format: { type: 'json_schema', ... }`). Check the provider's current API reference before finalising request shapes; structured-output support differs by model. The model name is an admin setting, not a constant.

## Input (built server-side)

```json
{
  "athlete": { "height_cm": 172, "weight_kg": 64, "pace_min_per_km": 5.5, "goal": "first half marathon", "experience": "2 years" },
  "capture": { "view": "side", "surface": "treadmill", "fps": 120, "strides": 14 },
  "quality": { "overall": "good", "warnings": [] },
  "metrics": [
    { "key": "cadence", "value": 162, "unit": "spm", "band": [165, 185], "state": "close", "direction": "low", "confidence": "high" }
  ],
  "priorities": ["overstride_shank_angle", "vertical_oscillation", "cadence"],
  "previous": { "date": "2026-10-02", "changes": [{ "key": "cadence", "from": 158, "to": 162 }] },
  "allowed_drills": [{ "id": "d12", "title": "Cadence ladder", "targets": ["cadence", "overstride_shank_angle"] }]
}
```

Never include the athlete's name, email or date of birth.

## Output (Zod schema in `seed/insight.schema.ts`)

```json
{
  "headline": "one sentence the coach can say to the athlete",
  "strengths": ["..."],
  "focus_areas": [
    { "metric": "overstride_shank_angle", "finding": "...", "why_it_matters": "...", "cue": "...", "drill_ids": ["d12"], "certainty": "medium" }
  ],
  "progress_note": "...",
  "retest_in_weeks": 4,
  "caveats": ["..."]
}
```

Server checks after Zod: every `metric` exists in the input; every `drill_id` is in `allowed_drills`; no number appears in the prose that is not in the input (regex check; on failure retry once, then fall back).

## Controls

Temperature 0.2 · cache by SHA-256 of input + `PROMPT_VERSION` · store tokens in/out · timeout 30 s · one retry · rule-based fallback from `reference_bands.explain_*`.

System prompt: `seed/system-prompt.md`.
