/**
 * When the game's own errors are bad enough for the "Something went wrong" card.
 *
 * The engine's loop survives a frame that throws (the next frame is still scheduled), and the
 * game's handlers catch their own failures. So one uncaught error from the game's code is
 * usually a hiccup the game has already recovered from. Bug 2026-12-04 (iPad, Brave): the card
 * showed on every load and Keep playing went on into a game that played fine. That card blocked
 * a working game, so a single error is logged and nothing more.
 *
 * The card is for a game that is actually broken: its own errors keep coming, `threshold` of
 * them within `windowMs` (a frame that throws every frame, a tap that fails each time it's
 * tried). A throw during boot is still fatal at once (main.ts reports it directly).
 *
 * Pure (a clock goes in): crash-guard.ts uses it on engine 2.2.0, and the engine's
 * `crash: { isFatal }` hook (2.2.1) can call `gate.hit()` the same way.
 */
export interface ErrorGateOptions {
  /** How many of the game's own errors, within `windowMs`, show the card. Default 3. */
  readonly threshold?: number;
  /** Default 10 s. */
  readonly windowMs?: number;
  readonly now?: () => number;
}

export interface ErrorGate {
  /** Count one of the game's own errors. True when this one should show the card. */
  hit(): boolean;
  /** How many errors are inside the window now (tests, logs). */
  readonly recent: number;
  readonly threshold: number;
}

export function createErrorGate(opts: ErrorGateOptions = {}): ErrorGate {
  const threshold = Math.max(1, opts.threshold ?? 3);
  const windowMs = opts.windowMs ?? 10_000;
  // `Date.now`, not `performance.now`: the gate runs inside the error handler, and must not throw
  // when the fault is the page's clock itself (hardening.spec.ts patches `performance.now`).
  const now = opts.now ?? (() => Date.now());
  let times: number[] = [];
  const prune = (t: number) => {
    times = times.filter((at) => t - at < windowMs);
  };
  return {
    threshold,
    get recent() {
      prune(now());
      return times.length;
    },
    hit() {
      const t = now();
      prune(t);
      times.push(t);
      return times.length >= threshold;
    },
  };
}
