/**
 * The real Stormwatch client (D-055): `@thunderclap-engine/engine/stormwatch` (hub HTTP, Discord sign-in,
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
 *     and announced as one `catchup` batch. The browser sign-in (desktop) does the same when the
 *     hub says it is done.
 *   - **A link that ended.** A session from an earlier visit that `me()` finds dead (unlinked on
 *     another device, expired) is forgotten and reported once as `ended`.
 *
 * Every hub call carries the device's player key where the hub needs it (`X-Player-Key` on
 * events and pending reads); the package does that from the shared identity.
 *
 * `completeSignIn` on the package runs at construction (early in boot, before anything reads
 * `location.href`), so the session token leaves the address bar first. The seam's async
 * `completeSignIn()` then returns that result, with the name filled in.
 */
import { createEvents, type Events } from '@thunderclap-engine/engine/events';
import { defaultHost, type Host } from '@thunderclap-engine/engine/host';
import type { StorageLike } from '@thunderclap-engine/engine/save';
import {
  createStormwatch,
  type FetchLike,
  type Grant,
  type BrowserSignIn as PackageBrowserSignIn,
  type SignInResult as PackageSignInResult,
  type StormwatchMe,
  type StormwatchPage,
} from '@thunderclap-engine/engine/stormwatch';
import type {
  BrowserSignIn,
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
  /**
   * The game's host: its storage, and for the browser sign-in its `kind`, `openExternal`,
   * `closeExternal` (iOS app only) and `lifecycle` (the Electron host on desktop). Default
   * `defaultHost()`.
   */
  readonly host?: Pick<Host, 'storage'> &
    Partial<Pick<Host, 'kind' | 'openExternal' | 'closeExternal' | 'lifecycle'>>;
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
  /** How often a browser sign-in asks the hub, ms (package default 2000). */
  readonly pollMs?: number;
}

export interface RealClient extends StormwatchClient {
  /** The events outbox (tests read `pending` and call `flush`). */
  readonly events: Events<RunEvents>;
}

export function createRealClient(opts: RealClientOptions): RealClient {
  const storage =
    opts.storage !== undefined ? opts.storage : (opts.host ?? defaultHost()).storage.open();
  const timers = opts.timers ?? {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  const sw = createStormwatch({
    hubUrl: opts.hubUrl,
    gameId: STORMWATCH_GAME_ID,
    storage,
    ...(opts.host ? { host: opts.host } : {}),
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.page ? { page: opts.page } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.pollMs !== undefined ? { pollMs: opts.pollMs } : {}),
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

  /** Remembers what is waiting now, so the link that follows can announce what it claimed. */
  const rememberClaim = () =>
    write(
      CLAIM_KEY,
      lastPending.length ? JSON.stringify(lastPending.map((g) => g.grant_id)) : null,
    );

  /** Just linked: fetch the name, then announce what the link claimed (after the "linked" toast). */
  const linked = async (): Promise<SignInResult> => {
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
      if (claimed.length) timers.setTimeout(() => tell(claimed, 'catchup'), 0);
    }
    lastPending = [];
    return { status: 'linked', session: { name } };
  };

  /** The package's sign-in outcome in the seam's words. */
  const settle = (r: PackageSignInResult): Promise<SignInResult> | SignInResult => {
    if (r.status === 'signed-in') return linked();
    if (r.status === 'error') return { status: 'error', code: r.error };
    return { status: 'none' };
  };

  const wrap = (b: PackageBrowserSignIn): BrowserSignIn => {
    let outcome: Promise<SignInResult> | null = null;
    return {
      // Desktop and store-app hosts open for any activation; it is always the player's tap here.
      open: () => (b.open('pointer') === 'opened' ? 'opened' : 'blocked'),
      wait() {
        outcome ??= b.wait().then(settle);
        return outcome;
      },
      cancel: () => b.cancel(),
      closesBrowser: b.closesBrowser,
    };
  };

  let completing: Promise<SignInResult> | null = null;
  const complete = async (): Promise<SignInResult> => {
    if (returned.status !== 'none') return settle(returned);
    if (!sw.getSession()) return { status: 'none' };
    // Linked on an earlier visit: refresh the name, and notice a session the hub no longer
    // honours (`me()` forgets it on a 401: unlinked elsewhere, expired).
    await fetchMe();
    if (sw.getSession()) return { status: 'none' };
    name = null;
    write(NAME_KEY, null);
    return { status: 'ended' };
  };

  return {
    enabled: true,
    events,
    emit(type, payload) {
      try {
        events.emit(type, payload);
      } catch {
        // A run fact that can't be queued is lost quietly; the game goes on (D-055 rule 2).
      }
    },
    signInMethod: () => sw.signInMethod(),
    signIn() {
      rememberClaim();
      sw.startDiscordSignIn();
    },
    async beginBrowserSignIn() {
      const b = await sw.beginBrowserSignIn();
      rememberClaim();
      return wrap(b);
    },
    resumeBrowserSignIn() {
      const b = sw.resumeBrowserSignIn();
      return b ? wrap(b) : null;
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
