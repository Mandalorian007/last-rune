/**
 * The game's seam to the Stormwatch hub (D-055; contract: stormwatch/docs/game-events.md).
 *
 * Everything the game knows about Stormwatch goes through `StormwatchClient`. Three
 * implementations stand behind it, picked in `./index.ts` (the one file to change when the
 * engine's `@thunderclap-engine/stormwatch` package is wired in):
 *   - `noopClient` (./noop.ts): the shipped default while `STORMWATCH_HUB_URL` is null. It
 *     makes no network calls, stores nothing, and says `enabled: false`, so the game shows no
 *     Stormwatch controls at all.
 *   - `createFakeClient` (./fake.ts): dev builds only (`?sw=fake`), for e2e and screenshots.
 *     Simulates grants, pending rewards, sign-in success and errors, locally.
 *   - the real client: the engine package, once published (see ./index.ts).
 *
 * Rules (D-055): the game emits facts only; rewards are the hub's call. Signing in is optional,
 * never automatic, never a gate. A failed send never shows the player an error.
 */

/** A reward the hub granted (contract `Grant`). `title` is what the toast shows. */
export interface Grant {
  readonly grant_id: string;
  readonly game_id: string;
  readonly rule_id: string;
  readonly kind: 'xp' | 'item' | 'achievement';
  /** Wardrobe catalog id, for kind `item`. */
  readonly item_id?: string;
  /** For kind `xp`. */
  readonly amount?: number;
  readonly title: string;
  /** Unix ms. */
  readonly at: number;
  /** False while owned by an unlinked player (a "sign in to claim" reward). */
  readonly claimed: boolean;
}

/** The linked Discord account, as far as the game needs it. */
export interface StormwatchSession {
  /** Discord display name. */
  readonly name: string;
}

/** What `completeSignIn` found in the URL on boot (`#sw_session` / `#sw_error`). */
export type SignInResult =
  | { readonly status: 'none' }
  | { readonly status: 'linked'; readonly session: StormwatchSession }
  | { readonly status: 'error'; readonly code: string };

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
  /** Start Discord sign-in. Leaves the page (redirect); the game flushes its save first. */
  signIn(): void;
  /** On boot: read and clear `#sw_session` / `#sw_error` from the URL. */
  completeSignIn(): Promise<SignInResult>;
  /** The linked account, or null when signed out. */
  session(): StormwatchSession | null;
  /** Rewards held for this player until they link (empty when linked or unknown). */
  pending(): Promise<readonly Grant[]>;
  /** Grants as they come back from the hub (after a send, or after linking). Returns unsubscribe. */
  onGrants(cb: (grants: readonly Grant[]) => void): () => void;
  /** Unlink this device from the Discord account. Rewards already given stay. */
  unlink(): Promise<void>;
}
