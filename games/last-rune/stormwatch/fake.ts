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
 *
 * It behaves like the contract: `run_completed` earns the finish reward (once), held as pending
 * while unlinked; signing in is a real page redirect that comes back with `#sw_session` or
 * `#sw_error`; linking claims what was pending. Emitted events are kept in the state's `events`
 * list so e2e can read their payloads.
 */
import type {
  Grant,
  RunEventType,
  SignInResult,
  StormwatchClient,
  StormwatchSession,
} from './client';
import { STORMWATCH_GAME_ID } from './config';

export const FAKE_STATE_KEY = 'thunderclap:last-rune:sw-fake';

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
  readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** The page URL (search and hash are read from it). */
  href(): string;
  /** Replace the URL without reloading (clears the sign-in hash). */
  replaceUrl(url: string): void;
  /** Go to a URL and reload (the sign-in redirect). */
  navigate(url: string): void;
  /** Delay before grants come back, ms (a hub round trip). */
  readonly delayMs?: number;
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

export function createFakeClient(env: FakeEnv): StormwatchClient {
  const url = new URL(env.href());
  const q = url.searchParams;
  const delay = env.delayMs ?? 500;
  const listeners = new Set<(g: readonly Grant[]) => void>();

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

  const tell = (grants: Grant[]) => {
    if (grants.length === 0) return;
    setTimeout(() => {
      for (const fn of listeners) fn(grants);
    }, delay);
  };
  const hasFinish = () =>
    [...state.pending, ...state.owned].some((g) => g.rule_id === 'lastrune.finish');

  return {
    enabled: true,
    emit(type, payload) {
      state.events.push({ type, payload });
      if (type === 'lastrune.run_completed' && !hasFinish()) {
        const g = finishGrant(!!state.session, Date.now());
        if (state.session) state.owned.push(g);
        else state.pending.push(g);
        tell([g]);
      }
      store(state);
    },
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
      if (!token && !error) return { status: 'none' };
      now.hash = '';
      env.replaceUrl(now.toString());
      if (error) return { status: 'error', code: error };
      const session = { name: q.get('sw_name') || 'Tinker' };
      const claimed = state.pending.map((g) => ({ ...g, claimed: true }));
      state = { ...state, session, pending: [], owned: [...state.owned, ...claimed] };
      store(state);
      tell(claimed);
      return { status: 'linked', session };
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
