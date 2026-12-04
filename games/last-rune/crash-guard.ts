/**
 * Which uncaught errors get the "Something went wrong" card. The engine's own filter
 * (`installCrashScreen`) counts any rejection without a script URL in its stack as the game's,
 * and WebKit gives exactly those for background noise: a failed `fetch` rejects with
 * `TypeError: Load failed` and no stack at all, and scripts a browser injects into the page
 * (Brave's Shields on iPadOS wrap `fetch`) report `user-script:` or `web-inspector://` frames.
 * Bug 2026-12-03: on iPad Brave the card showed on every load once the Stormwatch hub was on,
 * while the game ran fine behind it.
 *
 * So the game decides instead: the card is only for an error whose stack (or, for a window
 * `error` event, whose file) runs through the game's own scripts, and never for network, abort
 * or Stormwatch failures, which degrade quietly (D-055 rule 2). Everything else is logged with
 * `console.warn` and the game plays on. A boot throw is still reported directly by main.ts.
 */

/** Errors that are never the game breaking: aborted or refused requests, the network, the hub. */
const BENIGN_NAMES = new Set([
  'AbortError',
  'NotAllowedError',
  'NetworkError',
  'TimeoutError',
  'StormwatchError',
  'EventsTransportError',
]);
/** What browsers say for a fetch that never got an answer (WebKit, Chromium, Firefox). */
const NETWORK_MESSAGE =
  /^(Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?|The network connection was lost\.?|cancelled)$/i;
const NOISE_MESSAGE = /ResizeObserver loop|^Script error\.?$/;

/** The URL prefix the game's own scripts load from (the page's directory; vite `base: './'`). */
export function scriptBase(href: string): string {
  return new URL('./', href).href;
}

interface ErrorLike {
  readonly name?: unknown;
  readonly message?: unknown;
  readonly stack?: unknown;
}

/** Network, abort and Stormwatch failures: background work that must never show the card. */
export function isBenign(reason: unknown): boolean {
  if (typeof reason !== 'object' || reason === null) return false;
  const r = reason as ErrorLike;
  if (typeof r.name === 'string' && BENIGN_NAMES.has(r.name)) return true;
  if (typeof r.message === 'string') {
    if (NETWORK_MESSAGE.test(r.message)) return true;
    if (r.message.startsWith('stormwatch:') || r.message.startsWith('events:')) return true;
  }
  return false;
}

/** Whether this error's stack runs through the game's own scripts. */
function stackIsOurs(reason: unknown, base: string): boolean {
  if (typeof reason !== 'object' || reason === null) return false;
  const stack = (reason as ErrorLike).stack;
  return typeof stack === 'string' && stack.includes(base);
}

/** An unhandled rejection that breaks the game: thrown by its own code, and not benign. */
export function isGameRejection(reason: unknown, base: string): boolean {
  return !isBenign(reason) && stackIsOurs(reason, base);
}

/** A window `error` event that breaks the game: from its own scripts, and not noise. */
export function isGameError(
  ev: { readonly message?: string; readonly filename?: string; readonly error?: unknown },
  base: string,
): boolean {
  if (NOISE_MESSAGE.test(ev.message ?? '')) return false;
  if (isBenign(ev.error)) return false;
  return (ev.filename ?? '').startsWith(base) || stackIsOurs(ev.error, base);
}

/**
 * Watch `win` for uncaught errors and unhandled rejections, and pass the game's own to `report`
 * (the engine crash card). The rest is logged once each and otherwise ignored.
 */
export function watchGameErrors(
  report: (err: unknown) => void,
  win: Pick<Window, 'addEventListener' | 'location'> = window,
): void {
  const base = scriptBase(win.location.href);
  const ignore = (kind: string, what: unknown) =>
    console.warn(`[crash] ignored ${kind} (not the game breaking):`, what);
  win.addEventListener('error', (ev: ErrorEvent) => {
    if (isGameError(ev, base)) report(ev.error ?? ev.message);
    else ignore('error', ev.error ?? ev.message);
  });
  win.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
    if (isGameRejection(ev.reason, base)) report(ev.reason);
    else ignore('rejection', ev.reason);
  });
}
