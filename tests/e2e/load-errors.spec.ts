import { type Browser, devices, type Page, webkit } from '@playwright/test';
import { STORMWATCH_GAME_ID, STORMWATCH_HUB_URL } from '../../games/last-rune/stormwatch/config';
import { expect, test } from './fixtures';
import { PREVIEW_URL } from './helpers';

// Bug report 2026-12-03 (iPad, Brave): every load showed "Something went wrong" (Reload brought
// it back; Keep playing played on fine) once the Stormwatch hub was switched on. WebKit rejects a
// failed fetch with a stackless `TypeError: Load failed`, and browser-injected scripts (Brave's
// Shields wrap fetch in the page) throw from `user-script:` frames; the engine's crash filter
// took both for the game's own. Background work must never show the card (engine 2.2.1 filter,
// plus stormwatch/fatal.ts).
//
// On WebKit (the iPad's engine) with an iPad viewport, on the preview build: the hub refused
// (network error), failing CORS, or answering 500, for a guest and for a linked player, plus
// injected noise the way an iOS browser adds it. The title comes up and no crash card shows.
// A game error that keeps coming still shows the card (hardening.spec.ts).

test.setTimeout(120_000);

const HUB = STORMWATCH_HUB_URL ?? 'https://hub.invalid';
const PLAYER_ID = '01a23f29-2511-7386-9a91-dc3802414df2';

type HubMode = 'abort' | 'cors' | '500';

let browser: Browser;
test.beforeAll(async () => {
  browser = await webkit.launch();
});
test.afterAll(async () => {
  await browser?.close();
});

async function open(hub: HubMode, opts: { linked?: boolean; noise?: boolean } = {}) {
  const context = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await context.newPage();
  const origin = new URL(HUB).origin;
  await context.route(
    (url) => url.origin === origin,
    (route) => {
      if (hub === 'abort') return route.abort('failed');
      // No Access-Control-Allow-Origin: the browser refuses the answer (a CORS failure).
      if (hub === 'cors') return route.fulfill({ status: 200, json: {} });
      return route.fulfill({
        status: 500,
        headers: { 'access-control-allow-origin': '*' },
        body: 'oops',
      });
    },
  );
  if (opts.linked) {
    // A session from an earlier visit (stormwatch's `thunderclap:stormwatch:session`), so boot
    // asks the hub `/v1/me` (the guest asks `/v1/players/<id>/pending`).
    await page.addInitScript(
      ({ id, game }) => {
        if (localStorage.getItem('thunderclap:player')) return;
        localStorage.setItem('thunderclap:player', JSON.stringify({ id, key: 'A'.repeat(43) }));
        const claims = { acc: 'acc-1', pid: id, gid: game, exp: Date.now() + 86_400_000 };
        const b64 = btoa(JSON.stringify(claims)).replace(/=+$/, '');
        localStorage.setItem(
          'thunderclap:stormwatch:session',
          `${b64.replace(/\+/g, '-').replace(/\//g, '_')}.sig`,
        );
        localStorage.setItem('thunderclap:last-rune:sw-name', 'Tester');
      },
      { id: PLAYER_ID, game: STORMWATCH_GAME_ID },
    );
  }
  if (opts.noise) {
    // What an iOS browser's content scripts can leave behind: a fetch wrapper whose own promise
    // rejects with nobody listening, and a throw from its timer.
    await page.addInitScript(() => {
      const real = window.fetch;
      window.fetch = function (...args: Parameters<typeof fetch>) {
        Promise.reject(new TypeError('Load failed'));
        setTimeout(() => {
          throw new Error('content script fault');
        }, 0);
        return real.apply(this, args);
      };
    });
  }
  return { context, page };
}

async function expectNoCard(page: Page) {
  await page.goto(PREVIEW_URL);
  const gpu = await page.evaluate(() => 'gpu' in navigator);
  test.skip(!gpu, 'this WebKit build has no WebGPU');
  await expect(page.locator('.lr-title-menu').first()).toBeVisible({ timeout: 30_000 });
  // Long enough for the boot's hub calls to fail and the outbox to try (live delay 1.5 s).
  await page.waitForTimeout(4000);
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  await expect(page.locator('.engine-msg')).toHaveCount(0);
  // And again after a reload (the report: Reload brought the card straight back).
  await page.reload();
  await expect(page.locator('.lr-title-menu').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  await expect(page.locator('.engine-msg')).toHaveCount(0);
}

for (const hub of ['abort', 'cors', '500'] as const) {
  for (const linked of [false, true]) {
    test(`WebKit iPad: hub ${hub}, ${linked ? 'linked' : 'guest'}: no crash card on load`, async () => {
      const { context, page } = await open(hub, { linked });
      try {
        await expectNoCard(page);
      } finally {
        await context.close();
      }
    });
  }
}

test('WebKit iPad: injected content-script noise with the hub down: no crash card', async () => {
  const { context, page } = await open('abort', { linked: true, noise: true });
  try {
    await expectNoCard(page);
  } finally {
    await context.close();
  }
});

// Bug 2026-12-04: after the filter above, the card still showed on the iPad. What reached it was
// a one-off throw that ran through the game's own frames (the stack is ours), from which the game
// recovered: Keep playing went on into a game that played fine. One such error is logged; the card
// waits until they keep coming (error-gate.ts). Here the game's frame throws once while the title
// is up, on WebKit iPad with the hub down: no card, and the title keeps taking taps. The throw
// comes from this test's injected clock, so WebKit names no game file for it and the engine
// filter (2.2.1) already logs it as not the game's own; a real one from the game's bundle is
// logged as `game error (1/3, playing on)` (stormwatch/fatal.ts). Either way: logged, no card.
test('WebKit iPad: one game error on the title plays on, no crash card', async () => {
  const { context, page } = await open('abort', { linked: true });
  try {
    const warnings: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'warning' && m.text().startsWith('[crash]')) warnings.push(m.text());
    });
    await page.goto(PREVIEW_URL);
    const gpu = await page.evaluate(() => 'gpu' in navigator);
    test.skip(!gpu, 'this WebKit build has no WebGPU');
    await expect(page.locator('.lr-title-menu').first()).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
      const real = performance.now.bind(performance);
      let once = true;
      performance.now = () => {
        if (once) {
          once = false;
          throw new Error('test: one-off fault');
        }
        return real();
      };
    });
    await expect.poll(() => warnings.some((w) => w.includes('test: one-off fault'))).toBe(true);
    await page.waitForTimeout(1500);
    await expect(page.locator('.engine-msg')).toHaveCount(0);
    await expect(page.locator('.lr-title-menu').first()).toBeVisible();
  } finally {
    await context.close();
  }
});
