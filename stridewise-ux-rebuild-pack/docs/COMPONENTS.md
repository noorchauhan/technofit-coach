# Components

All values use the tokens in `design/tokens.css`. Starting styles are in `design/v2-reference.css`.

## New: TabBar

Sections of one thing (a run; the admin area; the phone bottom bar).

| Property | Value |
| --- | --- |
| Element | `nav` with `aria-label`, containing links |
| Height | 48 px (56 px for the phone bottom bar) |
| Tab | Flex 1 on phones; content width with 20 px side padding on desktop; 15 px text |
| Active | 600 weight, 3 px `--ink` underline, `aria-current="page"` |
| Inactive | 400 weight, 3 px transparent underline |
| Surface | `--paper` with a 1 px `--line` bottom border (top border for the bottom bar) |
| Count | 2 to 4 tabs. Never scroll sideways |

Props: `items: { label, to }[]`, `ariaLabel`.

## New: ListRow

One item in a list that opens something.

| Property | Value |
| --- | --- |
| Element | link (or button when it expands in place) |
| Min height | 44 px; 12 px vertical padding |
| Left | Title (17 px, 600) and optional one detail line (`data` style: Plex Mono 14/20, `--ink-muted`) |
| Right | Optional status (dot + word) OR number (Barlow 30) OR short mono text; then a chevron |
| Divider | 1 px `--line` below |
| Selected (desktop columns) | `--volt-tint` background, 6 px radius, 600 title |
| Never | More than one detail line; more than one thing on the right besides the chevron |

Props: `to | onClick`, `title`, `detail?`, `status?: { tone, label }`, `value?`, `selected?`, `expanded?`.

## New: Status

Dot (10 px circle) plus a word, 14/20, 600. Tones: `within`, `close`, `outside`, `neutral` (`--ink-muted`).
The word is required. Replace any existing dot-only or colour-only indicators with this.

## New: Chip (filter)

44 px tall pill, 16 px side padding, 14 px 600 text, `--paper` with 1 px `--line` border. Active: `--ink` fill,
`--chalk` text. Shows a count after the label. One active per group; implemented as links or a radio group.

## Changed: MetricCard and BandScale

- In group cards on the Measures tab the metric is not its own bordered card: label left, value and unit right,
  scale below, state words below that.
- Value uses Barlow 30 in lists and Barlow 44 only on the measure detail page.
- Confidence line appears only for medium or low.
- Scale captions ("ideal range", "this run") move to the measure detail page; in lists the scale has no captions.
- One-sided ranges read "up to 10", not "0.0 to 10.0".

## Changed: FocusCard

Ink background, volt uppercase label, headline (21/28, 600), one cue line. No body paragraphs, no lists. The long
notes live in a disclosure on the Measures tab.

## Changed: top bars

- Phone: 44 px controls; back arrow with an accessible name that says where it goes; title; at most one action.
- Desktop: product name, primary nav, "New analysis" as a small primary button, coach name, Log out.

## Type and size corrections to apply everywhere

- Minimum text size 13 px (today 12 px and 11 px are in use).
- Corner radius only 6 px, 12 px or pill (today 2 px and 3 px are in use).
- Every interactive control at least 44 px in its smaller dimension.
