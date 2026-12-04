# Plan

**Goal:** ship *The Last Rune*: free browser game, 16 machines, about 1 hour, WebGPU, released on GitHub Pages (itch.io cut, D-047). Built from [design/pitch-v0.3.md](design/pitch-v0.3.md).
**Target:** no fixed date (user direction, D-011). Milestones are sequential gates, finished when their exit criteria are met. Quality over speed.

## Hard constraints
- **Intuitiveness matters (D-027).** A new player must understand what to do, what the target is and what each piece does without a manual. Every visual must tell the truth about the rules. Any confusion in a playtest is a bug, and it goes to the top of the queue.
- **WebGPU only.** Unsupported browsers get a styled "use Chrome / Edge / Safari" screen (D-002).
- **Procedural art.** All visuals come from code (shaders, SDF, generated textures); no external art (D-001). Audio is procedural too (WebAudio synthesis).
- **Browser-only storage.** Saves use `localStorage`. No backend, no Fly.io (D-004).
- **Public repo.** No secrets, tokens or personal data. Discord invite URL lives in one config constant.
- Static build served from the GitHub Pages sub-path (relative asset URLs). Cross-site iframe embedding stays an engine platform option (D-047).

## Milestones

| # | Milestone | State | Exit criteria |
|---|---|---|---|
| 2026-11-02 | "Browser double tap zoom should be disabled, it messes with gameplay" | PM: viewport no-scale, touch-action, block dblclick/gesture/ctrl-wheel zoom (keyboard zoom kept) | ✅ merged; awaiting user check |
| 2026-11-02 | Ending: "don't give details about the discord, just note that he found friends there… he isn't a bot on the server. Just a game character." Author is ThunderSoap, owner of ThunderClap Gaming | ending-2 (D-032); new copy approved by user ("I love it") | ✅ merged |
| 2026-11-02 | "Codex should use proper images"; "unlock the entry when you see it, not after you unlock it" (showing locked/unlocked is fine) | codex-2 | ✅ merged (D-035) |
| 2026-11-02 | "make sure the discord link and kofi link have a copy option if pop ups are browser blocked" (+ "make sure our game engine logic can handle external links") | link-copy (D-036) | ✅ merged |
| 2026-11-02 | "put a fun donate/buy me a coffee thing on main menu and end screen with my kofi" | ending-2 (D-034) | ✅ merged |
| 2026-11-02 | "Smooth gameplay up to unlocking capacitor. How it works is not super clear with the double striking thing" | capacitor-clarity | ✅ merged (D-033) |
| 2026-11-02 | "Is storm cell 2 even winnable without being able to rotate splitters?" (it is: 1 solution, Splits take any side and fork perpendicular, so the player read Split as directional) | split-rotate: user chose "one input and rotate like everything else" (D-031) | ✅ merged; awaiting user check |
| 2026-11-02 | After turn-clarity: "rotate should save rotation without enter key and should be more intuitive on text" | turn-2 | ✅ merged; awaiting user check |
| 2026-11-02 | Re-check after onboarding-2: intake desk "great and clear and intuitive", but "maybe some bugs on rotating vs selecting". Second stage (splitter-mill, probably) "confusing as all hell with the layout and rotating desired… I thought I would rotate the splitter, but then the rotate looked like the piece I was placing" | turn-clarity | ✅ merged; awaiting user check |
| M0 | Scaffold | ✅ done | Repo, tooling, docs, CI, GitHub public |
| M1 | Foundations (wave 1) | ✅ done | WebGPU renderer and post stack demo; engine systems; charge sim, solver and 16 puzzles verified; progression and content data; itch pipeline and CI |
| M2 | Playable vertical (wave 2) | ✅ done | Title → Hall → Puzzle → Solve loop with real data and save/continue; Codex; procedural gem and stone art |
| M3 | Content complete (wave 3) | ✅ done | All 16 machines playable at the altar; dressed hall with distinct machine silhouettes; Journal, FUSE lines, Ending and Discord door; audio; storm/mist/candles |
| M3α | **Alpha release: GitHub Pages** | ✅ alpha-1 (2026-11-02) | Pages already deploys on every push (D-023). Alpha = labelled run (`alpha-1`), `VITE_RELEASE_LABEL` on the title, GitHub pre-release, playtest link to the user |
| M4 | Polish + playtest | ⏳ | Solver-driven full-run playtest, perf pass (incl. integrated GPU), a11y pass, difficulty-fun phase 2, bug bash, user feedback items closed |
| M5 | **Release: GitHub Pages v1.0** (PM's finish line; desktop + iPad per D-041) | 🟡 Phase 0 | Polished build live on Pages, GitHub Release + `v1.0.0` tag |
| — | ~~itch.io launch~~ | ✂️ cut (D-047) | Pages is the release; the engine keeps the itch iframe as an option |

## Fun and difficulty (continuous, D-021)
A standing **difficulty-fun** workstream owns the difficulty curve from wave 2 through M4: a difficulty model and novice bot, a target curve, puzzle retunes, a dev puzzle viewer, then a playtest loop (local-only metrics, FUSE hint ladder) after the alpha. Exit criteria for M4 include: user playtest confirms the curve feels right, no puzzle is an outlier against its target, and the finale is the hardest and most satisfying.

## ThunderClap engine roadmap (D-041)
Source: [engine/refactor-plan.md](engine/refactor-plan.md) (the user's plan). Up to 10 top-level agents. Phases run in order, each with a gate; Phase 4 may run alongside 3.

| # | Workstream | Branch | Phase | Depends on | State |
|---|---|---|---|---|---|
| 1 | Ship v1.0 (desktop + iPad), tag `v1.0.0`, baselines | main / ws/v1-baselines | 0 | mobile-7 landed | ✅ Gate 0; GitHub Release published; itch upload with user |
| 2 | Workspace + `@thunderclap/engine` package + ARCHITECTURE.md | ws/workspace | 1 | 1 | ✅ merged, incl. engine e2e harness |
| 3 | Host layer (web) | ws/host | 1 | 2 | ✅ merged |
| 4 | Promote menu-nav, text-scale, device-mode, rotate card (camera2d dropped: addendum 1) | ws/promote-ui | 1 | 2 | ✅ merged |
| 5 | `createGame()` from game/ctx.ts | ws/create-game | 1 | 3, 4 | ✅ merged · **Gate 1 ✅** (engine 0.2.0-alpha.1 cut, no tag) |
| 6 | Gestures | ws/gestures | 2 | 5 | ✅ merged |
| 7 | Layout regions + overlay in CSS px | ws/layout | 2 | 5 | ✅ merged |
| 8 | Port title, hall, settings, journal, codex, ending | ws/port-chrome | 2 | 6, 7 | ✅ merged |
| 9 | Port altar part 1: magnify, altar input on Gestures, chrome polish | ws/port-altar | 2 | 8 | ✅ merged |
| 9b | Port altar part 2: altar rails on ctx.chrome, phoneFrameFor deleted, review fixes | ws/port-altar-2 | 2 | 9 | ✅ merged |
| 9c | Port altar part 3: right column (tray/gem/teach/verdict cards, FUSE lane) on regions, cards that cannot collide, board fills region; delete phone-styles.ts; altar-scene.ts < 2,000. Pulled into Gate 2 (D-040 add. 6) | ws/port-altar-3 | 2 | 9b | ✅ merged (altar-scene.ts 642 lines, phone-styles.ts gone) |
| 9d | Altar truth: hints from the room, over-charge preview, one badge rule, fixed gems unmistakable, Turn taught, Undo, plain copy | ws/altar-truth | 2 | 9b | ✅ merged |
| 9e | Chrome polish 3: title, portrait title, hall toast/labels, settings, codex, journal, ending | ws/chrome-polish-3 | 2 | 9b | ✅ merged |
| 9f | Solve truth: solved board renders exactly the built board (Channel direction, only powered gems lit, fixed collar kept, readable bloom) | ws/solve-truth | 2 | 9c | ✅ merged (render bug; rules were right) |
| 9g | Glyph truth: Split/Gate inputs legible, tray badge off the gem, ×0 dimmed real icon, Capacitor lit, calmer holding glow | ws/glyph-truth | 2 | 9f | ✅ merged (badge/glyph overlap test, no-turn-at-Strike e2e) |
| 9h | Teach 4: in→out diagrams on gem cards, Capacitor two-strike strip, gauge dot explained, Channels lie along their run, no mid-sum wraps | ws/teach-4 | 2 | 9c | ✅ merged |
| 9i | Chrome polish 4: hall legend, title/end-card button weight, end-card stats, journal caption | ws/chrome-polish-4 | 2 | 9c | ✅ merged |
| 9j | Strike free: Strike framed as a free test, no attempt counters, verdict as information (D-043; no live readout) | ws/strike-free | 2 | 9h | ✅ merged |
| 9m | Strike free 2: Capacitor plan vs arrival card on pre-filled phone boards; end card drops the miss count | ws/strike-free-2 | 2 | 9j | ✅ merged |
| 9k | Menu flow: audit and clean up title/hall/altar/solve/ending menus, one back pattern, Journal in altar menu (D-043) | ws/menu-flow | 2 | 9i | ✅ merged |
| 9l | Cover art: 8 itch covers rendered by the game at /cover-image/ for user review (D-043) | ws/cover-art | — | — | ✅ merged; user picked #8 fuse-portrait (D-043 add. 1) |
| 9n | Cover final: keep fuse-portrait, page off Pages, `pnpm cover` writes the PNG | ws/cover-final | — | 9l | ✅ merged (`pnpm cover`; /cover-image/ off Pages) |
| 9o | Dense board: board takes the space on phones, hit areas = cells, badges/orb off neighbours, loupe aim shots (D-040 add. 8) | ws/dense-board | 2 | G2 r7 | ✅ merged (SE Last Rune unchanged at 26.4 → 9r) |
| 9r | Dense board 2: The Last Rune on SE ≥ 32 px (compact side labels, trim carved edges, card lane uses height) | ws/dense-board-2 | 2 | 9o | ✅ merged (SE 26.4 → 32.3) |
| 9s | Card fit: no clipped card text in the phone column (held card + dot legend) | ws/card-fit | 2 | 9r | ✅ merged |
| 9t | Teach 6: gauge-dot language (D-043), two-strike wording, ○○ label, Capacitor card, Gate card, Amplify naming | ws/teach-6 | 2 | 9s | ✅ merged |
| 9u | Glyph truth 3: Bend two-armed when lit, Split input end at small size, built-in contrast, carved cells | ws/glyph-truth-3 | 2 | 9s | ✅ merged |
| 9v | Dense board 3: The Last Rune ≥ 40 px (≥ 34 SE), loupe off the target, labels on their gauges, orbs on screen | ws/dense-board-3 | 2 | 9s | ✅ merged (iPhone 40 not reachable without camera) |
| 9w | Polish 8: Turn/teach/legend shots, hall label, title FUSE + candles, menu dims Strike, stray diamond | ws/polish-8 | 2 | 9s | ✅ merged |
| 9x | Fit 9: Last Rune east card vs "in either strike"; FUSE gem names | ws/fit-9 | 2 | 9w | ✅ merged |
| 9y | Held gem: held tray glyph at full contrast with a shape ring, ghost of the held gem on the aimed socket and in the loupe, arrows = out / inputs = inward ports on Split and Gate, idle Amplify drawn idle, blocked cells not socket-like (D-040 add. 10) | ws/held-gem | 2 | G2 r9 | ✅ merged |
| 9z | Teach 7: "on strike 1 or 2", per-strike result on each gauge, every failing gauge named, one Gate sentence, "stores", Try again (D-040 add. 10) | ws/teach-7 | 2 | G2 r9 | ✅ merged |
| 9z2 | Polish 9: gauge needle shows what arrived after Strike (rests at 0 before), loupe clear of Needs labels and the hint card, hangout header emoji (D-040 add. 10) | ws/polish-9 | 2 | G2 r9 | ✅ merged |
| 9z3 | Teach 8: "Needs 8 on one strike" + one plain multi-strike rule; strike-labelled results; no Capacitor forecast; every piece taught on first sight (fixed too); Gate sentence by strike count; Amplify without "path" (D-040 add. 11) | ws/teach-8 | 2 | G2 r10 | ✅ merged |
| 9z4 | Glyph truth 4: port/arrow only on one-way gems (codex regression), Split port a hollow ring, Split vs Gate silhouettes, Capacitor straight line + shape (D-040 add. 11) | ws/glyph-truth-4 | 2 | G2 r10 | ✅ merged |
| 9z5 | Dense board 4: slim right column on dense altars (compact tray, rule behind a tab) so the board takes the width; smaller loupe clear of neighbours (D-040 add. 11) | ws/dense-board-4 | 2 | G2 r10 | ✅ merged |
| 9z6 | Polish 10: translucent aim ghost, ×0 gems keep colour, hold after first gem, portrait Settings, menu label clip, Control Booth Capacitor check (D-040 add. 11) | ws/polish-10 | 2 | G2 r10 | ✅ merged |
| 9z7 | Polish 11: arrival cards fit on the SE (spec catches overflow), drop "Again", "○○" once, Amplify card wording, Capacitor card without fixed numbers, no gold ring on the Control Booth decoy, Capacitor orientation consistent (D-040 add. 12) | ws/polish-11 | 2 | G2 r11 | ✅ merged |
| 9p | Teach 5: "Strike ×2" + pips, diagram-above-text cards, Amplify diagram, Needs-dot legend, solve/ending/menu/title minors (D-040 add. 8) | ws/teach-5 | 2 | G2 r7 | ✅ merged |
| 9q | Glyph truth 2: Split/Gate inlets at board size, Channels along their run, one tray orientation, disabled Turn/Undo/Clear, one lock badge (D-040 add. 8) | ws/glyph-truth-2 | 2 | G2 r7 | ✅ merged (Channel-across-run was a render bug; `rest-turn.ts`) |
| G2 | Gate 2: PM D-040 blind phone review ≥ 8/10 → user real-phone retest → Last Rune 1.1 → engine 0.2.0 | — | 2 | 9b | ❌ blind review 7: 7/7/7/7 (D-040 add. 8) → 9o–9s ✅; ❌ blind review 8: 8/7.5/7.5/7.5 (D-040 add. 9) → 9t–9x ✅; ❌ blind review 9: 7/7.5/7.5/7 (D-040 add. 10) → 9y–9z2 ✅; ❌ blind review 10: 7/7/7/7 (D-040 add. 11) → 9z3–9z6 ✅; ❌ blind review 11: 7/7/7/7 (D-040 add. 12) → 9z7 ✅. PM call: Phase 3 brought forward (one-overlay → camera), then blind review 12; real-phone retest whenever the user is ready → **D-046 (user): blind reviews stop; Gate 2 = user real-phone test of the Pages build.** 🔄 user testing: chain place (D-048) ✅, teach overlay (D-049) ✅. Then engine 0.2.0 extract, next game |
| 9.5 | One overlay: `ctx.ui` in CSS px on every form factor; delete `createCssChrome`, `legacyScale`, `avoid()`; desktop/iPad baselines unchanged. **Phase 3 entry condition** (D-044) | ws/one-overlay | 3 (entry) | 9c | 🔄 running; held from main until blind review 7 is compiled → up to date with main (133518b/b817c5e; e2e 201, engine 283, desktop 7 ✅). **Held (D-046)** until after the user phone test: desktop-720/iPad rasterization diffs (sharper text, ≤1 px edges). Decide at the engine-0.2.0 extract |
| 10 | Camera + math: matrix `Camera`, `fitRect` fed by `layout.freeRect`; delete `EngineCtx.device`, `fillBands`, `setFill(key)`, `device-mode.ts` (D-044) | ws/camera | 3 | 9.5 | ⏸ parked (D-046): reopen only if the user finds dense phone boards unplayable |
| 11 | Transforms + layer/depth sort | ws/transforms | 3 | 9 | ⏳ |
| 12 | `Renderer.render(frame, camera, target)`; `Host.requestFrame`; `GameLoop` takes its frame source from the host (D-044) | ws/render-call | 3 | 10, 11 | ⏳ |
| 13 | Port game shaders to camera block | ws/port-shaders | 3 | 12 | ⏳ |
| 14 | `?demo=mesh` | ws/demo-3d | 3 | 13 | ⏳ |
| 15 | host-electron package + builds | ws/host-electron | 4 | 3 | ✅ merged (D-042) |
| 16 | Last Rune desktop boot + e2e | ws/last-rune-desktop | 4 | 15 | ✅ merged; Gate 4 needs CI artefacts on 3 OSes + a run on the user's machine |
| 17 | Extract engine repo, publish engine-v1.0.0 | engine repo | 5 | 13, 16, Forgewilds ws 1 (no Forgewilds engine work before Gate 3, D-044) | 🟡 repo up (D-051): github.com/Mandalorian007/thunderclap-engine, history kept, README + example + GIF; Last Rune stays on its in-repo engine; publish/v1.0.0 ⏳ |
| 17b | Last Rune on the npm engine (D-052): first title on `@thunderclap-engine/engine` | ws/engine-npm | 5 | 9.5, 17 | ✅ merged ed4fedc; v1.1.0 next |
| 17c | Engine 1.2.1 refinement (D-052 add. 2): drop screen-fit, select hack, desktop scripts for upstream fixes | ws/engine-1-2 | 5 | 17b | ✅ merged; v1.1.0 released 2026-11-08 |
| 17d | First-release hardening (D-053): tests + app | ws/harden-tests, ws/harden-app | 5 | 17c | ✅ v1.1.1 released 2026-11-09 |
| 17e | Engine 2.x + WebKit Codex portraits: upstream `SnapshotRenderer` (2.0.2) and warm-on-destroy (2.0.3) fixes; game on `^2.0.3` | bug-bash | 5 | 17d | ✅ merged 2026-11-18 |
| 17f | Patch release: iPad background-tab crash (engine 2.0.4), phone end-card links, engine release-gate fixes (never tagged as 2.0.5; they ship in 2.1.0) | bug-bash | 5 | 17e | ✅ v1.2.1 released 2026-11-26 |
| 18 | Stormwatch game events + Discord linking (D-055): engine `events` module + the Stormwatch client (now the engine entry `@thunderclap-engine/engine/stormwatch`, E-046), hub HTTP API on Stormwatch Convex, Last Rune emits runs and offers Link Discord; Activities later | engine ws/stormwatch-events, stormwatch feat/game-events, then last-rune ws/stormwatch, ws/stormwatch-real | 6 | 17f | 🟡 engine 2.2.1 on npm and adopted (crash guard in the engine, `isFatal`; merged cb47fa3 and live 2026-12-04); hub live on `opulent-cat-636` (Discord linking on); `ws/stormwatch-real` merged (4b5d681) and the live Pages game points at the hub (59e6419). Link Discord is a top-level title button (feat/discord-top-level). ✅ v1.3.0 released 2026-12-04 (step 18). Launch step 17, the player check, passed 2026-12-03 ([stormwatch-launch.md](stormwatch-launch.md)). Discord Activities: spike done, PM decisions logged, probe waits on the user (last priority) |
| 18a | Touch polish for 1.3 (D-027, D-039): 44 px touch targets on phones and tablets, 44 px Full screen, fresh-eyes review 2 (tablet door plates, journal fixes, plainer solve and rotate copy); per-worktree e2e ports | fix/touch-targets, fix/fullscreen-44, review/fresh-eyes-2, fix/e2e-ports | 5 | 18 | ✅ merged 2026-12-02/03 on `main`; ships in 1.3 |

## Waves (Last Rune waves 1–5; up to 10 top-level agents from D-041)

| Wave | Workstreams | State |
|---|---|---|
| 1 Foundations | engine-render, engine-systems, rules-puzzles, progression-content, ship-ops | ✅ merged |
| 2 Playable vertical | game-shell, art-materials, audio-design, difficulty-fun (phase 1), art-props | ✅ merged |
| 3 Content complete | altar-scene, hall-art, story-scenes | ✅ merged |
| 4 Alpha + verify | hall-floor ✅, altar-clarity ✅, full-run ✅ (keyboard e2e through all 16 + playtest report), engine-cleanup ✅, engine-adoption ✅, then the playtest fixes before alpha: caption-layout ✅, altar-polish ✅; release label on title ✅; then the M3α pre-release | ✅ merged |
| 5 Polish | perf-tiers ✅, a11y ✅, polish-1 ✅, first-altar ✅, onboarding-2 ✅, title-fuse ✅, split-rotate ✅, turn-2 ✅, turn-clarity ✅, capacitor-clarity ✅, codex-2 ✅, ending-2 + Ko-fi ✅, link-copy ✅, candle-light ✅, difficulty-2 ✅ (D-037), bug-bash ✅, perf-low ✅, finish-1 ✅, screens pruned ✅; remaining: user playtest check, minor backlog | ✅ polish round 2: tidy-2, newcomer-2, newcomer-3; ✅ ending-3 (D-038); ✅ tidy-3 (last minor items); ✅ lore-1 (make the twist land); 🟡 phones (D-039): mobile-perf ✅, mobile-ui ✅ but unplayable on a real phone → mobile-2 ✅ (PM blind review 6/10) → mobile-3 ✅ board / chrome ✅ / ending ✅ → gate review 1 6.25/10 ✗ → mobile-4 ✅ board / ✅ chrome → gate review 2 6.25/10 ✗ → mobile-5 ✅ board / ✅ moments / ✅ chrome → gate review 3 6.1/10 ✗ → mobile-6 ✅ zoom / ✅ board / ✅ moments / ✅ chrome → integration ✅ → gate review 4 ❌ 6.4 → mobile-7 ✅ zoom / 🟡 teach / ✅ strike / ✅ hall / ✅ ending → D-041: gate review 5 cancelled; phones move to Last Rune 1.1 on the engine layout model (Phase 2, D-040 gate there); user playtest when ready |
| 6 Ship | v1.0.0 release on Pages (itch kit cut, D-047) | ✅ |

## User feedback backlog
Each item stays here until it is verified in a merged build. The owning workstream is in brackets.

| Date | Feedback | Owner | State |
|---|---|---|---|
| 2026-11-02 | "Make our cute robot on the home page wander around a bit and say random stuff just for immersion" | title-fuse | ✅ merged; awaiting user check |
| 2026-11-02 | Re-check after first-altar: gem helper cards ("new item") block the grid; they should fade and be hover/focus pop-ups. "Is the bend a fixed direction? Should it be rotated?" (fixed vs rotatable gems not readable) | onboarding-2 | ✅ merged; awaiting user check |
| 2026-11-02 | alpha-1 playtest, intake desk: "didn't know what the target was, how to place, and the purple indicator had a shape I followed but the lightning went the other way. Confusing for a new user; address this first." | PM (glyph) + first-altar | ✅ Bend/Gate glyphs match rules (811f25c); ✅ first-time flow (first-altar); awaiting user re-check |
| 2026-11-02 | Get the real puzzles in (the live build still has stubs) | altar-scene | ✅ all 16 playable (cebe8a7) |
| 2026-11-02 | Machines are plain boxes; make them machines/buildings with more flavour on the factory floor | hall-art ✅ silhouettes; hall-floor ✅ pipes, cables, lamps, crates, puddles; readable alcove states | ✅ (4a0b76b) |
| 2026-11-02 | UI/UX must be clear, clean and intuitive (hall and altar) | ✅ altar-clarity, hall-floor, caption-layout, altar-polish; confirm with the user on alpha-1 | ✅ pending user check |
| 2026-11-02 | "Touch only that" leaves players unsure what to touch, and "touch nothing but that" makes them afraid of mistakes, now that many things glow | PM: hall first-entry, intake-desk arrive and teach nudge rewritten to name the gold doorway / tray / bright socket and say mistakes are free (77f61c5); pitch and script updated | ✅ |
| 2026-11-02 | Auto-formatting on | PM | ✅ D-024 |
| 2026-11-03 | After playing alpha-1: Discord is a community hangout, make the chat ending more fun, real emoji reactions not coloured circles, sidebar is the most interesting (screenshot). Picked: bring chat back, real channel names | D-038; ending-3 | 🟡 running |
| 2026-11-02 | "Make judgements for quality and focus on polishing things up." Don't worry about Firefox. User playtests when time allows | PM: wave 5 polish run (candle-light, difficulty-2, bug-bash, perf-low, finish-1); Firefox dropped as a target | ✅ merged |
| 2026-11-02 | Candles overwhelm the selectable-item highlight: tone down, or make them a warm flicker | candle-light (PM judgement: both; selection always brightest) | ✅ merged; awaiting user check |
| 2026-11-02 | The FUSE-is-the-Builder twist isn't obvious: "I didn't even pick up on that twist" | User: keep the lore, make it easier to catch. PM: lore-1 (FUSE says it once plainly, page 16 signature reads as his, clues ramp through tiers 2–3) | ✅ |
| 2026-11-03 | Support phones: "it's fine if it's horizontal only, but both would be cool" | D-039: landscape is a must, portrait where clear. mobile-ui (layout + touch) and mobile-perf (GPU/memory/audio/lifecycle) | ✅ merged; real-device check pending |
| 2026-11-03 | Real phone: "absolutely unplayable… help menus cover the full screen… bottom buttons go almost to the center… text boxes are huge wrapping messes" | mobile-2: a phone layout designed for phones (not inflated desktop), hard space budgets, realistic Safari viewports; PM reviews contact sheets, not rules | ✅ merged. PM blind review 6/10 → mobile-3 (D-040) ✅ merged; gate review 1 6.25/10 → mobile-4 ✅ merged; gate review 2 6.25/10 → mobile-5 ✅ merged; gate review 3 6.1/10 → gate 4 ❌ 6.4; mobile-7 landed (teach pending); D-041 moves phones to 1.1 on the engine layout model |

## Playtest findings (full-run report, docs/design/playtest-report.md)
| Sev | Finding | Owner |
|---|---|---|
| S1 | FUSE's caption covers tray slot 6 (control-booth) and the machine label (intake-desk) | ✅ altar-polish lanes + altar `fuse.avoid(tray)` |
| S2 | Caption cuts text mid-word at 960×540 (was mid-typing, not clipped); covers right-hand hall alcoves; sits over the settings dialog | ✅ caption-layout |
| S2 | Big boards: blocked vs open sockets hard to tell; board very dark before first strike | ✅ altar-polish (X caps may be too loud on dense boards: alpha feedback) |
| S2 | Last rune: "Needs N" labels float far from the board | ✅ altar-polish |
| S2 | Hall first entry: nothing marked the intake desk; locked alcoves near black | ✅ hall-floor (gold doorway, backlit locked alcoves); recheck in alpha |
| S3 | Settings key hint "O" reads as "0" | ✅ caption-layout |
| S3 | Enter on a placed gem rotates some gems, picks up others | ✅ altar-polish |
| S3 | Fizzle tag over the board; gem tooltip over FUSE; 114 key presses for 20 gems on archive | ✅ tags, tooltip; ✅ presses 808→564 overall, archive 55 (polish-1: G jump, sliding cursor, route-ordered plan) |
| — | Splitter-mill: storm stand overlaps the west machine's roof | ✅ altar-polish |
| — | No first-appearance FUSE line for Channel | ✅ altar-polish |

**Decisions (PM):** altar route preview stays on (direction only, never charge), revisited in difficulty-fun phase 2 with alpha data. The exact line goes in the verdict banner, not FUSE's caption, so the solve moment doesn't cut him off.

## Polish backlog (wave 5 unless picked up earlier)
- Altar: FUSE's caption still covers the tail of the bottom key-hint line; move or shorten the hints.
- ✅ Intake-desk first visit trimmed to one FUSE card (difficulty-2, D-037).
- ✅ Hall: capacitor-bay washout, puddles, vignette (candle-light). Open alcove doorway reads white-gold rather than gold (minor). 16 light slots: two are used by the wing lamps.
- ✅ Ending credits backing, door bloom, eased post (engine-adoption).
- ✅ HUD focus restore fixed in engine (a11y): `focusHome` + `buttonKeys`.
- ✅ Text size setting 100/125/150% (polish-1, D-025).
- ✅ Caption no longer covers the altar key-hint line (polish-1).
- ✅ Archive key presses 109 → 55; all 16: 808 → 564 (polish-1, D-026). Refresh the Keys column in `docs/design/playtest-report.md` from this run.
- ✅ Settings and Codex fit at every text size (bug-bash).
- ✅ Bug-bash S3 leftovers (finish-1). ✅ device-lost halt and clipboard drop (tidy-2).
- ✅ Pruned `docs/design/screens` (41 MB → 2 MB playtest set; history keeps the rest; new shots go to ignored `screens/local/`).
- ✅ Perf follow-ups (perf-low): timestamp GPU timing, Low composite at scene res, ending in budget at DPR 2. Left: synth in a Worker would remove 40–80 ms load tasks (optional); loop keeps ticking under the device-lost dialog (S4).
- Optional altar board readout key for screen readers (a11y S3).
- Ending UI copy (FUSE's 3 captions, title card, credits naming ThunderSoap) pending user confirmation; the chat mock is gone (D-032).

## Engine adoption (✅ engine-adoption merged; remaining: altar item 7 → altar-polish)
1. Ending: use `post.blendTo` instead of washes hiding preset swaps.
2. `art/props/storm.ts`: use `createPingPong`, and destroy its material in `destroy()`.
3. ~~bolt/storm/fuse: share one `perDrawUniforms` material~~ skipped: different shaders and blend modes, one instance each, and per-draw uniforms stop bolt batching.
4. Emboss and mask textures: use `textureFromPixels` / `{ linear: true }`.
5. game-shell: `globalKeys: ['KeyC','KeyO','KeyJ']` ✅; the HUD blur stays (see polish backlog).
6. `audio/render.ts`: import `OfflineContextFactory` from `@engine/audio`.
7. Altar: use `particles.clear()` and the default bolt timing where it looks right (altar-polish).
8. Scenes that create a Fuse should call `fuse.destroy()` on exit.
9. e2e `press()` helpers can drop their frame waits (optional).

Engine gaps from waves 1–3: all closed by engine-cleanup (2026-11-02).
