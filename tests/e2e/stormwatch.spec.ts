import { MACHINE_IDS } from '../../games/last-rune/rules/types';
import { STORMWATCH_HUB_URL } from '../../games/last-rune/stormwatch/config';
import { expect, type Page, test } from './fixtures';
import { DEV_URL, PREVIEW_URL, trackProblems, waitFrames } from './helpers';
import { SHORT_PHONE } from './phones';

// D-055: Stormwatch linking, on the dev build's local fake hub (`?sw=fake`, stormwatch/fake.ts;
// a production build never contains it). The shipped default (no hub URL) is checked last on
// the preview build: no Stormwatch controls at all, and no request off the origin.
//
//  - The end card's quiet line: Link Discord beside the links, the reward shown there (never a
//    toast over the ending), and the round trip: confirm → sign in → back with a success toast
//    and the reward toast.
//  - A reward waiting for an unlinked player: a calm note on the title (once), and in Settings;
//    hidden once linked. Linked: Settings shows the name and Unlink.
//  - A sign-in that comes back with `#sw_error` says so plainly.
//  - The end card line and Settings' Discord tab fit the phones (including the short one).
//  - The desktop app's browser sign-in (`sw_method=browser`, as the Electron shell answers
//    `signInMethod()`): Discord opens in the system browser and the game shows "Finish signing
//    in in your browser…" with Cancel until the hub says it is done; blocked opens, a hub that
//    can't begin, a sign-in resumed after a restart, and a link that ended elsewhere.

// biome-ignore lint/suspicious/noExplicitAny: dev handle
type G = any;

test.setTimeout(240_000);

const FAKE_KEY = 'thunderclap:last-rune:sw-fake';
/** ui/stormwatch-ui.ts NOTE_KEY: when the "reward waiting" note last showed, for what. */
const NOTE_KEY = 'thunderclap:last-rune:sw-noted';
/** stormwatch/fake.ts FAKE_BROWSER_KEY: the fake browser sign-in; the test finishes it here. */
const BROWSER_KEY = 'thunderclap:last-rune:sw-fake-browser';

/** The fake browser sign-in's state, as the game's poll sees it. */
const browserState = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), BROWSER_KEY);
/** What the player does in the browser, as the hub would report it (once the sign-in began). */
async function finishInBrowser(
  page: Page,
  outcome: { status: 'linked' } | { status: 'error'; code: string },
) {
  await expect.poll(async () => (await browserState(page))?.status).toBe('waiting');
  await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [
    BROWSER_KEY,
    outcome,
  ] as const);
}

async function boot(page: Page, query: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${DEV_URL}?sw=fake${query}`);
  await page.waitForFunction(() => (window as G).__game?.flow.state === 'title', null, {
    timeout: 30_000,
  });
}

/**
 * A replay (all solved, so Skip is offered) of the finish, skipped to the end card. `perfect`
 * seeds the stats of a clean, quick run that read every page, so the hub's achievements come
 * back too (one strike per machine, no breaker, 20 minutes; the fake mirrors the hub's rules).
 */
async function toEndCard(page: Page, perfect = false) {
  await page.evaluate(
    ({ all, perfect }) => {
      const g = (window as G).__game;
      g.save.update((d: G) => {
        d.flags.hallIntro = true;
        d.settings.captionSpeed = 'instant';
        d.progress.solved = all.filter((id: string) => id !== 'the-last-rune');
        d.stats.completedAt = 0;
        if (perfect) {
          const pages = Array.from({ length: 16 }, (_, i) => i + 1);
          d.journal.found = pages;
          d.journal.read = pages;
          d.stats.attempts = 16;
          d.stats.breakersTripped = 0;
          d.stats.playSeconds = 19 * 60;
          d.stats.startedAt = Date.now() - 20 * 60_000;
        }
      });
      g.flow.continueGame();
      g.flow.openPuzzle('the-last-rune');
      g.flow.completePuzzle('the-last-rune');
      g.flow.finishSolve();
    },
    { all: MACHINE_IDS as unknown as string[], perfect },
  );
  expect(await page.evaluate(() => (window as G).__game.flow.state)).toBe('ending');
}

async function skipToCard(page: Page) {
  const skip = page.locator('.lr-end-skip');
  if (await skip.isVisible()) await skip.click();
  await expect(page.locator('.lr-end-back')).toBeVisible({ timeout: 180_000 });
  await waitFrames(page, 6);
}

const fakeState = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), FAKE_KEY);

/** Opens Settings and (on a phone) its Discord tab. */
async function openDiscordSettings(page: Page) {
  await page.evaluate(() => (window as G).__game.openSettings());
  const tab = page.locator('.lr-settings-tab', { hasText: 'Discord' });
  if (await tab.count()) await tab.click();
  await expect(page.locator('.lr-sw-settings')).toBeVisible();
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('end card: Link Discord, the reward on the card, then sign in and back', async ({
    page,
  }) => {
    const problems = trackProblems(page);
    await boot(page, '');
    // Nothing waiting, not linked: the title stays quiet.
    await waitFrames(page, 20);
    await expect(page.locator('.tc-toast')).toHaveCount(0);

    // Seen through the first viewing (the run_completed event fires once, on the first finish).
    await page.evaluate(
      (all) => {
        const g = (window as G).__game;
        g.save.update((d: G) => {
          d.flags.hallIntro = true;
          d.settings.captionSpeed = 'instant';
          d.progress.solved = all.filter((id: string) => id !== 'the-last-rune');
        });
        g.flow.continueGame();
        g.flow.openPuzzle('the-last-rune');
        g.flow.completePuzzle('the-last-rune');
        g.flow.finishSolve();
      },
      MACHINE_IDS as unknown as string[],
    );
    // The event went through the seam with its facts.
    const st = await fakeState(page);
    const done = st.events.filter((e: G) => e.type === 'lastrune.run_completed');
    expect(done).toHaveLength(1);
    expect(done[0].payload).toMatchObject({ won: true, machines_solved: 16, machines: 16 });
    expect(JSON.stringify(done[0].payload).length).toBeLessThan(4096);
    // The reward comes back during the ending: no toast covers the scene.
    await expect.poll(async () => (await fakeState(page)).pending.length).toBe(1);
    await waitFrames(page, 30);
    await expect(page.locator('.tc-toast')).toHaveCount(0);

    await skipToCard(page);
    const line = page.locator('.lr-end-card .lr-end-sw');
    await expect(line).toBeVisible();
    await expect(line).toContainText('Cloak of the Last Rune is waiting in Stormwatch.');
    // The line sits under the links and above the footer, clear of both.
    const boxes = await page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { join: r('.lr-end-join'), sw: r('.lr-end-sw'), foot: r('.lr-end-footer') };
    });
    expect(boxes.sw.top).toBeGreaterThanOrEqual(boxes.join.bottom);
    expect(boxes.sw.bottom).toBeLessThanOrEqual(boxes.foot.top);
    expect(boxes.sw.bottom).toBeLessThanOrEqual(720);
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-endcard-waiting.png' });

    // Link Discord: a short confirm says where you go and that you come back.
    await line.getByRole('button', { name: 'Link Discord' }).click();
    const dlg = page.getByRole('dialog', { name: 'Link Discord' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('come straight back');
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-confirm.png' });
    // Cancel changes nothing.
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg).toBeHidden();
    await line.getByRole('button', { name: 'Link Discord' }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Go to Discord' }).click(),
    ]);
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title', null, {
      timeout: 30_000,
    });
    // Back: linked, and the reward that was waiting is claimed, said in one toast, not two.
    await expect(page.locator('.tc-toast')).toHaveText(
      'Discord linked as Tinker. Cloak of the Last Rune added to your Stormwatch wardrobe.',
    );
    await waitFrames(page, 30);
    await expect(page.locator('.tc-toast')).toHaveCount(1);
    expect(page.url()).not.toContain('sw_session');
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-linked-toasts.png' });
    expect((await fakeState(page)).owned).toHaveLength(1);
    // The save (the finish) survived the round trip.
    const completed = await page.evaluate(() => (window as G).__game.save.get().stats.completedAt);
    expect(completed).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  test('a reward waiting: a calm note on the title once, and in Settings; gone once linked', async ({
    page,
  }) => {
    await boot(page, '&sw_pending=1');
    const note = page.locator('.tc-toast', { hasText: 'You have a Stormwatch reward waiting.' });
    await expect(note).toBeVisible();
    await expect(note.getByRole('button', { name: 'Link Discord' })).toBeVisible();
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-pending-note.png' });
    await openDiscordSettings(page);
    const sec = page.locator('.lr-sw-settings');
    await expect(sec).toContainText('Cloak of the Last Rune is waiting in Stormwatch.');
    await expect(sec.getByRole('button', { name: 'Link Discord' })).toBeVisible();
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-settings-pending.png' });
    // Link from Settings; back on the title, linked: no note, Settings shows the name.
    await sec.getByRole('button', { name: 'Link Discord' }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Go to Discord' }).click(),
    ]);
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(page.locator('.tc-toast', { hasText: 'Discord linked' })).toBeVisible();
    await waitFrames(page, 20);
    await expect(note).toHaveCount(0);
    await page.evaluate(() => (window as G).__game.ui.toasts.clear());
    await openDiscordSettings(page);
    await expect(sec).toContainText('Linked as Tinker.');
    await expect(sec).not.toContainText('waiting');
    // What Unlink does is said before it is pressed.
    await expect(sec.locator('.lr-sw-unlink-note')).toHaveText(
      'Unlink stops new rewards going to this Discord account. Rewards you have stay.',
    );
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-settings-linked.png' });
    // Unlink: back to the Link button, with a plain toast.
    await sec.getByRole('button', { name: 'Unlink' }).click();
    await expect(page.locator('.tc-toast', { hasText: 'Discord unlinked.' })).toBeVisible();
    await expect(sec.getByRole('button', { name: 'Link Discord' })).toBeVisible();
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-settings-unlinked.png' });
  });

  test('the reward note: not on every visit; again for something new, or after 3 days', async ({
    page,
  }) => {
    const note = page.locator('.tc-toast', { hasText: 'You have a Stormwatch reward waiting.' });
    await boot(page, '&sw_pending=1');
    await expect(note).toBeVisible();
    const seen = await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k) ?? 'null'),
      NOTE_KEY,
    );
    expect(seen.ids).toHaveLength(1);
    // The next visit, same reward: quiet.
    await page.reload();
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await waitFrames(page, 40);
    await expect(note).toHaveCount(0);
    // Three days on: said once more.
    await page.evaluate((k) => {
      const v = JSON.parse(localStorage.getItem(k)!);
      localStorage.setItem(k, JSON.stringify({ ...v, at: v.at - 3 * 24 * 3600_000 }));
    }, NOTE_KEY);
    await page.reload();
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(note).toBeVisible();
    await page.reload();
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await waitFrames(page, 40);
    await expect(note).toHaveCount(0);
    // Something new waiting: said at once.
    await page.evaluate((k) => {
      const st = JSON.parse(localStorage.getItem(k)!);
      st.pending.push({ ...st.pending[0], grant_id: 'new-one', title: 'Steady Hands' });
      localStorage.setItem(k, JSON.stringify(st));
    }, FAKE_KEY);
    await page.reload();
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(note).toBeVisible();
  });

  test('linked at the finish: the card names the reward; no note ever shows', async ({ page }) => {
    await boot(page, '&sw_linked=1&sw_name=Rook');
    await waitFrames(page, 20);
    await expect(page.locator('.tc-toast')).toHaveCount(0);
    await toEndCard(page);
    await skipToCard(page);
    const line = page.locator('.lr-end-card .lr-end-sw');
    await expect(line).toContainText('Cloak of the Last Rune added to your Stormwatch wardrobe.');
    await expect(line.getByRole('button')).toHaveCount(0);
    await expect(page.locator('.tc-toast')).toHaveCount(0);
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-endcard-linked.png' });
  });

  test('a perfect run: the cloak, the journal and four achievements read as one line', async ({
    page,
  }) => {
    await boot(page, '');
    await toEndCard(page, true);
    const st = await fakeState(page);
    expect(st.events.at(-1).payload).toMatchObject({ journal_pages: 16, journal_read: 16 });
    await expect.poll(async () => (await fakeState(page)).pending.length).toBe(6);
    await skipToCard(page);
    const line = page.locator('.lr-end-card .lr-end-sw-text');
    await expect(line).toHaveText(
      '2 wardrobe pieces and 4 achievements are waiting in Stormwatch.',
    );
    await page.screenshot({
      path: 'docs/design/screens/local/sw-desktop-endcard-many-waiting.png',
    });
    // Settings says the same, once.
    await page.evaluate(() => (window as G).__game.flow.finishEnding());
    await page.waitForFunction(() => (window as G).__game.flow.state === 'hall');
    await openDiscordSettings(page);
    await expect(page.locator('.lr-sw-waiting')).toHaveText(
      '2 wardrobe pieces and 4 achievements are waiting in Stormwatch.',
    );
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-settings-many.png' });
  });

  test('linked, a perfect run: the card sums the rewards, no toast over the ending', async ({
    page,
  }) => {
    await boot(page, '&sw_linked=1&sw_name=Rook');
    await toEndCard(page, true);
    await skipToCard(page);
    await expect(page.locator('.lr-end-card .lr-end-sw-text')).toHaveText(
      '2 wardrobe pieces and 4 achievements added to Stormwatch.',
    );
    await expect(page.locator('.tc-toast')).toHaveCount(0);
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-endcard-many-linked.png' });
  });

  test('a sign-in that comes back with an error says so plainly', async ({ page }) => {
    await boot(page, '&sw_pending=1&sw_fail=access_denied');
    // Forget that the note was shown, so only the error decides whether it shows on return.
    await page.evaluate((k) => localStorage.removeItem(k), NOTE_KEY);
    await openDiscordSettings(page);
    await page.locator('.lr-sw-settings').getByRole('button', { name: 'Link Discord' }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Go to Discord' }).click(),
    ]);
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(
      page.locator('.tc-toast', { hasText: 'Discord sign-in was cancelled. Nothing changed.' }),
    ).toBeVisible();
    // The player just said no: the "reward waiting" note doesn't ask again right under it.
    await waitFrames(page, 40);
    await expect(page.locator('.tc-toast', { hasText: 'reward waiting' })).toHaveCount(0);
    await expect(page.locator('.tc-toast')).toHaveCount(1);
    expect(page.url()).not.toContain('sw_error');
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-error.png' });
    // Other codes read as a temporary failure.
    await page.goto(`${DEV_URL}?sw=fake#sw_error=server_error`);
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(
      page.locator('.tc-toast', { hasText: 'Couldn’t link Discord just now.' }),
    ).toBeVisible();
    // A crafted link carrying someone else's session is refused, without jargon.
    await page.goto(`${DEV_URL}?sw=fake&again=1#sw_error=wrong_player`);
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(
      page.locator('.tc-toast', { hasText: 'wasn’t started on this device' }),
    ).toBeVisible();
  });
});

test.describe('desktop app: sign-in in the system browser', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  /** From Settings: Link Discord, then the confirm's "Open my browser". */
  async function startLink(page: Page, shot?: string) {
    await page.evaluate(() => (window as G).__game.ui.toasts.clear());
    await openDiscordSettings(page);
    await page.locator('.lr-sw-settings').getByRole('button', { name: 'Link Discord' }).click();
    const confirm = page.getByRole('dialog', { name: 'Link Discord' });
    await expect(confirm).toContainText('Discord sign-in opens in your web browser.');
    await expect(confirm).not.toContainText('come straight back');
    if (shot) await page.screenshot({ path: `docs/design/screens/local/${shot}` });
    await confirm.getByRole('button', { name: 'Open my browser' }).click();
  }

  const panel = (page: Page) => page.locator('.lr-sw-wait');

  test('Link Discord opens the browser, says to finish there, and links when done', async ({
    page,
  }) => {
    const problems = trackProblems(page);
    await boot(page, '&sw_method=browser&sw_pending=1');
    const url = page.url();
    await startLink(page, 'sw-desktop-browser-confirm.png');
    // Plain about what is happening and what to do; Cancel is right there.
    await expect(panel(page).locator('.lr-sw-wait-title')).toHaveText(
      'Finish signing in in your browser…',
    );
    await expect(panel(page)).toContainText('This links by itself once you’re done.');
    // The desktop browser doesn't close by itself: say how to come back.
    await expect(panel(page).locator('.lr-sw-wait-close')).toBeVisible();
    await expect(panel(page).locator('.lr-sw-wait-close')).toHaveText(
      'When Discord says you’re signed in, close the browser to come back.',
    );
    await expect(panel(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Link Discord' })).toHaveCount(1);
    expect(await browserState(page)).toEqual({ status: 'waiting', opened: 1 });
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-browser-waiting.png' });
    // Waiting doesn't time out on its own in a few seconds, and the page never leaves.
    await waitFrames(page, 60);
    await expect(panel(page)).toBeVisible();

    await finishInBrowser(page, { status: 'linked' });
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator('.tc-toast')).toHaveText(
      'Discord linked as Tinker. Cloak of the Last Rune added to your Stormwatch wardrobe.',
    );
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-browser-linked.png' });
    expect(page.url()).toBe(url);
    await expect(page.locator('.lr-sw-settings')).toContainText('Linked as Tinker.');
    expect(await browserState(page)).toBeNull();
    expect(problems).toEqual([]);
  });

  test('a browser that closes by itself (the iOS app): no "close the browser" line', async ({
    page,
  }) => {
    const problems = trackProblems(page);
    await boot(page, '&sw_method=browser&sw_closes_browser=1');
    await startLink(page);
    await expect(panel(page)).toHaveAttribute('data-state', 'waiting');
    await expect(panel(page)).toContainText('This links by itself once you’re done.');
    // innerText: the line is in the DOM but `hidden`, and textContent would still read it.
    await expect(panel(page)).not.toContainText('close the browser', { useInnerText: true });
    await expect(panel(page).locator('.lr-sw-wait-close')).toBeHidden();
    await finishInBrowser(page, { status: 'linked' });
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator('.lr-sw-settings')).toContainText('Linked as Tinker.');
    expect(problems).toEqual([]);
  });

  test('Cancel (or Escape) stops waiting and changes nothing', async ({ page }) => {
    await boot(page, '&sw_method=browser&sw_pending=1');
    await startLink(page);
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(panel(page)).toHaveCount(0);
    expect(await browserState(page)).toBeNull();
    // Their own Cancel: no toast to tell them what they just did.
    await waitFrames(page, 20);
    await expect(page.locator('.tc-toast')).toHaveCount(0);
    await expect(
      page.locator('.lr-sw-settings').getByRole('button', { name: 'Link Discord' }),
    ).toBeVisible();

    await page.locator('.lr-sw-settings').getByRole('button', { name: 'Link Discord' }).click();
    await page.getByRole('button', { name: 'Open my browser' }).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    expect(await browserState(page)).toBeNull();
    expect((await fakeState(page)).session).toBeNull();
  });

  test('a sign-in that fails in the browser says why, plainly', async ({ page }) => {
    await boot(page, '&sw_method=browser');
    await startLink(page);
    await finishInBrowser(page, { status: 'error', code: 'access_denied' });
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator('.tc-toast')).toHaveText(
      'Discord sign-in was cancelled. Nothing changed.',
    );
    await startLink(page);
    await finishInBrowser(page, { status: 'error', code: 'wrong_player' });
    await expect(page.locator('.tc-toast')).toHaveText(
      'That sign-in wasn’t started on this device, so it wasn’t used. Nothing changed.',
    );
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-browser-error.png' });
    await startLink(page);
    await finishInBrowser(page, { status: 'error', code: 'expired' });
    await expect(page.locator('.tc-toast')).toContainText('took too long');
  });

  test('the browser did not open: a button opens it from the panel', async ({ page }) => {
    await boot(page, '&sw_method=browser&sw_blocked=1');
    await startLink(page);
    await expect(panel(page)).toContainText('Your browser didn’t open.');
    const open = panel(page).getByRole('button', { name: 'Open sign-in' });
    await expect(open).toBeFocused();
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-browser-blocked.png' });
    await open.click();
    await expect(open).toHaveCount(0);
    await expect(panel(page)).toContainText('This links by itself once you’re done.');
    expect(await browserState(page)).toEqual({ status: 'waiting', opened: 1 });
  });

  test('the hub cannot start a sign-in: the panel goes, a plain toast says so', async ({
    page,
  }) => {
    await boot(page, '&sw_method=browser&sw_begin_fail=1');
    await startLink(page);
    await expect(page.locator('.tc-toast')).toHaveText(
      'Couldn’t link Discord just now. You can try again from Settings.',
    );
    await expect(panel(page)).toHaveCount(0);
  });

  test('closed mid sign-in: the next start keeps waiting for it', async ({ page }) => {
    await boot(page, '&sw_method=browser&sw_pending=1');
    await startLink(page);
    await expect(panel(page).locator('.lr-sw-wait-title')).toHaveText(
      'Finish signing in in your browser…',
    );
    await page.reload();
    await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
    await expect(panel(page).locator('.lr-sw-wait-title')).toHaveText(
      'Finish signing in in your browser…',
    );
    // No "reward waiting" note on top of it.
    await waitFrames(page, 30);
    await expect(page.locator('.tc-toast')).toHaveCount(0);
    await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-browser-resumed.png' });
    await finishInBrowser(page, { status: 'linked' });
    await expect(page.locator('.tc-toast')).toContainText('Discord linked as Tinker.');
  });
});

test('a link that ended on another device (stale session) is said once, then quiet', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await boot(page, '&sw_linked=1&sw_ended=1');
  await expect(page.locator('.tc-toast')).toHaveText(
    'Discord is no longer linked here. You can link it again from Settings.',
  );
  await page.screenshot({ path: 'docs/design/screens/local/sw-desktop-ended.png' });
  await openDiscordSettings(page);
  await expect(
    page.locator('.lr-sw-settings').getByRole('button', { name: 'Link Discord' }),
  ).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
  await waitFrames(page, 30);
  await expect(page.locator('.tc-toast')).toHaveCount(0);
});

const DEVICES = [
  {
    name: 'ipad',
    viewport: { width: 1180, height: 820 },
    touch: true,
    mobile: false,
    inset: 0,
    dpr: 2,
  },
  {
    name: 'phone',
    viewport: { width: 844, height: 390 },
    touch: true,
    mobile: true,
    inset: 47,
    dpr: 3,
  },
  {
    name: 'short',
    viewport: { width: SHORT_PHONE.width, height: SHORT_PHONE.height },
    touch: true,
    mobile: true,
    inset: SHORT_PHONE.inset,
    dpr: SHORT_PHONE.dpr,
  },
] as const;

for (const d of DEVICES) {
  test.describe(d.name, () => {
    test.use({
      viewport: d.viewport,
      hasTouch: d.touch,
      isMobile: d.mobile,
      deviceScaleFactor: d.dpr,
    });

    test(`the app's "finish in your browser" panel fits (${d.viewport.width}×${d.viewport.height})`, async ({
      page,
    }) => {
      // The phone app (Capacitor) signs in through the system browser too.
      await boot(page, '&sw_method=browser&sw_blocked=1');
      await openDiscordSettings(page);
      await page.locator('.lr-sw-settings').getByRole('button', { name: 'Link Discord' }).click();
      await page.getByRole('button', { name: 'Open my browser' }).click();
      const wait = page.locator('.lr-sw-wait');
      await expect(wait).toHaveAttribute('data-state', 'blocked');
      // Whole on screen, and its buttons (the same game buttons as every confirm's) drawn at
      // least the 44 px touch target (D-039; ui/chrome-styles.ts touch targets).
      const offScreen = () =>
        page.evaluate(() => {
          const vw = innerWidth;
          const vh = innerHeight;
          const bad: string[] = [];
          for (const e of document.querySelectorAll<HTMLElement>(
            '.lr-sw-wait button, .lr-sw-wait-title, .lr-sw-wait-hint, .lr-sw-wait-close:not([hidden])',
          )) {
            const r = e.getBoundingClientRect();
            if (r.left < -0.5 || r.right > vw + 0.5 || r.top < -0.5 || r.bottom > vh + 0.5)
              bad.push(`outside: ${e.className}`);
            if (e.tagName === 'BUTTON' && r.height < 43.5)
              bad.push(`small: ${e.className} ${r.height.toFixed(1)}`);
          }
          return bad;
        });
      expect(await offScreen()).toEqual([]);
      await page.screenshot({ path: `docs/design/screens/local/sw-${d.name}-browser-blocked.png` });
      // Opened from the panel: waiting, with the "close the browser" line on screen too.
      await wait.getByRole('button', { name: 'Open sign-in' }).click();
      await expect(wait).toHaveAttribute('data-state', 'waiting');
      await expect(wait.locator('.lr-sw-wait-close')).toBeVisible();
      expect(await offScreen()).toEqual([]);
      await page.screenshot({ path: `docs/design/screens/local/sw-${d.name}-browser-waiting.png` });
    });

    test(`the end card line and Settings' Discord section fit (${d.viewport.width}×${d.viewport.height})`, async ({
      page,
    }) => {
      if (d.inset) {
        await page.addInitScript((px) => {
          const s = document.createElement('style');
          s.textContent = `#app { left: ${px}px !important; right: ${px}px !important; }`;
          document.addEventListener('DOMContentLoaded', () => document.head.append(s));
        }, d.inset);
      }
      await boot(page, '&sw_pending=1');
      await page.evaluate(() =>
        document.dispatchEvent(
          new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }),
        ),
      );
      await expect(page.locator('.tc-toast', { hasText: 'reward waiting' })).toBeVisible();
      await page.screenshot({ path: `docs/design/screens/local/sw-${d.name}-pending-note.png` });
      await page.evaluate(() => (window as G).__game.ui.toasts.clear());

      // The longest line the card can carry: every reward of a perfect run, waiting.
      await toEndCard(page, true);
      await skipToCard(page);
      const line = page.locator('.lr-end-card .lr-end-sw');
      await expect(line).toContainText(
        '2 wardrobe pieces and 4 achievements are waiting in Stormwatch.',
      );
      // Every end-card control: on screen inside the safe area, ≥40 drawn, none overlapping.
      const phone = d.mobile;
      const short = d.viewport.height < 300;
      const out = await page.evaluate(
        ({ phone, short }) => {
          const app = document.querySelector('#app')!.getBoundingClientRect();
          const els = [
            ...document.querySelectorAll<HTMLElement>(
              '.lr-end-card a, .lr-end-card button, .lr-end-sw-text',
            ),
          ].filter((e) => e.getBoundingClientRect().width > 0);
          const boxes = els.map((e) => ({ name: e.className, r: e.getBoundingClientRect() }));
          const bad: string[] = [];
          for (const b of boxes) {
            if (
              b.r.left < app.left - 0.5 ||
              b.r.right > app.right + 0.5 ||
              b.r.top < app.top - 0.5 ||
              b.r.bottom > app.bottom + 0.5
            ) {
              bad.push(`outside: ${b.name}`);
            }
            // Phone CSS px; on the short phone it is an inline link (44 px finger target).
            if (phone && !short && b.name.includes('lr-end-sw-link') && b.r.height < 39.5)
              bad.push(`small: ${b.name}`);
          }
          for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i]!.r;
              const c = boxes[j]!.r;
              const inside = els[i]!.contains(els[j]!) || els[j]!.contains(els[i]!);
              if (
                !inside &&
                a.left < c.right - 0.5 &&
                c.left < a.right - 0.5 &&
                a.top < c.bottom - 0.5 &&
                c.top < a.bottom - 0.5
              )
                bad.push(`overlap: ${boxes[i]!.name} / ${boxes[j]!.name}`);
            }
          const text = document.querySelector<HTMLElement>('.lr-end-sw-text')!;
          if (text.scrollWidth > text.clientWidth + 1) bad.push('the line is cut off');
          return bad;
        },
        { phone, short },
      );
      expect(out).toEqual([]);
      await page.screenshot({ path: `docs/design/screens/local/sw-${d.name}-endcard-waiting.png` });

      // Back to the hall, Settings → Discord.
      await page.evaluate(() => (window as G).__game.flow.finishEnding());
      await page.waitForFunction(() => (window as G).__game.flow.state === 'hall');
      await openDiscordSettings(page);
      const sec = page.locator('.lr-sw-settings');
      await expect(sec.getByRole('button', { name: 'Link Discord' })).toBeInViewport();
      await expect(sec).toContainText('waiting in Stormwatch');
      await page.screenshot({ path: `docs/design/screens/local/sw-${d.name}-settings.png` });

      // Link from here: back on the title, one toast says both things.
      await sec.getByRole('button', { name: 'Link Discord' }).click();
      await Promise.all([
        page.waitForEvent('load'),
        page.getByRole('button', { name: 'Go to Discord' }).click(),
      ]);
      await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
      const linked = page.locator('.tc-toast', { hasText: 'Discord linked as Tinker.' });
      await expect(linked).toContainText(
        '2 wardrobe pieces and 4 achievements added to Stormwatch.',
      );
      await expect(page.locator('.tc-toast')).toHaveCount(1);
      await expect(linked).toBeInViewport({ ratio: 1 });
      // On phones the title toast wraps short of the menu, so Continue stays clear.
      if (d.mobile) {
        const clear = await page.evaluate(() => {
          const t = document.querySelector('.tc-toast')!.getBoundingClientRect();
          return [...document.querySelectorAll('.lr-title-menu button')].every((b) => {
            const r = b.getBoundingClientRect();
            return t.right <= r.left || t.left >= r.right || t.bottom <= r.top || t.top >= r.bottom;
          });
        });
        expect(clear).toBe(true);
      }
      await page.screenshot({ path: `docs/design/screens/local/sw-${d.name}-linked-toast.png` });
      await page.evaluate(() => (window as G).__game.ui.toasts.clear());
      // Linked Settings: the name, Unlink, and what Unlink does, all on screen.
      await openDiscordSettings(page);
      await expect(sec.getByRole('button', { name: 'Unlink' })).toBeInViewport({ ratio: 1 });
      await expect(sec.locator('.lr-sw-unlink-note')).toBeInViewport({ ratio: 1 });
      await page.screenshot({
        path: `docs/design/screens/local/sw-${d.name}-settings-linked.png`,
      });
    });
  });
}

// Link Discord, top level (feat/discord-top-level): the title's first screen offers it as a real
// button with one line on what it gives; linked, a compact "Linked as X" opens Settings → Discord.
// The worst case on every screen: a returning player (Continue, New game, Settings), at the
// largest text size where noted.
const TITLE_SCREENS = [
  { name: 'desktop', viewport: { width: 1280, height: 720 }, touch: false, scale: 100 },
  { name: 'desktop-150', viewport: { width: 1280, height: 720 }, touch: false, scale: 150 },
  { name: 'ipad-landscape', viewport: { width: 1180, height: 820 }, touch: true, scale: 100 },
  { name: 'ipad-portrait', viewport: { width: 820, height: 1180 }, touch: true, scale: 150 },
  { name: 'phone-landscape-360', viewport: { width: 780, height: 360 }, touch: true, scale: 150 },
  { name: 'phone-landscape-320', viewport: { width: 568, height: 320 }, touch: true, scale: 100 },
  {
    name: 'phone-short',
    viewport: { width: SHORT_PHONE.width, height: SHORT_PHONE.height },
    touch: true,
    scale: 100,
  },
  { name: 'phone-portrait', viewport: { width: 390, height: 844 }, touch: true, scale: 150 },
  { name: 'phone-portrait-small', viewport: { width: 360, height: 640 }, touch: true, scale: 100 },
] as const;

/** Every title control on screen, none overlapping another, buttons a 44 px touch target. */
const titleProblems = (page: Page, touch: boolean) =>
  page.evaluate((touch) => {
    const vw = innerWidth;
    const vh = innerHeight;
    const els = [
      ...document.querySelectorAll<HTMLElement>(
        '.lr-title-menu button, .lr-title-sw button, .lr-fullscreen, .lr-release, .lr-title-links a, .lr-title-links button',
      ),
    ].filter((e) => e.getBoundingClientRect().width > 0 && !e.hidden);
    const bad: string[] = [];
    const boxes = els.map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const { e, r } of boxes) {
      if (r.left < -0.5 || r.right > vw + 0.5 || r.top < -0.5 || r.bottom > vh + 0.5)
        bad.push(`outside: ${e.className}`);
      if (touch && e.closest('.lr-title-sw') && r.height < 43.5)
        bad.push(`small: ${e.className} ${r.height.toFixed(1)}`);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const c = boxes[j]!;
        if (a.e.contains(c.e) || c.e.contains(a.e)) continue;
        if (
          a.r.left < c.r.right - 0.5 &&
          c.r.left < a.r.right - 0.5 &&
          a.r.top < c.r.bottom - 0.5 &&
          c.r.top < a.r.bottom - 0.5
        )
          bad.push(`overlap: ${a.e.className} / ${c.e.className}`);
      }
    // Each line of the button whole: nothing cut off or squeezed out.
    for (const t of document.querySelectorAll<HTMLElement>('.lr-title-sw button > span')) {
      if (t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().height < 8)
        bad.push(`cut: ${t.className || t.textContent}`);
    }
    const b = document.querySelector<HTMLElement>('.lr-title-sw button');
    if (b && (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1))
      bad.push('the button is cut off');
    return bad;
  }, touch);

for (const d of TITLE_SCREENS) {
  test.describe(`title ${d.name}`, () => {
    test.use({
      viewport: d.viewport,
      hasTouch: d.touch,
      isMobile: d.name.startsWith('phone'),
      deviceScaleFactor: 2,
    });

    test(`Link Discord is on the title, and Linked as X opens Settings → Discord (${d.viewport.width}×${d.viewport.height}, ${d.scale}% text)`, async ({
      page,
    }) => {
      await boot(page, '');
      await page.evaluate((scale) => {
        const g = (window as G).__game;
        g.save.update((s: G) => {
          s.flags.hallIntro = true;
          s.settings.textScale = scale;
        });
        g.save.flush();
      }, d.scale);
      await page.reload();
      await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
      await waitFrames(page, 10);
      const entry = page.locator('.lr-title-sw');
      const link = entry.getByRole('button', { name: 'Link Discord' });
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect(link).toContainText('Run cards and a cloak in Discord');
      await expect(
        page.locator('.lr-title-menu').getByRole('button', { name: 'Continue' }),
      ).toBeInViewport({
        ratio: 1,
      });
      expect(await titleProblems(page, d.touch)).toEqual([]);
      await page.screenshot({ path: `docs/design/screens/local/sw-title-${d.name}.png` });

      // It is the same Link Discord as everywhere: the confirm, then Discord.
      await link.click();
      await expect(page.getByRole('button', { name: 'Go to Discord' })).toBeVisible();
      await Promise.all([
        page.waitForEvent('load'),
        page.getByRole('button', { name: 'Go to Discord' }).click(),
      ]);
      await page.waitForFunction(() => (window as G).__game?.flow.state === 'title');
      await page.evaluate(() => (window as G).__game.ui.toasts.clear());
      await waitFrames(page, 6);

      // Linked: a compact status in its place, which opens Settings on the Discord section.
      const linked = entry.getByRole('button', { name: /Linked as Tinker/ });
      await expect(linked).toBeInViewport({ ratio: 1 });
      await expect(link).toHaveCount(0);
      expect(await titleProblems(page, d.touch)).toEqual([]);
      await page.screenshot({ path: `docs/design/screens/local/sw-title-${d.name}-linked.png` });
      await linked.click();
      const sec = page.locator('.lr-sw-settings');
      await expect(sec.getByRole('button', { name: 'Unlink' })).toBeInViewport({ ratio: 1 });
      await expect(sec).toContainText('Linked as Tinker.');
      await page.screenshot({
        path: `docs/design/screens/local/sw-title-${d.name}-settings.png`,
      });
    });
  });
}

test('production build: the real client on the hub, never the fake, and no other off-origin request', async ({
  page,
}) => {
  const origin = new URL(PREVIEW_URL).origin;
  const hub = STORMWATCH_HUB_URL === null ? null : new URL(STORMWATCH_HUB_URL).origin;
  const off: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    const o = /^(data|blob):/.test(u) ? origin : new URL(u).origin;
    if (o !== origin && o !== hub) off.push(u);
  });
  // Even asked for the fake: production builds don't contain it.
  await page.goto(`${PREVIEW_URL}/?sw=fake&sw_linked=1`);
  await expect(page.locator('[data-action="settings"]').first()).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-action="settings"]').first().click();
  await expect(page.locator('.lr-settings')).toBeVisible();
  if (hub === null) {
    await expect(
      page.locator('.lr-sw-settings, .lr-sw-link, .lr-end-sw, .lr-title-sw'),
    ).toHaveCount(0);
  } else {
    // The title offers Link Discord at the top level (behind the open Settings).
    await expect(page.locator('.lr-title-sw .lr-title-sw-link')).toHaveCount(1);
    // The real client: offers Link Discord, and isn't the fake's linked "Tinker".
    await expect(page.locator('.lr-sw-settings')).toBeVisible();
    await expect(page.locator('.lr-sw-settings')).not.toContainText('Tinker');
  }
  await expect(page.locator('.tc-toast')).toHaveCount(0);
  expect(off).toEqual([]);
});
