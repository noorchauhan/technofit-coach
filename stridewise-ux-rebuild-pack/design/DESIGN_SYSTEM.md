# Stridewise

Stridewise is the working name for a web app that lets running coaches film an athlete, measure their running form in the browser, and get plain-language coaching advice. The look is a trackside notebook crossed with a scoreboard: chalk-white pages, near-black ink, one loud volt-green accent, and tall condensed numerals for the measurements. It is a first, small system (one light theme, no component library yet) made from scratch for this product; the name and every value are open to change.

## Voice

- Speak like a good coach at the side of the track: short, specific, calm. "Landing ahead of the hip" beats "suboptimal foot placement".
- Lead with the one thing to work on. Numbers support the sentence; they do not replace it.
- Never diagnose. Say "worth a look with a physio", not "injury risk".
- Sentence case everywhere. Labels in `label` style are the only uppercase text.

## Colour

- `chalk` is the page. `paper` is for cards and panels that sit on it. Separate them with a 1px `line` border, not a shadow.
- `ink` is all primary text and the dark video stage. `ink-muted` is secondary text; do not use it below 13px.
- `volt` is the single accent: the primary button, the selected state, the runner's skeleton on the dark stage. Text on `volt` is always `ink`. Never use `volt` for text on `chalk` or `paper`; it fails contrast.
- `volt-tint` is the quiet highlight: the ideal-range zone on a band scale, a selected row.
- `within`, `close` and `outside` mean a metric's state and nothing else. Always pair them with the word ("Within range", "Close", "Outside range") and a position on the scale, never colour alone. Use them for marks and small chips; keep sentence text in `ink`.

## Type

- `display` and `metric` (Barlow Condensed 600) are for the product name, page titles on the report, and measured values. Use tabular numerals for values.
- `title`, `heading`, `body` and `label` (IBM Plex Sans) carry everything else. Body is 17px so reports stay readable on a phone held at arm's length and when printed.
- `data` (IBM Plex Mono) is for units, timestamps, frame numbers and IDs.

## Layout

- Spacing steps are `space-2` (8), `space-4` (16), `space-6` (24) and `space-10` (40). Cards pad at `space-6`; page sections sit `space-10` apart.
- `radius-sm` for chips and inputs, `radius-md` for cards and the video stage, `radius-pill` for buttons and status chips.
- Borders, not shadows. One column on phones, two on tablets and up; the video stage always comes first.
- Print: white background, `ink` text, `line` rules, no solid colour blocks larger than a chip.

## Signature element: the band scale

Every metric is shown on a horizontal scale: a `line` track, a `volt-tint` zone for the ideal range, and one marker in the state colour at the measured value, with the value in `metric` style above it. This one component is what makes a report recognisably Stridewise.

## Not yet in the system

Logo, icon set, dark theme, and a coded component bundle. Use plain type for the name until a logo exists.
