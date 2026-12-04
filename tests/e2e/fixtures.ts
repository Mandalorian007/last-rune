/**
 * The e2e `test` (harden-tests, engine-1-3): Playwright's, plus an automatic guard that fails a
 * test when any page in its context ends it with a layout overflow (a widget larger than its
 * region). It asks the engine's `layout.overflows()` through the game's `window.__lrOverflows`
 * handle (main.ts, in every build), because the engine's `[layout] …` console warning is dev-only
 * and the production preview is silent. Dev pages still warn, so a `[layout]` warning seen
 * mid-test fails it too. Specs import `test` and `expect` from this file instead of
 * '@playwright/test'.
 *
 * Also automatic: no test ever reaches the live Stormwatch hub. With `STORMWATCH_HUB_URL` set
 * (1.3), every page would send events to it, so its origin is answered here by a quiet stub:
 * events accepted, no grants, nothing pending. Specs that test Stormwatch use `?sw=fake` or their
 * own `page.route`, which runs before this context-level one.
 */
import { type BrowserContext, test as base } from '@playwright/test';
import { STORMWATCH_HUB_URL } from '../../games/last-rune/stormwatch/config';

export * from '@playwright/test';

async function stubHub(context: BrowserContext) {
  if (STORMWATCH_HUB_URL === null) return;
  const origin = new URL(STORMWATCH_HUB_URL).origin;
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  };
  await context.route(
    (url) => url.origin === origin,
    async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const path = new URL(req.url()).pathname;
      let body: unknown = {};
      if (path === '/v1/events') {
        const events = (req.postDataJSON() as { events?: { event_id: string }[] })?.events ?? [];
        body = {
          results: events.map((e) => ({ event_id: e.event_id, status: 'accepted' })),
          grants: [],
        };
      } else if (path.endsWith('/pending')) {
        body = { grants: [] };
      }
      return route.fulfill({ status: 200, headers: cors, json: body });
    },
  );
}

export const test = base.extend<{ layoutWarnings: string[]; noLiveHub: undefined }>({
  // Contexts a spec makes itself (`browser.newContext`, `browser.newPage`) get the stub too.
  browser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await stubHub(context);
        return context;
      };
      const newPage = browser.newPage.bind(browser);
      browser.newPage = async (options) => {
        const page = await newPage(options);
        await stubHub(page.context());
        return page;
      };
      await use(browser);
    },
    { scope: 'worker' },
  ],
  noLiveHub: [
    async ({ context }, use) => {
      await stubHub(context);
      await use(undefined);
    },
    { auto: true },
  ],
  layoutWarnings: [
    async ({ context }, use) => {
      const seen: string[] = [];
      context.on('console', (msg) => {
        if (msg.type() === 'warning' && msg.text().startsWith('[layout]')) {
          seen.push(`${msg.page()?.viewportSize()?.width ?? '?'}px: ${msg.text()}`);
        }
      });
      await use(seen);
      for (const page of context.pages()) {
        if (page.isClosed()) continue;
        const width = page.viewportSize()?.width ?? '?';
        const over = await page
          .evaluate(() => {
            const fn = (window as unknown as { __lrOverflows?: () => unknown[] }).__lrOverflows;
            return fn ? JSON.parse(JSON.stringify(fn())) : [];
          })
          .catch(() => [] as unknown[]);
        for (const o of over as {
          id: string;
          region: string;
          w: number;
          h: number;
          rw: number;
          rh: number;
        }[]) {
          seen.push(
            `${width}px: ${o.id} (${Math.round(o.w)}×${Math.round(o.h)}) overflows ${o.region} (${Math.round(o.rw)}×${Math.round(o.rh)})`,
          );
        }
      }
      if (seen.length) throw new Error(`[layout] overflows:\n${[...new Set(seen)].join('\n')}`);
    },
    { auto: true },
  ],
});
