/**
 * The game's seam to the Stormwatch hub (D-055; contract: stormwatch/docs/game-events.md).
 *
 * Everything the game knows about Stormwatch goes through `StormwatchClient`. Three
 * implementations stand behind it, picked in `./index.ts`:
 *   - `noopClient` (./noop.ts): the shipped default while `STORMWATCH_HUB_URL` is null. It
 *     makes no network calls, stores nothing, and says `enabled: false`, so the game shows no
 *     Stormwatch controls at all.
 *   - `createFakeClient` (./fake.ts): dev builds only (`?sw=fake`), for e2e and screenshots.
 *     Simulates grants, pending rewards, sign-in success and errors, locally.
 *   - `createRealClient` (./real.ts): `@thunderclap-engine/engine/stormwatch` plus the engine's durable
 *     events outbox, used whenever `STORMWATCH_HUB_URL` is set.
 *
 * Rules (D-055): the game emits facts only; rewards are the hub's call. Signing in is optional,
 * never automatic, never a gate. A failed send never shows the player an error.
 */

/**
 * A reward the hub granted: the hub's wire type, as the engine package declares it. `title` is
 * what the toast shows; `claimed` is false while owned by an unlinked player ("sign in to claim").
 */
export type { Grant } from '@thunderclap-engine/engine/stormwatch';

import type { Grant } from '@thunderclap-engine/engine/stormwatch';

/** The linked Discord account, as far as the game needs it. */
export interface StormwatchSession {
  /** Discord display name, or null when the hub has not told us yet (copy then says "Discord"). */
  readonly name: string | null;
}

/**
 * How a batch of grants came back (the engine's `FlushMode`): `live` for this page's own events,
 * `catchup` for a backlog (an earlier page, another tab, or what linking just claimed). The UI
 * folds a catch-up of several rewards into one toast.
 */
export type GrantMode = 'live' | 'catchup';

/**
 * How a sign-in finished. `completeSignIn` reads it from the URL on boot (`#sw_session` /
 * `#sw_error`); a browser sign-in's `wait()` answers it too. `ended`: a link from an earlier visit
 * that the hub no longer honours (unlinked on another device, or expired), now forgotten here.
 * Error codes are the hub's (`access_denied` when the player cancelled on Discord) plus the
 * client's: `wrong_player` (a session minted for another device), `cancelled`, `expired`.
 */
export type SignInResult =
  | { readonly status: 'none' }
  | { readonly status: 'linked'; readonly session: StormwatchSession }
  | { readonly status: 'ended' }
  | { readonly status: 'error'; readonly code: string };

/**
 * How this build signs in: `redirect` (a web page leaves for Discord and comes back) or
 * `browser` (the desktop shell, a store app, an installed PWA: Discord opens in the system
 * browser and the game waits for the hub to say it is done).
 */
export type SignInMethod = 'redirect' | 'browser';

/** A sign-in happening in the system browser (`SignInMethod` `browser`). */
export interface BrowserSignIn {
  /**
   * Opens the sign-in page in the system browser. `blocked`: the page refused to open it (a web
   * page outside a tap); offer a button that calls `open` again from the tap.
   */
  open(): 'opened' | 'blocked';
  /** The outcome: `linked`, or `error` (`cancelled` after `cancel()`, `expired` after 10 minutes). */
  wait(): Promise<SignInResult>;
  /** Stops waiting; `wait()` answers `error` `cancelled`. */
  cancel(): void;
  /**
   * True when the browser closes by itself after the player signs in (Capacitor's sheet on iOS).
   * False on Android, the desktop shell and installed PWAs: the game tells the player to close
   * the browser and come back once Discord says they are signed in.
   */
  readonly closesBrowser: boolean;
}

/** The `lastrune.*` event types the game emits (facts, D-055 rule 5). */
export type RunEventType = 'lastrune.run_started' | 'lastrune.run_completed';

/** Where the game flow sends its facts: just `emit` (game/flow.ts stays free of the rest). */
export interface EventSink {
  emit(type: RunEventType, payload: Record<string, unknown>): void;
}

export interface StormwatchClient extends EventSink {
  /**
   * False when no hub is configured: the game hides every Stormwatch control (a Link button
   * that could not work would be a dead control, D-027).
   */
  readonly enabled: boolean;
  /** Queue a fact for the hub (durable outbox; sent when online; never throws). */
  emit(type: RunEventType, payload: Record<string, unknown>): void;
  /** Which sign-in this build uses (`signIn` or `beginBrowserSignIn`). */
  signInMethod(): SignInMethod;
  /** Start the redirect sign-in. Leaves the page; the game flushes its save first. */
  signIn(): void;
  /**
   * Start a browser sign-in (`signInMethod()` `browser`). Rejects when the hub can't be reached
   * or refuses; nothing has opened then.
   */
  beginBrowserSignIn(): Promise<BrowserSignIn>;
  /**
   * The browser sign-in this device began and has not finished (the game was closed while the
   * player was in the browser), or null. Called once at boot.
   */
  resumeBrowserSignIn(): BrowserSignIn | null;
  /** On boot: read and clear `#sw_session` / `#sw_error` from the URL. */
  completeSignIn(): Promise<SignInResult>;
  /** The linked account, or null when signed out. */
  session(): StormwatchSession | null;
  /** Rewards held for this player until they link (empty when linked or unknown). */
  pending(): Promise<readonly Grant[]>;
  /** Grants as they come back from the hub (after a send, or after linking). Returns unsubscribe. */
  onGrants(cb: (grants: readonly Grant[], mode: GrantMode) => void): () => void;
  /** Unlink this device from the Discord account. Rewards already given stay. Rejects when the hub can't be reached (the link stays). */
  unlink(): Promise<void>;
}
