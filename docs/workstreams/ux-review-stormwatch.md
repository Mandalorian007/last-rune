# UX review: Stormwatch "Link Discord" (D-055), fresh eyes

Reviewer: fresh-eyes UX agent, 2026-12-02. Branch `review/stormwatch-ux`.

Played on the dev build with the fake hub (`?sw=fake`) at desktop 1280×800, iPad 1180×820,
phone 844×390 and short phone 852×270, in three states: unlinked with a reward waiting
(`sw_pending=1`, and a fresh first finish), linked (`sw_linked=1`, and the round trip from the
end card), and sign-in error (`sw_fail=access_denied`). Reached the ending with the same dev
seam the e2e tests use (`flow.completePuzzle('the-last-rune')`), and let the ending run instead
of skipping it. Screenshots are in `docs/design/screens/local/` (git-ignored):
`ux-review-<viewport>-<state>.png` are before the fixes, `ux-review-after-*` and
`ux-review-after2-*` are after.

## What already works

- No toast ever covers the ending. The reward shows up as one quiet line on the end card.
- No Discord in the story: FUSE's lines and the ending text never say "Discord". Only UI copy
  does, which D-055 allows.
- The confirm before leaving the page ("come straight back here, your progress is saved")
  answers the first worry about leaving.
- Settings shows the linked state clearly ("Linked as Tinker." next to an Unlink button), and on
  phones Discord gets its own tab.
- Toasts time out at about 6 to 8 s and can be dismissed by clicking.
- The end card line fits on all four viewports, including the short phone.

## Findings (ranked)

| # | Sev | Screen | Screenshot | What confused me | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | Title, all viewports | `ux-review-short-pending-title.png`, `ux-review-desktop-linked-toasts.png`, `ux-review-ipad-signin-error.png` | Toasts on the title sit on top of the game's name. On the short phone the "reward waiting" toast hides "The Last Rune" completely for about 8 s on every load. On desktop and iPad a second toast covers the top half of the wordmark. A first-time player's first look at the game is a Discord prompt in place of its name. | On the title, with no dialog open, move the toast stack into the empty band under the subtitle (styles.ts for design units; chrome-styles.ts for landscape phones). With a dialog open, toasts stay at the top so they don't land on the dialog. | **Fixed** (`ux-review-after-desktop-signin-error.png`, `ux-review-after2-short-pending-title.png`, `ux-review-after-phone-linked-toasts.png`) |
| 2 | High | Link Discord confirm, phones | `ux-review-phone-confirm.png`, `ux-review-short-confirm.png` | On phones the confirm body is about 26 CSS px, roughly twice the size of everything else, and only half the panel's width is used. The desktop `.lr-confirm { font-size: 28px }` (design px) leaks into the CSS-px panel layer. With any longer copy, the buttons drop off the bottom of the short phone. The "Start a new game?" confirm shares the class. | Phone rule: `.lr-confirm` at 15 px, up to 560 px wide, tighter row margin. | **Fixed** (`ux-review-after2-short-confirm.png`, `ux-review-after2-short-newgame-confirm.png`) |
| 3 | High | End card, confirm, Settings | `ux-review-desktop-unlinked-endcard.png`, `ux-review-desktop-confirm.png`, `ux-review-desktop-pending-settings.png` | Nothing says what Stormwatch is or why linking Discord is worth it. The end card said "Cloak of the Last Rune is waiting for you." Waiting where? The word "wardrobe" makes no sense without context, and nothing tied the reward to Discord except the button. | Copy (content/stormwatch.ts, line edits only). End card and Settings: "Cloak of the Last Rune is waiting in Stormwatch." Settings pitch: "Link Discord to collect rewards in your Stormwatch wardrobe: outfits for your profile in the ThunderClap Discord." Confirm body starts with "Rewards go to your Stormwatch wardrobe: outfits for your profile in the ThunderClap Discord." | **Fixed** (copy). The pitch is still a guess at the best one-line description of Stormwatch; the PM or the Stormwatch owner should confirm "outfits for your profile". |
| 4 | Med | Title toast | `ux-review-desktop-pending-title.png` | "You have a reward waiting. Link Discord to claim it. [Link Discord]" says "Link Discord" twice in one small toast, and "a reward" for what? | Shortened to "You have a Stormwatch reward waiting. [Link Discord]". | **Fixed** |
| 5 | Med | Title after a cancelled sign-in | `ux-review-desktop-signin-error.png` | Right after I cancel the Discord sign-in, the game shows "sign-in was cancelled" and, directly under it, "You have a reward waiting. Link Discord". I just said no, and it asks again in the same breath. | Skip the waiting note on a boot that handled `#sw_error` (stormwatch-ui.ts `boot()`: don't call `note()` when `r.status === 'error'`). | **Fixed** (`ws/stormwatch-ux2`) |
| 6 | Med | Title, every visit | (console: note shows again after reload) | The "reward waiting" note is "once a session", and a session is one page load, so an unlinked player with a reward sees it on every visit, indefinitely. It is calm, but it repeats forever. | Persist a "noted" flag (for example, show it on at most 2 or 3 visits, or once per new grant id) in localStorage. | **Fixed** (`ws/stormwatch-ux2`: once per new grant set, else every 3 days) |
| 7 | Low | Settings, linked | `ux-review-desktop-linked-settings.png` | "Linked as Tinker. [Unlink]" is clear, but nothing says what Unlink does until after you press it (the toast then says rewards stay). | Add a small note under it: "Unlinking keeps the rewards you have." | **Fixed** (`ws/stormwatch-ux2`) |
| 8 | Low | Linked toasts | `ux-review-desktop-linked-toasts.png` | Two toasts arrive at once ("Discord linked as Tinker." and "Cloak … added to your Stormwatch wardrobe."). Fine, but they could be one. | Merge them when a claim follows the link. | **Fixed** (`ws/stormwatch-ux2`) |
| 9 | Low | End card, phones | `ux-review-short-unlinked-endcard.png` | On phones "Link Discord" is an underlined text link, while on desktop it is a pill button. Both read fine, so this is cosmetic. | None needed. | Noted |

## Fixed in this branch

- `games/last-rune/content/stormwatch.ts`: line edits to `pitch`, `waiting`, `waitingNote` and
  `confirmBody`.
- `games/last-rune/ui/styles.ts`: title toast stack placed under the subtitle when no panel is
  open.
- `games/last-rune/ui/chrome-styles.ts`: the same for landscape phones; `.lr-confirm` sized for
  phones.
- `tests/e2e/stormwatch.spec.ts`: copy assertions follow the new strings.

Checks: `pnpm check` and `env -u NODE_ENV pnpm build` pass; with `E2E_PORT_OFFSET=850`,
stormwatch.spec, layout-fit, title, menu-flow and mobile-chrome pass.
