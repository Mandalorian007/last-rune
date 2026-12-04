import { describe, expect, it, vi } from 'vitest';
import { isGameError, isGameRejection, scriptBase, watchGameErrors } from './crash-guard';
import { createErrorGate } from './error-gate';

const BASE = scriptBase('https://example.github.io/last-rune/?x=1#sw_session=t');
const OURS = `step@${BASE}assets/index-abc.js:1:2345\nfrom@${BASE}assets/index-abc.js:1:99`;

const err = (message: string, stack: string | undefined, name = 'Error') => {
  const e = new Error(message);
  e.name = name;
  Object.defineProperty(e, 'stack', { value: stack });
  return e;
};

describe('crash guard: what shows the crash card', () => {
  it('reads the game script base from the page URL', () => {
    expect(BASE).toBe('https://example.github.io/last-rune/');
  });

  it('a throw from the game code is the game breaking', () => {
    expect(isGameRejection(err('boom', OURS), BASE)).toBe(true);
    expect(
      isGameError(
        { message: 'boom', filename: `${BASE}assets/index-abc.js`, error: err('boom', OURS) },
        BASE,
      ),
    ).toBe(true);
    // A browser API that throws inside a game callback: the throw site is native, the stack ours.
    expect(isGameError({ message: 'x', filename: '', error: err('x', OURS) }, BASE)).toBe(true);
  });

  it("WebKit's failed fetch (no stack) never shows it", () => {
    expect(isGameRejection(err('Load failed', undefined, 'TypeError'), BASE)).toBe(false);
    // Even when the rejection passes through game frames.
    expect(isGameRejection(err('Load failed', OURS, 'TypeError'), BASE)).toBe(false);
    expect(isGameRejection(err('Failed to fetch', OURS, 'TypeError'), BASE)).toBe(false);
  });

  it('Stormwatch and outbox failures never show it', () => {
    expect(
      isGameRejection(err('stormwatch: /v1/me unreachable', OURS, 'StormwatchError'), BASE),
    ).toBe(false);
    expect(isGameRejection(err('x', OURS, 'EventsTransportError'), BASE)).toBe(false);
    expect(isGameRejection(err('x', OURS, 'AbortError'), BASE)).toBe(false);
  });

  it('browser-injected scripts and stackless reasons never show it', () => {
    expect(isGameRejection(err('x', '@user-script:12:34'), BASE)).toBe(false);
    expect(isGameRejection(err('x', '@web-inspector://bootstrap.js:24:56'), BASE)).toBe(false);
    expect(isGameRejection('nope', BASE)).toBe(false);
    expect(isGameRejection(undefined, BASE)).toBe(false);
    expect(isGameError({ message: 'Script error.', filename: '' }, BASE)).toBe(false);
    expect(isGameError({ message: 'x', filename: 'user-script:3' }, BASE)).toBe(false);
    expect(
      isGameError({ message: 'ResizeObserver loop limit exceeded', filename: BASE }, BASE),
    ).toBe(false);
    // Another page on the same origin is not the game.
    expect(isGameRejection(err('x', 'f@https://example.github.io/other/app.js:1:1'), BASE)).toBe(
      false,
    );
  });
});

describe('crash guard: a single game error plays on', () => {
  type Listener = (ev: unknown) => void;
  const fakeWin = () => {
    const on: Record<string, Listener> = {};
    const win = {
      location: { href: 'https://example.github.io/last-rune/' },
      addEventListener: (type: string, fn: Listener) => {
        on[type] = fn;
      },
    } as unknown as Pick<Window, 'addEventListener' | 'location'>;
    return { win, fire: (type: string, ev: unknown) => on[type]?.(ev) };
  };

  it('reports only once the game errors keep coming', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let t = 0;
    const report = vi.fn();
    const { win, fire } = fakeWin();
    watchGameErrors(report, win, createErrorGate({ now: () => t }));
    const ours = {
      message: 'boom',
      filename: `${BASE}assets/index-abc.js`,
      error: err('boom', OURS),
    };
    fire('error', ours);
    expect(report).not.toHaveBeenCalled();
    t = 20_000; // long after: still a one-off
    fire('unhandledrejection', { reason: err('boom', OURS) });
    expect(report).not.toHaveBeenCalled();
    fire('error', ours);
    fire('error', ours);
    expect(report).toHaveBeenCalledTimes(1);
    // Noise never counts toward it.
    report.mockClear();
    t = 60_000;
    for (let i = 0; i < 5; i++)
      fire('unhandledrejection', { reason: err('Load failed', undefined, 'TypeError') });
    expect(report).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
