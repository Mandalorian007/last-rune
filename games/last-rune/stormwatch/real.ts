/**
 * The real Stormwatch client (D-055): `@thunderclap-engine/stormwatch` (hub HTTP, Discord sign-in,
 * session, pending reads) plus the engine's durable events outbox
 * (`@thunderclap-engine/engine/events`), adapted to the game's seam (./client.ts). ./index.ts
 * builds it only when `STORMWATCH_HUB_URL` is set; with no URL nothing here runs.
 *
 * What the seam needs that the package leaves to the game:
 *   - **The Discord name.** The package's session is a token; the name comes from `me()`. It is
 *     kept at `NAME_KEY` so "Linked as X" shows at once on later boots, and refreshed each boot.
 *   - **What linking claimed.** The hub moves pending grants to the account when the player links,
 *     but the redirect drops the page. So `signIn()` remembers the ids of the grants that were
 *     waiting (`CLAIM_KEY`), and after the round trip those ids are looked up in `me().wardrobe`
 *     and announced as one `catchup` batch.
 *
 * `completeSignIn` on the package runs at construction (early in boot, before anything reads
 * `location.href`), so the session token leaves the address bar first. The seam's async
 * `completeSignIn()` then returns that result, with the name filled in.
 */
import { createEvents, type Events } from '@thunderclap-engine/engine/events';
import { defaultHost } from '@thunderclap-engine/engine/host';
import type { StorageLike } from '@thunderclap-engine/engine/save';
import {
  createStormwatch,
  type FetchLike,
  type Grant,
  type StormwatchMe,
  type StormwatchPage,
} from '@thunderclap-engine/stormwatch';
import type {
  GrantMode,
  RunEventType,
  SignInResult,
  StormwatchClient,
  StormwatchSession,
} from './client';
import { STORMWATCH_GAME_ID } from './config';

/** The last Discord name `me()` gave (shown before this boot's `me()` answers). */
export const NAME_KEY = 'thunderclap:last-rune:sw-name';
/** Grant ids that were waiting when the player left to sign in (JSON string array). */
export const CLAIM_KEY = 'thunderclap:last-rune:sw-claim';

type RunEvents = Record<RunEventType, Record<string, unknown>>;

export interface RealClientOptions {
  readonly hubUrl: string;
  /** Tests pass these; the game takes the defaults (page fetch, localStorage, window, Date.now). */
  readonly fetch?: FetchLike;
  readonly storage?: StorageLike | null;
  readonly page?: StormwatchPage;
  readonly clock?: () => number;
  readonly timers?: {
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  };
  /** Where `online` / `pageshow` are heard (null for none). Default `window`. */
  readonly win?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
  /** Events batching window, ms (engine default 1500). */
  readonly liveDelayMs?: number;
}

export interface RealClient extends StormwatchClient {
  /** The events outbox (tests read `pending` and call `flush`). */
  readonly events: Events<RunEvents>;
}

export function createRealClient(opts: RealClientOptions): RealClient {
  const storage = opts.storage !== undefined ? opts.storage : defaultHost().storage.open();
  const timers = opts.timers ?? {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  const sw = createStormwatch({
    hubUrl: opts.hubUrl,
    gameId: STORMWATCH_GAME_ID,
    storage,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.page ? { page: opts.page } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
  });
  // Early: take `#sw_session` / `#sw_error` out of the address bar before anything reads it.
  const returned = sw.completeSignIn();

  const listeners = new Set<(g: readonly Grant[], mode: GrantMode) => void>();
  const tell = (grants: readonly Grant[], mode: GrantMode) => {
    if (grants.length === 0) return;
    for (const fn of [...listeners]) {
      try {
        fn(grants, mode);
      } catch {
        // A listener's bug must not stop the others or the sender.
      }
    }
  };

  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string | null) => {
    try {
      if (value === null) storage?.removeItem(key);
      else storage?.setItem(key, value);
    } catch {
      // Storage blocked: the name shows as "Discord" and a claim is not announced. Harmless.
    }
  };

  let name: string | null = read(NAME_KEY);
  /** The grants `pending()` last returned: what linking will claim. */
  let lastPending: readonly Grant[] = [];

  /** `me()`, quietly: null when signed out, unreachable or refused (never the player's problem). */
  const fetchMe = async (): Promise<StormwatchMe | null> => {
    try {
      const me = await sw.me();
      if (me) {
        name = me.account.name;
        write(NAME_KEY, name);
      }
      return me;
    } catch {
      return null;
    }
  };

  const events = createEvents<RunEvents, Grant>({
    gameId: STORMWATCH_GAME_ID,
    identity: sw.identity,
    transport: sw.transport,
    storage,
    timers,
    ...(opts.win !== undefined ? { win: opts.win } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.liveDelayMs !== undefined ? { liveDelayMs: opts.liveDelayMs } : {}),
    onGrants: (grants, { mode }) => tell(grants, mode),
    // A failed send is retried by the outbox and never shown to the player (D-055 rule 2).
    onError: () => {},
  });

  let completing: Promise<SignInResult> | null = null;
  const complete = async (): Promise<SignInResult> => {
    if (returned.status === 'error') return { status: 'error', code: returned.error };
    if (returned.status === 'none') {
      // Already linked from an earlier visit: refresh the name, and notice a session the hub
      // no longer honours (`me()` forgets it on a 401).
      if (sw.getSession()) await fetchMe();
      return { status: 'none' };
    }
    const claim = read(CLAIM_KEY);
    write(CLAIM_KEY, null);
    const me = await fetchMe();
    if (me && claim) {
      let ids: Set<string>;
      try {
        ids = new Set(JSON.parse(claim) as string[]);
      } catch {
        ids = new Set();
      }
      const claimed = me.wardrobe.filter((g) => ids.has(g.grant_id));
      // After the "linked" toast, not before it.
      if (claimed.length) timers.setTimeout(() => tell(claimed, 'catchup'), 0);
    }
    return { status: 'linked', session: { name } };
  };

  return {
    enabled: true,
    events,
    emit(type, payload) {
      events.emit(type, payload);
    },
    signIn() {
      write(
        CLAIM_KEY,
        lastPending.length ? JSON.stringify(lastPending.map((g) => g.grant_id)) : null,
      );
      sw.startDiscordSignIn();
    },
    completeSignIn() {
      completing ??= complete();
      return completing;
    },
    session(): StormwatchSession | null {
      return sw.getSession() ? { name } : null;
    },
    async pending() {
      if (sw.getSession()) return [];
      lastPending = await sw.pending();
      return lastPending;
    },
    onGrants(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async unlink() {
      try {
        await sw.unlink();
      } catch (e) {
        // A 401 means the hub already let this device go; the package forgot the session.
        if (sw.getSession()) throw e;
      }
      name = null;
      write(NAME_KEY, null);
    },
  };
}
