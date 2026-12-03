import { expect, type Page, test } from './fixtures';
import { DEV_URL, waitFrames } from './helpers';
import { SHORT_PHONE } from './phones';

// fix/fullscreen-44 (D-027, D-039): every control in the phone top row is drawn at least 44 CSS
// px tall (--tc-tap-min), in landscape and portrait, and the 48 px top row still holds it: the
// engine's layout overflow check stays quiet. The top region pads 2 px top and bottom for this
// (the engine's own --tc-bar-pad is coming; see docs/workstreams/touch-targets.md).

const PHONES = [
  { name: 'se', width: 667, height: 320 },
  { name: 'iphone', width: 844, height: 340 },
  { name: 'promax', width: 932, height: 380 },
  { name: 'android', width: 915, height: 360 },
  // Landscape only: a browser's bars on screen; no phone is 270 px wide upright.
  {
    name: SHORT_PHONE.name,
    width: SHORT_PHONE.width,
    height: SHORT_PHONE.height,
    only: 'landscape',
  },
] as const;

const SHOTS = process.env.E2E_TOUCH_SHOTS;

// biome-ignore lint/suspicious/noExplicitAny: dev handle
type G = any;

test.setTimeout(90_000);

async function toTitle(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(DEV_URL);
  await page.waitForFunction(() => (window as G).__game?.flow.state === 'title', null, {
    timeout: 30_000,
  });
  await page.evaluate(() =>
    document.dispatchEvent(
      new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }),
    ),
  );
  await waitFrames(page, 6);
  await page.waitForTimeout(300);
}

/** Each visible control in the top region, with its drawn height, and the region's rows. */
function topRow(page: Page) {
  return page.evaluate(() => {
    const region = document.querySelector<HTMLElement>('.tc-region[data-region="top"]');
    if (!region) return null;
    const r = region.getBoundingClientRect();
    const cs = getComputedStyle(region);
    const controls = [
      ...region.querySelectorAll<HTMLElement>('button, a[href], [role="button"], summary'),
    ]
      .filter((el) => el.getBoundingClientRect().width > 0 && !el.closest('[hidden]'))
      .map((el) => {
        const b = el.getBoundingClientRect();
        return {
          name: (el.className || el.tagName).toString(),
          h: Math.round(b.height * 10) / 10,
          top: b.top,
          bottom: b.bottom,
        };
      });
    const tap = parseFloat(
      getComputedStyle(region.closest('.tc-overlay') ?? region).getPropertyValue('--tc-tap-min'),
    );
    return {
      rowH: Math.round(r.height * 10) / 10,
      top: r.top,
      bottom: r.bottom,
      pad: `${cs.paddingTop} ${cs.paddingBottom}`,
      tap: Number.isFinite(tap) ? tap : 44,
      controls,
    };
  });
}

for (const vp of PHONES) {
  for (const orient of ['landscape', 'portrait'] as const) {
    if ('only' in vp && vp.only !== orient) continue;
    const width = orient === 'landscape' ? vp.width : vp.height;
    const height = orient === 'landscape' ? vp.height : vp.width;
    test.describe(`top-row taps ${vp.name} ${orient}`, () => {
      test.use({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      });

      test(`title top row: every control 44 px tall, no overflow at ${width}×${height}`, async ({
        page,
      }) => {
        const warns: string[] = [];
        page.on('console', (m) => {
          if (m.type() === 'warning' && m.text().startsWith('[layout]')) warns.push(m.text());
        });
        await toTitle(page);
        await expect(page.locator('.tc-overlay')).toHaveAttribute(
          'data-form-factor',
          `phone-${orient}`,
        );
        await expect(page.locator('.lr-fullscreen')).toBeVisible();
        const row = await topRow(page);
        expect(row, 'a top region').not.toBeNull();
        if (!row) return;
        console.log(`${vp.name} ${orient} ${width}×${height}`, JSON.stringify(row));
        if (SHOTS) {
          await page.screenshot({
            path: `docs/design/screens/local/fullscreen-44-${SHOTS}-${vp.name}-${orient}.png`,
          });
        }

        expect(row.controls.length, 'Full screen in the top row').toBeGreaterThan(0);
        for (const c of row.controls) {
          expect(c.h, `${c.name} drawn height`).toBeGreaterThanOrEqual(row.tap - 0.5);
          expect(c.top, `${c.name} inside the row (top)`).toBeGreaterThanOrEqual(row.top - 0.5);
          expect(c.bottom, `${c.name} inside the row (bottom)`).toBeLessThanOrEqual(
            row.bottom + 0.5,
          );
        }
        const overflows = await page.evaluate(() =>
          JSON.stringify((window as G).__lrOverflows?.() ?? []),
        );
        expect(JSON.parse(overflows), 'layout.overflows()').toEqual([]);
        await waitFrames(page, 4);
        expect(warns, 'engine layout overflow warnings').toEqual([]);
      });
    });
  }
}
