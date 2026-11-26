# Stridewise UX rebuild pack for Claude Code

A focused change set for the existing Stridewise repo: restructure the coach, athlete and run screens so each
level shows only what it needs. No engine or database redesign.

## How to use

1. Unzip this folder INTO the root of the existing project (next to `apps/` and `packages/`), so it sits at
   `<repo>/stridewise-ux-rebuild-pack/`. Commit or stash your current work first.
2. Start Claude Code in the repo root.
3. Open `PROMPT.md`, copy everything below the line, and paste it as your first message.
4. Claude Code works through `docs/BUILD_ORDER.md` one step at a time and stops after each for you to check
   at http://localhost:5173.

## Contents

| Path | What it is |
| --- | --- |
| `PROMPT.md` | Kickoff prompt |
| `docs/UX_AUDIT.md` | What was wrong in the live app, with the measurements behind each finding |
| `docs/REBUILD_SPEC.md` | Screen-by-screen specification: routes, content, what is hidden, states, data needed |
| `docs/COMPONENTS.md` | The two new components (TabBar, ListRow) and the changed ones, with exact sizes |
| `docs/BUILD_ORDER.md` | Twelve steps, each with a pass/fail check |
| `docs/RELATED_ISSUES.md` | UI bugs to fix along the way, and the separate accuracy problem that is NOT part of this pack |
| `design/DESIGN_SYSTEM.md`, `design/tokens.css`, `design/tokens.json` | The Stridewise design system |
| `design/v2-reference.css` | The shared styles of the new screens, written with tokens |
| `design/screens-v2/` | Reference markup for the seven rebuilt screens (A to G) |
| `design/screens-v1/` | The earlier reference screens, for the parts that stay as they are |

Live canvas (private to the owner): https://claude.ai/artifact/31RwGUX4bKrzHy9Cz7XUwb#page-v2
All names and numbers in the reference screens are sample data.
