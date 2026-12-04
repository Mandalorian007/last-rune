/**
 * A local stand-in for the Stormwatch hub, for dev and e2e only (`?sw=fake` on a dev build;
 * ./index.ts never picks it in a production build). No network: state lives in localStorage.
 *
 * Query flags (read once at boot):
 *   sw=fake          use this client
 *   sw_linked=1      start signed in
 *   sw_pending=1     start with a reward waiting (unlinked)
 *   sw_name=<name>   the Discord name sign-in returns (default "Tinker")
 *   sw_fail=<code>   sign-in comes back with `#sw_error=<code>` instead of a session
 *   sw_method=browser  sign in the desktop way: Discord "opens in the browser" and the game
 *                    waits; the test finishes it by writing `FAKE_BROWSER_KEY` (`fakeBrowser`)
 *   sw_blocked=1     with sw_method=browser: the first open is blocked (an installed PWA)
 *   sw_begin_fail=1  with sw_method=browser: the hub can't be reached to begin
 *   sw_ended=1       a link from an earlier visit the hub no longer honours (`stale_session`):
 *                    boot forgets it and reports `ended`
 *
 * It behaves like the contract: `run_completed` earns the finish reward (once), and the hub's
 * achievements when the run's stats qualify (`fakeAchievements`, once each), held as pending
 * while unlinked; signing in is a real page redirect that comes back with `#sw_session` or
 * `#sw_error`; linking claims what was pending. Emitted events are kept in the state's `events`
 * list so e2e can read their payloads.
 */
import type {
  BrowserSignIn,
  Grant,
  GrantMode,
  RunEventType,
  SignInResult,
  StormwatchClient,
  StormwatchSession,
} from './client';
import { STORMWATCH_GAME_ID } from './config';

export const FAKE_STATE_KEY = 'thunderclap:last-rune:sw-fake';
/**
 * The fake browser sign-in, as the "hub" sees it (JSON `FakeBrowser`). The fake writes `waiting`
 * when it begins and polls this key; e2e writes `linked` or `error` to finish it, as the player
 * would in the browser.
 */
export const FAKE_BROWSER_KEY = 'thunderclap:last-rune:sw-fake-browser';

export type FakeBrowser =
  | { status: 'waiting'; opened: number }
  | { status: 'linked' }
  | { status: 'error'; code: string };

/** The reward the fake hub hands out for finishing (title as the hub would send it). */
export const FAKE_FINISH_TITLE = 'Cloak of the Last Rune';

export interface FakeState {
  session: StormwatchSession | null;
  pending: Grant[];
  /** Grants owned by the linked account. */
  owned: Grant[];
  events: { type: RunEventType; payload: Record<string, unknown> }[];
}

export interface FakeEnv {
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  /** The page URL (search and hash are read from it). */
  href(): string;
  /** Replace the URL without reloading (clears the sign-in hash). */
  replaceUrl(url: string): void;
  /** Go to a URL and reload (the sign-in redirect). */
  navigate(url: string): void;
  /** Delay before grants come back, ms (a hub round trip). */
  readonly delayMs?: number;
  /** How often the browser sign-in looks for its outcome, ms. */
  readonly pollMs?: number;
}

const finishGrant = (claimed: boolean, at: number): Grant => ({
  grant_id: `fake-${at}`,
  game_id: STORMWATCH_GAME_ID,
  rule_id: 'lastrune.finish',
  kind: 'item',
  item_id: 'back.lastrune',
  title: FAKE_FINISH_TITLE,
  at,
  claimed,
});

/**
 * The hub's Last Rune achievements, mirrored for dev (the hub's rules decide for real:
 * stormwatch src/features/games/lastrune.ts). The same plausibility floor, so a seeded
 * finish with no strikes earns only the cloak, as it would on the hub.
 */
export function fakeAchievements(
  p: Record<string, unknown>,
): Omit<Grant, 'grant_id' | 'game_id' | 'at' | 'claimed'>[] {
  const n = (k: string) => (typeof p[k] === 'number' ? (p[k] as number) : -1);
  const ms = n('duration_ms');
  const plausible =
    p.won === true &&
    ms >= 5 * 60_000 &&
    n('machines') === 16 &&
    n('machines_solved') === 16 &&
    n('attempts') >= 16 &&
    n('breakers_tripped') >= 0 &&
    n('breakers_tripped') <= n('attempts') - 16 &&
    n('play_seconds') * 1000 <= ms + 1000 &&
    n('journal_read') <= n('journal_pages');
  if (!plausible) return [];
  const out: Omit<Grant, 'grant_id' | 'game_id' | 'at' | 'claimed'>[] = [];
  const ach = (rule_id: string, title: string) => out.push({ rule_id, kind: 'achievement', title });
  if (n('breakers_tripped') === 0) ach('steady_hands', 'Steady Hands');
  if (n('journal_pages') >= 16 && n('journal_read') === n('journal_pages')) {
    ach('archivist', 'Archivist');
    out.push({
      rule_id: 'archivist_journal',
      kind: 'item',
      item_id: 'off.lastrune.journal',
      title: 'Journal of the Last Rune',
    });
  }
  if (ms < 30 * 60_000) ach('storm_runner', 'Storm Runner');
  if (n('attempts') === 16) ach('struck_true', 'Struck True');
  return out;
}

export function createFakeClient(env: FakeEnv): StormwatchClient {
  const url = new URL(env.href());
  const q = url.searchParams;
  const delay = env.delayMs ?? 500;
  const listeners = new Set<(g: readonly Grant[], mode: GrantMode) => void>();

  const load = (): FakeState | null => {
    try {
      const raw = env.storage.getItem(FAKE_STATE_KEY);
      return raw ? (JSON.parse(raw) as FakeState) : null;
    } catch {
      return null;
    }
  };
  const store = (s: FakeState) => {
    try {
      env.storage.setItem(FAKE_STATE_KEY, JSON.stringify(s));
    } catch {
      // A fake: storage blocked just means nothing persists.
    }
  };
  let state: FakeState = load() ?? {
    session: q.get('sw_linked') ? { name: q.get('sw_name') || 'Tinker' } : null,
    pending: q.get('sw_pending') ? [finishGrant(false, Date.now())] : [],
    owned: [],
    events: [],
  };
  store(state);

  const tell = (grants: Grant[], mode: GrantMode) => {
    if (grants.length === 0) return;
    setTimeout(() => {
      for (const fn of listeners) fn(grants, mode);
    }, delay);
  };
  /** The hub linked this player: what was pending moves to the account. */
  const linkNow = (): SignInResult => {
    const session = { name: q.get('sw_name') || 'Tinker' };
    const claimed = state.pending.map((g) => ({ ...g, claimed: true }));
    state = { ...state, session, pending: [], owned: [...state.owned, ...claimed] };
    store(state);
    tell(claimed, 'catchup');
    return { status: 'linked', session };
  };

  const readBrowser = (): FakeBrowser | null => {
    try {
      const raw = env.storage.getItem(FAKE_BROWSER_KEY);
      return raw ? (JSON.parse(raw) as FakeBrowser) : null;
    } catch {
      return null;
    }
  };
  const writeBrowser = (b: FakeBrowser | null) => {
    try {
      if (b) env.storage.setItem(FAKE_BROWSER_KEY, JSON.stringify(b));
      else env.storage.removeItem(FAKE_BROWSER_KEY);
    } catch {
      // A fake.
    }
  };

  /** A browser sign-in that finishes when the "hub" (the test) writes its outcome. */
  const browserSignIn = (): BrowserSignIn => {
    let opens = 0;
    let finish!: (r: SignInResult) => void;
    const result = new Promise<SignInResult>((r) => {
      finish = r;
    });
    const done = (r: SignInResult) => {
      clearInterval(timer);
      writeBrowser(null);
      finish(r);
    };
    const timer = setInterval(() => {
      const b = readBrowser();
      if (b?.status === 'linked') done(linkNow());
      else if (b?.status === 'error') done({ status: 'error', code: b.code });
    }, env.pollMs ?? 250);
    return {
      open() {
        opens += 1;
        if (q.get('sw_blocked') && opens === 1) return 'blocked';
        const b = readBrowser();
        writeBrowser({ status: 'waiting', opened: (b?.status === 'waiting' ? b.opened : 0) + 1 });
        return 'opened';
      },
      wait: () => result,
      cancel: () => done({ status: 'error', code: 'cancelled' }),
      // `sw_closes_browser=1`: the iOS app, whose in-app browser closes by itself.
      closesBrowser: q.get('sw_closes_browser') === '1',
    };
  };

  const has = (rule: string) => [...state.pending, ...state.owned].some((g) => g.rule_id === rule);

  return {
    enabled: true,
    emit(type, payload) {
      state.events.push({ type, payload });
      if (type === 'lastrune.run_completed') {
        const at = Date.now();
        const claimed = !!state.session;
        const earned: Grant[] = [];
        if (!has('lastrune.finish')) earned.push(finishGrant(claimed, at));
        for (const a of fakeAchievements(payload)) {
          if (!has(a.rule_id)) {
            earned.push({
              ...a,
              grant_id: `fake-${a.rule_id}-${at}`,
              game_id: STORMWATCH_GAME_ID,
              at,
              claimed,
            });
          }
        }
        if (claimed) state.owned.push(...earned);
        else state.pending.push(...earned);
        tell(earned, 'live');
      }
      store(state);
    },
    signInMethod: () => (q.get('sw_method') === 'browser' ? 'browser' : 'redirect'),
    async beginBrowserSignIn() {
      await new Promise((r) => setTimeout(r, Math.min(delay, 200)));
      if (q.get('sw_begin_fail')) throw new Error('fake: hub unreachable');
      writeBrowser({ status: 'waiting', opened: 0 });
      return browserSignIn();
    },
    resumeBrowserSignIn: () => (readBrowser()?.status === 'waiting' ? browserSignIn() : null),
    signIn() {
      const back = new URL(env.href());
      const fail = q.get('sw_fail');
      back.hash = fail ? `sw_error=${encodeURIComponent(fail)}` : 'sw_session=fake-session';
      env.navigate(back.toString());
    },
    async completeSignIn(): Promise<SignInResult> {
      const now = new URL(env.href());
      const hash = new URLSearchParams(now.hash.replace(/^#/, ''));
      const token = hash.get('sw_session');
      const error = hash.get('sw_error');
      if (!token && !error) {
        if (!state.session || !q.get('sw_ended')) return { status: 'none' };
        state = { ...state, session: null };
        store(state);
        return { status: 'ended' };
      }
      now.hash = '';
      env.replaceUrl(now.toString());
      if (error) return { status: 'error', code: error };
      return linkNow();
    },
    session: () => state.session,
    pending: async () => (state.session ? [] : [...state.pending]),
    onGrants(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async unlink() {
      state = { ...state, session: null };
      store(state);
    },
  };
}
