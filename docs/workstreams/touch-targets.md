# touch-targets: 44 px controls on touch devices (D-027, D-039)

Branch `fix/touch-targets`. The only source change is `games/last-rune/ui/chrome-styles.ts` (shared file).

## What changed (2026-12-02)

- **Phones** (css units, `--tc-tap-min` 44): confirm buttons (`.lr-confirm`: Cancel / Go to Discord /
  Keep my progress / Start over / settings confirms) were drawn 28 px tall; now 44. Also raised to 44:
  title and stone/gold buttons, the Stormwatch toast's Link Discord (32), open hall-menu items (32),
  Settings tabs (34), ✕ (36), Export/Import/Reset (36), title links (36), save-code textarea (38),
  Codex ✕ (now 44×44 with a wider gutter). Segment toggles are 44 tall outside (42 buttons + 1 px frame)
  so the slider and toggle rows stay level and the Settings fold still lands on a whole row.
- **Tablets** (`[data-form-factor="tablet"]` + `pointer: coarse`, frame units): design px scaled
  buttons to ~39 CSS px on an iPad. All buttons, links, codex nav/✕, selects, sliders and the textarea
  get a 44 CSS px floor (selects and sliders divide by `--tc-zoom`, which zooms them). Settings rows
  close their gaps so the iPad panel still shows Link Discord above Done.

## Left under 44 drawn (each keeps a 44+ invisible `::before` hit area)

- ~~Full screen on phones: 40~~ fixed in `fix/fullscreen-44` (below).
- Altar "Next new piece": 36, budgeted altar-column lane.
- Phone Codex page tabs: 36, every Codex page must fit above them on the SE.

## Known trade-off

- Short phone (852×270) Settings, Sound & Comfort: the taller rows fold Interface below the fold
  (scroll thumb shown); it used to fit whole.

Gates: `pnpm check`, `env -u NODE_ENV pnpm build`, e2e layout-fit + title + stormwatch (35 passed).

## fix/fullscreen-44 (2026-12-02)

- Phone top row (48 px, `CHROME_LAYOUT`) padded 2 px top and bottom instead of the engine's 4, so
  Full screen and any direct control in that row are drawn `var(--tc-tap-min, 44px)`: 40 → 44 on
  every phone, landscape and portrait, no overflow. Row heights unchanged. Drop the game-side pad
  when the engine ships `--tc-bar-pad` (engine gap, already planned upstream).
- Upright title links row (44 px on the SE): its 44 px links overflowed the engine's 4 px pad
  (a pre-existing overflow from the touch-targets pass, se/iphone portrait). No vertical pad there,
  links centred.
- New e2e `tests/e2e/touch-targets.spec.ts`: top-row controls ≥ tap-min and inside the row, no
  `layout.overflows()` and no `[layout]` warning, on the four phones in both orientations and the
  short phone in landscape.

## Fresh-eyes review 2 (review/fresh-eyes-2)

Fixed:
- Segment toggles (Settings) are 44 per segment now; the frame is an inset outline, so the whole
  toggle stays 44 and level with a slider row.
- iPad journal page arrows: 39 → 44 (tablet floor).
- Touch tablets get the phone's door plates and "Start here"/"Next" tag in the hall (no hover to name
  a door); desktop unchanged. CSS follows `[data-touch]`.
- Short-phone journal: the page list starts under its head (the first row covered "2 of 16 pages").
- Solve card grant: "New gem: Bend" → "Bend is yours now" (a fixed Bend was already on the board).

The "?" 45×36 on the short phone is a Codex page tab (an unfound gem), not the altar Rule tab (44
already). It stays 36 drawn, with the 44 `::before`, for the SE fit above.

Left as minor (logged, not fixed):
- Short phone hall: the locked "The Last Rune" plate sits right above the Intake Desk door.
- The held-gem ghost slightly overlaps the next socket's ring.
- The altar legend ("R or scroll to turn" vs "tap ↻ to turn") does not refresh when the input mode
  flips mid-scene (hybrid touch + keyboard only).
