# Stridewise build pack for Claude Code

Everything needed to build the running form analysis web app end to end with Claude Code.
"Stridewise" is a placeholder name.

## How to use

1. Unzip this folder and open a terminal in it.
2. Run `claude` (Claude Code) in this folder.
3. Open `PROMPT.md`, copy everything below the line, and paste it as your first message.
4. Claude Code reads `CLAUDE.md` automatically and works through `docs/BUILD_PLAN.md` phase by phase, stopping after each phase for you to check.

You will need: Node 20 or newer, pnpm, and (for AI insights) an OpenRouter, Gemini or Anthropic API key placed in `.env`. The app runs without a key, using rule-based explanations.

## What is inside

| Path | What it is |
| --- | --- |
| `PROMPT.md` | The kickoff prompt to paste into Claude Code |
| `CLAUDE.md` | Standing project rules Claude Code follows throughout |
| `docs/SPEC.md` | Product scope, architecture, data model, API, auth, capture protocol, quality gates |
| `docs/ML.md` | The analysis pipeline, gait event detection and every metric definition |
| `docs/ML_RESEARCH.md` | Deep research on Ochy's published material and the underlying science, with sources |
| `docs/INSIGHTS.md` | The LLM input/output contract and controls |
| `docs/DESIGN.md` | Design brief, tokens summary, screen inventory, responsive rules |
| `docs/BUILD_PLAN.md` | Seven phases, each with an acceptance gate |
| `docs/SOURCES.md` | Source links |
| `design/` | `tokens.css`, `tokens.json`, brand README, and reference markup for 11 screens (5 desktop, 6 mobile) |
| `seed/` | Starter reference bands, drill library, LLM system prompt, Zod insight schema, `.env` example |
| `starter/` | Type-checked starter code: keypoint map, angles, filters, first-pass gait events, pose worker, auth routes |
| `scripts/fetch-models.sh` | Downloads the MediaPipe pose model (not bundled; fetched at setup) |

## Things to know before you start

- The reference bands in `seed/reference-bands.json` are starting defaults, not validated thresholds. Have a physiotherapist or biomechanist review them.
- The starter gait event detector is deliberately simple and over-estimates contact time; the build plan makes Claude Code improve it against a synthetic gait generator before any UI is built.
- Real accuracy can only be proven with real runners. Phase 7 builds the labelling and comparison tools for that.
- Supply three or more real side-view running clips (60 fps or higher) when Claude Code reaches Phase 2.
