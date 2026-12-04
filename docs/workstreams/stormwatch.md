# Workstream: stormwatch (D-055 game side: run events and optional Discord linking)

D-055: Last Rune reports facts (a run started, a run finished) to the Stormwatch hub, and a player can link Discord so rewards land in their Stormwatch wardrobe. The engine packages (`@thunderclap-engine/engine/events`, `@thunderclap-engine/stormwatch`) are not published yet. So this workstream builds the game side against a game-side seam: a no-op client (the shipped default, hub URL null) and a local fake for dev and e2e. The contract is in the stormwatch repo, `docs/game-events.md`.

## Scope
- The seam (`games/last-rune/stormwatch/`). Swapping in the real package is a one-file change (`stormwatch/index.ts`).
- `lastrune.run_started` / `lastrune.run_completed`, fired from the flow through the seam only.
- UX (D-027: clear, quiet, never naggy):
  - Link Discord on the end card and in Settings;
  - the linked state;
  - the reward toast;
  - the "reward waiting" note;
  - the sign-in round trip, including errors.
- e2e on the fake, and zero network with the default null hub.

## Done when
- With `STORMWATCH_HUB_URL = null` (committed), the game shows no Stormwatch UI and makes no request off its origin through a full run.
- The fake drives every state in e2e on desktop, iPad, the phone and the short phone, with zero layout warnings.
- `pnpm check` and `pnpm build` pass, as do the touched e2e specs, layout-fit, hardening and mobile-ending.
- Commit to `ws/stormwatch` and never merge. Log here.

## Log
- 2026-12-02: built. Everything is on `ws/stormwatch`.
  - **Seam:** `stormwatch/client.ts` holds the types. `noop.ts`, `fake.ts` (dev only, `?sw=fake`), `config.ts` (`STORMWATCH_HUB_URL = null`, `STORMWATCH_GAME_ID = 'lastrune'`), `index.ts` (the one swap point).
    - Nothing else imports an implementation.
    - The fake is gated by `import.meta.env.DEV`, so production builds drop it. A clean `vite build` contains neither the fake nor `__game`.
  - **Events:** the flow (`game/flow.ts`) takes an `EventSink` as its 5th constructor argument.
    - `newGame()` emits `lastrune.run_started` with `{ machines: 16 }`.
    - The first finish (when `completedAt` was 0) emits `lastrune.run_completed` with these fields:
      - `won: true`
      - `ending: 'door'`
      - `machines_solved`
      - `machines`
      - `duration_ms`
      - `play_seconds`
      - `attempts`
      - `breakers_tripped`
      - `journal_pages`
    - The payload is about 200 bytes, far under the 4 KiB limit. It is never re-sent on a replay. A unit test is in `flow.test.ts`.
  - **UI** (`ui/stormwatch-ui.ts`, copy in `content/stormwatch.ts`, plain words with no lore per D-005/D-032):
    - **End card:** a single quiet line under the Join and Ko-fi links. Unlinked it reads "Rewards go to your Stormwatch wardrobe." with a [Link Discord] button. When a reward is waiting it reads "Cloak of the Last Rune is waiting for you." Linked, it reads "Linked as X." or "Cloak of the Last Rune added to your Stormwatch wardrobe." On phones the line spans both grid columns in one row of 40 CSS px. On the short phone (under 300 px tall) it takes the closing line's place as a single text row with an inline, underlined Link Discord (its finger target is still 44 px), so it adds no height.
    - **Settings:** a "Discord" section. On desktop it sits in column 1 under Graphics; on phones it gets a third tab, "Discord". Unlinked shows the pitch, the waiting line and Link Discord. Linked shows "Linked as X." and Unlink, which brings a toast and keeps the rewards.
    - **Link Discord:** a short confirm ("You'll sign in with Discord, then come straight back here. Your progress is saved.", with Cancel and Go to Discord). Then the save flushes and `signIn()` runs.
    - **Boot:** `completeSignIn()` runs first.
      - Success shows "Discord linked as X." plus a toast for each claimed reward.
      - `#sw_error` shows a plain toast: "cancelled" for `access_denied`/`cancelled`, otherwise "Couldn't link Discord just now. You can try again from Settings."
      - Then an unlinked player with a pending grant gets the calm note once per session: "You have a reward waiting. Link Discord to claim it." with [Link Discord].
    - **Rewards during the ending:** they never toast over the scene (the ending clears toasts anyway). They show on the end card instead.
  - **e2e:** `tests/e2e/stormwatch.spec.ts` on the fake covers:
    - the end card round trip;
    - the pending note and Settings, linked and unlinked;
    - linked at the finish;
    - the error path;
    - layout fit on iPad, phone and the short phone;
    - the preview build with no hub: no controls, no off-origin request, even with `?sw=fake#sw_session=x`.
    - `full-run.spec.ts` now also asserts zero off-origin requests and no Stormwatch controls across the whole keyboard run.
  - **Screenshots** (in `docs/design/screens/local/`, not committed):
    - **desktop 1280×720:** `sw-desktop-endcard-waiting`, `-endcard-linked`, `-confirm`, `-linked-toasts`, `-pending-note`, `-settings-pending`, `-settings-linked`, `-settings-unlinked`, `-error`;
    - **iPad 1180×820, phone 844×390 (inset 47), short phone 852×270 (inset 59):** `sw-{ipad,phone,short}-pending-note`, `-endcard-waiting`, `-settings`;
    - **baseline:** `sw-short-baseline-endcard` (main, no Stormwatch).
    - Every Stormwatch toast carries `.lr-sw-toast` and is a compact 13.5 px on phones.
  - **Note for whoever runs gates locally:** a shell that exports `NODE_ENV=development` makes `pnpm build` emit a dev bundle, with `__game` and the fake in it. CI is unaffected. Run builds with `env -u NODE_ENV`.

- **2026-12-02 PM follow-ups (before merge):**
  - **Reward name:** the fake's finish grant is the real one, "Cloak of the Last Rune" (`item_id: back.lastrune`, rule `lastrune.finish`). Specs and copy expectations follow it.
  - **Payload = hub schema:** names unchanged; `flow.ts` points at `~/repos/stormwatch/src/features/games/lastrune.ts` as the schema. `duration_ms` is now `runDurationMs()`, the larger of wall clock (New Game to final solve) and accumulated play time, rounded to whole ms. It is never 0 on a reloaded save or a save whose start predates the stat, since the hub gates the cloak on ≥ 60 000 ms and XP on ≥ 30 000 ms. Unit test covers the legacy, long-wall and late-stamped cases, and that all count fields are ints.
  - **Short phone end card (proposal 4, fixed):** under `max-height: 300px`, Back to the hall moves to a third column right of the two link rows, so the card ends at about 257 px on the 270 px screen. The clipboard prop has no clear rest at that height, so its page is hidden and the card plate sits in front of it. New `mobile-ending` test "end card fits the short phone (852×270)": every control whole on screen, ≥40 drawn and ≥44 finger, no overlaps, card clears the slip, nothing covering Back, and Back really taps through to the hall. The Stormwatch spec's short-phone exemption is gone.
  - **All phone toasts compact (proposal 5, fixed):** `${C} .tc-toast` is now 13.5 px / 1.3 with 8×12 padding on phones, the same as the Stormwatch toasts. layout-fit stays clean.
  - **Screenshots refreshed:** `sw-*`, plus `mobile-ending-short-endcard`.

- **2026-12-02 Achievements (branch `ws/achievements`; hub side on stormwatch `feat/lastrune-achievements`):**
  - **The hub decides; the game only adds one fact.** `run_completed` now also carries `journal_read` (pages opened on the journal desk by the finish, `d.journal.read.length`). The hub manifest declares it (optional int), so older builds still validate.
  - **Four achievements, all once-only, all behind a plausibility floor** (win, ≥ 5 min, 16 of 16 machines, attempts ≥ 16, breakers ≤ attempts − 16, play time ≤ duration, read ≤ found):
    - Steady Hands: no breaker tripped.
    - Archivist: all 16 pages read. It also grants the rare off-hand "Journal of the Last Rune".
    - Storm Runner: under 30 minutes.
    - Struck True: one strike per machine.
  - **D-043 holds.** Nothing in the game mentions achievements before they are earned: no counters, no attempt score. They only show up afterwards as a surprise.
  - **End card and Settings use one line.** `rewardsLine()` in `content/stormwatch.ts`:
    - One reward keeps its old wording.
    - Several are counted, for example "2 wardrobe pieces and 4 achievements are waiting for you." or "… added to Stormwatch."
    - Game XP grants are ignored by the UI, so a real hub's XP never reads as "Run completed is waiting".
    - If more than 2 claimed grants arrive at once, the toast is a single summary.
  - **Fake hub:** `fakeAchievements()` mirrors the hub rules, including the floor, so seeded finishes (no strikes) still earn only the cloak.
  - **Tests:**
    - Unit: `content/stormwatch.test.ts`, plus `flow.test.ts` (journal_read).
    - e2e `stormwatch.spec.ts`: a perfect run, waiting and linked. The device fit test now uses the longest line.
  - **Screenshots:** `sw-desktop-endcard-many-{waiting,linked}` and `sw-desktop-settings-many`. `sw-{ipad,phone,short}-endcard-waiting` and `-settings` now show the summary line.

- **2026-12-02 UX review follow-ups (branch `ws/stormwatch-ux2`; findings 5–8 of `ux-review-stormwatch.md`):**
  - **5. No ask right after a "no".** A boot that handled `#sw_error` shows only the error toast, not the "reward waiting" note under it.
  - **6. The note doesn't repeat forever.** When it shows, it records the waiting grant ids and the time under `thunderclap:last-rune:sw-noted`, through `host.storage.open()` (ctx.ts passes it in). It shows again only when a grant id is new, or 3 days later (`noteDue`, `NOTE_AGAIN_MS`). With storage blocked it falls back to once per page load.
  - **7. Unlink says what it does first.** Under "Linked as X. [Unlink]": "Unlink stops new rewards going to this Discord account. Rewards you have stay." (`SW_COPY.unlinkNote`).
  - **8. One toast after linking.** Claims that arrive while `completeSignIn` runs, or while the linked toast is still up, join it: "Discord linked as Tinker. Cloak of the Last Rune added to your Stormwatch wardrobe." Several rewards use `rewardsLine` ("… 2 wardrobe pieces and 4 achievements added to Stormwatch.").
  - **Found on the way (pre-existing, fixed):** on the short phone (852×270) a returning player's title menu (Continue, New game, Settings: 152 px) overflowed its 108 px lane and cut Continue off at the top. Under `max-height: 300px` the three-button menu is now Continue across the top with New game and Settings side by side (chrome-styles.ts). New test in `title.spec.ts`. Also on phones held sideways, title toasts are capped at 38% wide so they wrap short of the menu lane and never cover Continue (asserted in the stormwatch device test).
  - **Tests:** unit `ui/stormwatch-ui.test.ts` (`noteDue`, `parseNoteSeen`). e2e `stormwatch.spec.ts`: merged linked toast (desktop and each device, exactly one toast), the note across reloads (quiet, again after 3 days, again for a new grant), no note after `#sw_error`, the Unlink line in Settings and on screen on phones.
  - **Gates:** `pnpm check` (616 unit), `env -u NODE_ENV pnpm build`; e2e with `E2E_PORT_OFFSET=870`: stormwatch, layout-fit, title, menu-flow, mobile-chrome, 51/51.
  - **Screenshots** (`docs/design/screens/local/`): `sw-desktop-{linked-toasts,error,settings-linked,pending-note}`, `sw-{phone,short,ipad}-{linked-toast,settings-linked,pending-note}`, `title-short-returning`.

### Proposals for the PM (not done here)
1. **No hub means no UI.** While the URL is null, every Stormwatch control is hidden: a Link button that can't link would break D-027. So the shipped 1.x shows nothing until the real client lands with a URL.
2. **Redirect, not popup.** Sign-in leaves the page and comes back to the title (the save is flushed first, and the confirm says so). A popup would keep the end card, but popups are blocked on iOS and in Discord Activities. Keep the redirect unless the engine's client prefers a popup.
3. **Unclaimed vs claimed in one stream.** `onGrants` delivers both: claimed grants toast as "added"; unclaimed ones raise the waiting note. If the engine package splits these into two callbacks, only `index.ts` adapts.
4. **(Fixed 2026-12-02, see Log.) Pre-existing, not from this branch: the end card on the short phone (852×270) already cuts off Back to the hall.** On main, Back spans 258–298 px on a 270 px screen (`sw-short-baseline-endcard.png`). `mobile-ending` never tests SHORT_PHONE. My line adds no height there, and the spec asserts Back stays put. The card itself needs a short-phone pass (card-fit follow-up).
5. **(Fixed 2026-12-02, see Log.) Pre-existing: plain-string toasts on phones are 26 CSS px** (`.tc-overlay .tc-toast { font-size: 26px }` in ui/styles.ts has no phone override), so e.g. the save toasts wrap to several big lines. I only scoped a fix to Stormwatch toasts. A general `${C} .tc-toast` size is a one-liner if the PM wants it.
6. **Copy says "wardrobe".** Confirmed by the PM.

## Real client (ws/stormwatch-real, 2026-12-02)

Replaces the stand-in with the engine packages: `@thunderclap-engine/stormwatch` 0.1.0 and `@thunderclap-engine/engine` 2.1.0 (`/events`). Neither is on npm yet, so the branch was built and tested against tarballs packed from a scratch copy of thunderclap-engine `main` (5af4321, version set to 2.1.0 in the copy only). The last commit, "deps: engine 2.1.0 + stormwatch 0.1.0 (merge after publish)", changes `package.json` only. **The lockfile must be regenerated after publish** (`pnpm install`), so CI's frozen install fails until then.

- **`stormwatch/real.ts`** (`createRealClient`): `createStormwatch` plus `createEvents<RunEvents, Grant>` sharing `identity: sw.identity` and `transport: sw.transport`. `index.ts` picks it when `STORMWATCH_HUB_URL` is set. With the URL null (committed) the production bundle does not contain it: no `v1/events` or `link/discord` string in `dist/`.
  - The package's `completeSignIn()` runs at construction (in `createCtx`, before the flow starts), so `#sw_session` leaves the address bar early. The seam's async `completeSignIn()` returns that result.
  - The Discord name comes from `me().account.name`. It is cached at `thunderclap:last-rune:sw-name` so "Linked as X" shows at once, and refreshed on each boot. A `me()` 401 on boot drops a stale session. If `me()` can't be reached right after sign-in, the link still stands and the copy says "Discord linked." with no name.
  - **What linking claimed:** `signIn()` stores the ids of the grants `pending()` last showed (`thunderclap:last-rune:sw-claim`). After the round trip, those ids are looked up in `me().wardrobe` and announced as one `catchup` batch, after the "linked" toast.
  - `unlink()`: a 401 counts as unlinked. An unreachable hub rejects and keeps the link, and the UI says "Couldn’t unlink just now. Try again in a moment."
  - Send failures go to the outbox's retry/backoff, never to the player (`onError` is silent).
- **Seam changes:**
  - `Grant` is now the package's type (re-exported).
  - `onGrants(cb(grants, mode))` takes `mode: 'live' | 'catchup'`.
  - `StormwatchSession.name` is `string | null`.
  - The fake passes `live` for a finish and `catchup` for what linking claims.
- **UI:**
  - A catch-up batch of more than one claimed reward is one toast: "N rewards added to your Stormwatch wardrobe."
  - XP grants (the hub's "Run completed", kind `xp`) read "+50 Stormwatch XP." and never as "Run completed added to your wardrobe".
  - The "X is waiting for you" lines name items only; XP still counts toward the generic waiting note.
  - The end card's linked line names the newest item, falling back to XP.
- **`scripts/check-boundaries.mjs`** also polices `@thunderclap-engine/stormwatch` entry points.
- **Tests:** `stormwatch/real.test.ts` (11, fake fetch, fake timers, MemoryStorage) covers:
  - no request at rest;
  - a live send with its grants and no `player_key` in the body;
  - offline: kept, no throw, sent on flush;
  - 429 with `Retry-After: 30`: waits ≥30 s, then delivers, with no dead letter;
  - a backlog from an earlier page arriving as one `catchup` batch;
  - `pending()` with `X-Player-Key`, and `signIn` storing claim ids and going to `/v1/link/discord/start`;
  - the sign-in return (hash cleared at construction, name, claimed grants as catch-up after the toast);
  - the sign-in return with `me()` unreachable;
  - `#sw_error`;
  - a stale session dropped on boot;
  - unlink on 401 vs offline.
- **Turning it on** (not in this branch; it needs a PM decision): set `STORMWATCH_HUB_URL` in `stormwatch/config.ts` to the hub. The hub's manifest for `lastrune` must list the game's origin(s) as `return_to` origins, and the hub must allow CORS from them.

### Rebased and caught up with the engine (2026-12-02, second pass)

Rebased onto `main` 17195d3, which brought achievements, the UX review fixes and remembered notes. Conflicts were resolved in main's favour: XP grants stay quiet (`shown()`), the one-line reward summaries stay, and the linked toast is single. The earlier bullet above about "+50 Stormwatch XP." toasts is superseded, and so is the 45d8448 commit message. XP never toasts. `SW_COPY.xpAdded` reads "+10 game XP" and is kept for when a line needs it.

Developed against tarballs packed (`pnpm pack`, per the engine's docs/releasing.md) from a scratch copy of thunderclap-engine `main` 31ebe59. In that copy only, engine was set to 2.1.0, host-electron to 0.4.0, and stormwatch was 0.1.0. They were installed in this worktree only and never committed. The branch's `package.json` names the npm versions.

- **`X-Player-Key`**: `createStormwatch` sends it on events itself. `real.test.ts` asserts the header, and that the body never carries the key.
- **Browser sign-in (desktop and app builds)**:
  - The seam gained `signInMethod()`, `beginBrowserSignIn()` and `resumeBrowserSignIn()`, with a `BrowserSignIn` that has `open`, `wait` and `cancel`. The real client maps these onto the package, and the fake follows `sw_method=browser`, `sw_blocked=1` and `sw_begin_fail=1`.
  - On Electron or Capacitor, Link Discord's confirm says "Discord sign-in opens in your web browser. Finish there, then come back here." and offers **Open my browser**.
  - A modal panel then shows three pulsing dots and "Finish signing in in your browser…", with "Sign in with Discord there. This links by itself once you’re done." and **Cancel** focused.
  - Cancel or Escape cancels the claim quietly.
  - If the open is blocked, the panel says so and offers **Open sign-in**.
  - If the hub can't begin, the panel closes and a plain toast says so.
  - If the game closes mid sign-in, it resumes waiting on the next start, and no reward note shows on top.
  - When the sign-in finishes, the usual "Discord linked as X. …" toast appears, including what linking claimed.
- **New errors, said plainly**:
  - `wrong_player`: "That sign-in wasn’t started on this device, so it wasn’t used. Nothing changed."
  - `stale_session`, `bad_session` or `session_expired` on boot become the seam's `{status:'ended'}`, which says "Discord is no longer linked here. You can link it again from Settings." once.
  - Also covered: `expired` and `state_expired` ("took too long"), `bad_state` ("finished in a different browser") and `already_linked`.
- **Electron `connect`**:
  - `package.json` has `thunderclap.desktop.connect: []`.
  - `scripts/desktop/connect.mjs` derives the list from `STORMWATCH_HUB_URL`: `[]` while it is null, `[origin]` for an https URL. It refuses http and relative URLs.
  - `--check` runs in `prePackage`. `scripts/desktop/connect.test.ts`, which is in `pnpm check`, fails if someone sets the hub URL without running `node scripts/desktop/connect.mjs`.
- **Tests**:
  - `real.test.ts` has 20 tests, including wrong_player, stale → ended, the full browser flow, cancel, resume, a refused claim, a blocked open and an offline begin.
  - `content/stormwatch.test.ts` checks that the error copy contains no raw codes.
  - `tests/e2e/stormwatch.spec.ts` has 21 tests. The desktop app suite covers link, cancel and Escape, the three error codes, blocked, begin fail, resume and ended. It also checks that the panel fits on iPad, the phone and the short phone, with its buttons drawn at least 44 px tall (main's touch-target floor).
  - Screenshots are in `docs/design/screens/local/`: `sw-desktop-browser-{confirm,waiting,blocked,linked,error,resumed}.png`, `sw-desktop-ended.png` and `sw-{ipad,phone,short}-browser-blocked.png`.

**Engine gap (upstream):** host-electron's `desktop.connect` exists on thunderclap-engine `main` but is still versioned 0.3.1 there. The npm 0.3.1 predates it, so it needs a release, assumed here to be **0.4.0**. If it ships under another number, change `^0.4.0` in `package.json` to match.

### Rebased onto main ceec93c (2026-12-02, third pass)

Main brought 44 px touch targets (`fix/touch-targets`) and the launch runbook docs. The rebase applied cleanly with no conflicts. Main's touch-target rules sit at the end of `CHROME_CSS`, so they still override this branch's older `.lr-sw-toast .tc-button { min-height: 32px }` line. The wait panel's Cancel and Open sign-in are `.lr-confirm .lr-row` buttons, so they draw 44 px on phones and on iPad. The panel-fit e2e checks that again, at 43.5 like `mobile-ending`. The steps below were rechecked and are unchanged apart from adding `link-copy` to the e2e gate.

#### Finish after publish (engine 2.1.0, host-electron 0.4.0, stormwatch 0.1.0 on npm)

1. In the worktree, check `pnpm view @thunderclap-engine/engine@2.1.0 version`, `pnpm view @thunderclap-engine/host-electron@0.4.0 version` and `pnpm view @thunderclap-engine/stormwatch@0.1.0 version`. If a number differs, fix the ranges in `package.json`.
2. Run `pnpm install`, which regenerates `pnpm-lock.yaml` from npm. Confirm that `git diff pnpm-lock.yaml` names only registry tarballs, with no `file:` entries.
3. Wire up `BrowserSignIn.closesBrowser`, which is new in stormwatch for engine 2.1.0. It is not in the local tarball this branch was built against, so this step has no code yet. The flag is `false` on Android, the desktop shell and installed PWAs, and `true` only on Capacitor iOS, where the in-app browser closes by itself.
   - Seam: add `closesBrowser: boolean` to the game's `BrowserSignIn` in `stormwatch/index.ts`. `real.ts` passes the package's value through. `fake.ts` defaults to `false` and returns `true` under a new `sw_closes_browser=1` flag. `noop.ts` needs nothing.
   - Copy: add `SW_COPY.waitClose` in `content/stormwatch.ts`: "When Discord says you're signed in, close the browser to come back." Use the typographic apostrophe (’), like the rest of `SW_COPY`.
   - UI: in `ui/stormwatch-ui.ts`, when `signIn.closesBrowser` is `false`, the waiting panel shows that line under the hint, once it is waiting (opened, resumed, or after Open sign-in). When the flag is `true` it doesn't show.
   - Tests: in the e2e desktop app suite, the "links when done" test asserts the panel contains the line. A new case with `sw_closes_browser=1` asserts the line is absent. In the iPad, phone and short phone panel-fit test, the line is on screen (add `.lr-sw-wait-close` or whatever class it gets to the selector). `real.test.ts` checks the flag passes through from the package.
4. Run the gates:
   - `pnpm check`
   - `env -u NODE_ENV pnpm build`
   - `env -u NODE_ENV pnpm exec playwright test tests/e2e/stormwatch.spec.ts tests/e2e/link-copy.spec.ts tests/e2e/layout-fit.spec.ts tests/e2e/title.spec.ts`
   - Optionally `pnpm test:e2e:desktop`.
5. Commit step 3's code. Then run `git add pnpm-lock.yaml && git commit -m "deps: lockfile for engine 2.1.0, host-electron 0.4.0, stormwatch 0.1.0"`, then merge.
6. Turning the hub on is a separate step and needs a PM decision. Set `STORMWATCH_HUB_URL` in `config.ts`, then run `node scripts/desktop/connect.mjs` and commit the `package.json` change. The hub's manifest must list the web origin(s) as `return_to` and allow CORS from them.

### Finished and merged (2026-12-03, integrator)

- Engine 2.2.0 replaced the plan above: `@thunderclap-engine/stormwatch` never reached npm, and the client is the engine entry `@thunderclap-engine/engine/stormwatch` (E-046). The branch moved to engine `^2.2.0` and host-electron `^0.4.0`, dropped the stormwatch dependency, and the boundary check lost its package line (it reads entry points from the engine's exports map). The lockfile names registry tarballs only.
- `real.test.ts`: engine 2.2's sign-in is a form POST, so the fake page has a document and the test checks the submitted form. `stormwatch.spec.ts`: the iOS-app case checks `innerText`, because the hidden close line is still in `textContent`.
- Merged to `main` (4b5d681). Step 16 (59e6419): the hub URL is set, and `tests/e2e/fixtures.ts` stubs the hub origin for every test.

### Crash card on every load, iPad Brave (2026-12-03, fix/load-error-overlay)

**Report:** on iPad in Brave, every load of the live game showed "Something went wrong" with Reload and Keep playing. Reload brought it back; Keep playing played on normally. It began when the hub was switched on (59e6419). Linking Discord worked.

**Root cause (the crash filter, not a broken game):** the engine's `installCrashScreen` (`core/crash.js`, engine 2.2.0) counts a rejection as the game's own unless its stack starts with an extension or another http origin. So a reason with no stack, or with a non-http frame, shows the card. WebKit produces exactly those for background noise:
- A failed `fetch` rejects with `TypeError: Load failed` and `stack` undefined. Probe on the live site in Playwright WebKit (iPad Pro 11): one unhandled `fetch` to the hub that fails, and the card shows.
- Scripts an iOS browser injects into the page world report frames such as `user-script:` or `web-inspector://bootstrap.js` (seen in the probe). The engine counts those as the game's own too. Brave on iOS injects page-world scripts that wrap `window.fetch` and XHR (brave-core `ios/browser/brave_shields/request_blocking/resources/request_blocking.ts` and `protection_stats.ts`). `protection_stats` only does work for cross-origin requests, so nothing ran until the game began calling the hub.
- Refuted: none of the game's own hub calls leaks a rejection. With the hub refused, failing CORS, answering 500 or 401, for a guest and for a stored linked session, WebKit and the live build show no card. The game's `pending()`, `me()`, the outbox and sign-in all catch. So the card on the device came from a rejection or throw we can't see without device logs. Most likely Brave's injected fetch wrapper, which runs only since the hub calls began, and which the engine's filter took for the game's.

**Fix (game side, no engine patch):**
- `games/last-rune/crash-guard.ts` decides what reaches the card. Only an error whose stack (or, for an `error` event, whose file) runs through the game's own scripts (`new URL('./', location.href)`) counts. Network failures, aborts, `StormwatchError`, `EventsTransportError` and `stormwatch:` / `events:` messages never count. Ignored errors are logged with `console.warn('[crash] ignored …')`, so a device report can be diagnosed. `main.ts` installs the engine card with a window stub that never fires, and feeds it from the guard. A boot throw is still reported directly (Reload only).
- Stormwatch can't reach the card any more: `createStormwatchClient` falls back to the no-op client if the real one can't be built, `ctx.stormwatch.boot()` has a `.catch` that logs, and `emit` is wrapped.
- Tests: `crash-guard.test.ts` (unit); `tests/e2e/load-errors.spec.ts` (WebKit, iPad viewport, preview build: hub abort/CORS/500 × guest/linked, and injected content-script noise, each across a reload). The noise case fails without the guard. `hardening.spec.ts`'s uncaught-error test now throws inside the game's own frame (the loop's clock), because a throw from a test's own timer is no longer the game's.

**Upstream issue (thunderclap-engine, crash screen):** `isOwnRejection` / `isOwnError` should be an allowlist, not a blocklist. Count an error only when its stack or file runs through the page's own script URLs. Never count a reason with no stack, a non-object reason, or frames like `user-script:`, `web-inspector://` or `safari-web-extension://`. Treat network `TypeError`s (`Load failed`, `Failed to fetch`) as benign, like `AbortError`. Repro: in WebKit, `Promise.reject(new TypeError('Load failed'))` from an init script, or an unhandled failing `fetch`, shows "Something went wrong". Also log what it caught: the card shows no detail and logs nothing, so a device report can't be diagnosed. Once that ships, `crash-guard.ts` can go and `main.ts` can return to `installCrashScreen({ root, title, flush })`.

**Upstream shipped (engine 2.2.1, ws/engine-2-2-1b, 2026-12-04):** the engine filter is now an allowlist: an error counts only when its `error` event file, or the top frame of its stack, is one of the page's own script URLs. WebKit's stackless network rejections and injected scripts never count. `CrashScreenOptions.isFatal(reason, { kind, byDefault })` lets the game decide, and `createGame({ crash: { isFatal } })` passes it through with the game's save as flush. So `crash-guard.ts` and its test are gone, and `main.ts` uses `createGame({ crash: { isFatal } })`. A throw before or right after `createGame` still gets the Reload card from `main.ts`. `stormwatch/fatal.ts` adds the game's rules on top: `StormwatchError`, `EventsTransportError` and `stormwatch:` / `events:` messages are never fatal. For anything else it follows `info.byDefault`, through `error-gate.ts`: each of the game's own errors is logged (`[crash] game error (1/3, playing on)`), and the card shows only on the third within 10 s. The engine logs every error it ignores. One difference from the old guard: an error whose top frame is not the game's (an injected script that calls into the game) no longer counts, even if game frames sit below it. Test changes: `load-errors.spec.ts`'s one-error case throws from the test's injected clock, which WebKit files as `"undefined"`, so it now waits for any `[crash]` line naming the fault, then checks for no card as before. In `hardening.spec.ts`'s uncaught-error test, only the game's own calls to the clock throw, because Playwright's trace snapshots read it too and used up the three faults (that test also failed locally on `main` for this reason).

### Link Discord on the title (feat/discord-top-level, 2026-12-03)

The user asked for Link Discord to be a top-level, prominent feature. Settings → Discord stays as it was.

- **Title entry** (`StormwatchUi.titleEntry`, only when `client.enabled`):
  - Signed out: a blue Link Discord button with one line on what linking gives ("Run cards and a cloak in Discord", `SW_COPY.titleWhy`). It runs the existing link flow.
  - Linked: a compact "✓ Linked as X" (`SW_COPY.titleLinked`). It opens Settings on the Discord section, where Unlink lives. The session has no avatar, so none is shown.
- **Where it sits:**
  - Desktop and tablets: under the menu.
  - Phones in landscape: the right end of the top row.
  - Phones upright: in the menu's lane, two to a row (Continue beside it, New game and Settings below). The top row is too narrow beside Full screen.
- **Settings:** `openSettings('discord')` scrolls desktop Settings to the section, and opens phones on its last page.
- **Fixed on the way:**
  - Upright phones cut off a returning player's Continue: the three stacked buttons (152 px) didn't fit the lane (122 to 135 px).
  - At 150% text, the Ko-fi links ran 15 px past a 390 px-wide phone.
- **End card at 844×390 (PM extra scope):** b177b96 widened the end card's inline Link Discord, which has no button frame, from `max-height: 300px` to `400px` to fix landscape phones 320–360 px tall. That also caught the 390 px-tall iPhone, which has room for the full row, so its Link Discord drew under the 40 px touch target and `stormwatch.spec.ts › phone › the end card line… (844×390)` failed. The breakpoint is now `max-height: 374px`.
- **e2e:** a new title matrix in `stormwatch.spec.ts` for a returning player, covering desktop 720p at 100% and 150%, iPad landscape and portrait, phone landscape at 360 and 320 px tall, the short phone, and phone portrait at 390×844 (150%) and 360×640. Each case checks that every control is on screen with no overlaps, 44 px touch targets and no clipped lines, then links and opens Settings → Discord. Screenshots: `docs/design/screens/local/sw-title-*.png`.
