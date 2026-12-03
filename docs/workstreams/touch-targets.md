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

- Full screen on phones: 40, the engine's 52 px phone top row has 40 px inside its padding (a 44 px
  button trips the layout-overflow guard). Engine gap if we want more: a 56 px phone top row.
- Altar "Next new piece": 36, budgeted altar-column lane.
- Phone Codex page tabs: 36, every Codex page must fit above them on the SE.

## Known trade-off

- Short phone (852×270) Settings, Sound & Comfort: the taller rows fold Interface below the fold
  (scroll thumb shown); it used to fit whole.

Gates: `pnpm check`, `env -u NODE_ENV pnpm build`, e2e layout-fit + title + stormwatch (35 passed).
