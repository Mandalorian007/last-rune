import { loadPlayerIdentity } from '@thunderclap-engine/engine/events';
import type { Host } from '@thunderclap-engine/engine/host';
import { MemoryStorage } from '@thunderclap-engine/engine/save';
import type { Grant } from '@thunderclap-engine/engine/stormwatch';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GrantMode } from './client';
import { CLAIM_KEY, createRealClient, NAME_KEY } from './real';

const HUB = 'https://hub.test';
const START = 1_800_000_000_000;

/** The device's player id in `storage` (created there if new, as the client would). */
const playerIn = (storage: MemoryStorage) => loadPlayerIdentity({ storage }).playerId;

/**
 * A session token as the hub mints it: base64url(json claims) + "." + signature. `pid` is the
 * player it was signed for; the client refuses one that isn't this device's.
 */
function token(pid: string, exp = START / 1000 + 3600): string {
  const json = JSON.stringify({ acc: 'acc-1', pid, gid: 'lastrune', exp });
  const b64 = btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64}.sig`;
}

const grant = (over: Partial<Grant> = {}): Grant => ({
  grant_id: 'g-cloak',
  game_id: 'lastrune',
  rule_id: 'lastrune.finish',
  kind: 'item',
  item_id: 'back.lastrune',
  title: 'Cloak of the Last Rune',
  at: START,
  claimed: true,
  ...over,
});

interface Call {
  readonly method: string;
  readonly path: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

type Route = (call: Call) => Response | Promise<Response>;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** A hub stand-in: records every call; `route` answers (throwing = no answer, like offline). */
function fakeHub(route: Route) {
  const calls: Call[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname + url.search,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return route(call);
  };
  return { calls, fetch };
}

/** Accepts every event and grants `grants` for the batch. */
const acceptAll =
  (grants: Grant[] = []): Route =>
  (call) => {
    const events = (call.body as { events: { event_id: string }[] }).events;
    return json(200, {
      results: events.map((e) => ({ event_id: e.event_id, status: 'accepted' })),
      grants,
    });
  };

/** A hidden form the sign-in builds and submits (engine 2.2: a top-level POST, not a redirect). */
interface FakeEl {
  tag: string;
  method?: string;
  action?: string;
  type?: string;
  name?: string;
  value?: string;
  style: Record<string, string>;
  children: FakeEl[];
  append(child: FakeEl): void;
  submit(): void;
}

function fakeDocument() {
  const submitted: FakeEl[] = [];
  const el = (tag: string): FakeEl => ({
    tag,
    style: {},
    children: [],
    append(child) {
      this.children.push(child);
    },
    submit() {
      submitted.push(this);
    },
  });
  return { submitted, body: el('body'), createElement: el };
}

function fakePage(hash = '') {
  const page = {
    document: fakeDocument(),
    location: {
      href: `https://game.test/play/${hash ? `#${hash}` : ''}`,
      hash: hash ? `#${hash}` : '',
      assign: vi.fn(),
    },
    history: {
      state: null,
      replaceState: vi.fn((_s: unknown, _t: string, url: string) => {
        page.location.href = url;
        page.location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
      }),
    },
  };
  return page;
}

function setup(
  route: Route,
  opts: { hash?: string; storage?: MemoryStorage; host?: Partial<Host> } = {},
) {
  const hub = fakeHub(route);
  const storage = opts.storage ?? new MemoryStorage();
  const page = fakePage(opts.hash);
  const client = createRealClient({
    hubUrl: HUB,
    fetch: hub.fetch,
    storage,
    // The fake document is only the parts the sign-in form touches.
    page: page as unknown as NonNullable<Parameters<typeof createRealClient>[0]['page']>,
    win: null,
    liveDelayMs: 100,
    pollMs: 1000,
    ...(opts.host
      ? { host: { storage: { kind: 'test', open: () => storage }, ...opts.host } }
      : {}),
  });
  const got: { grants: readonly Grant[]; mode: GrantMode }[] = [];
  client.onGrants((grants, mode) => got.push({ grants, mode }));
  return { client, hub, storage, page, got };
}

const eventCalls = (calls: Call[]) => calls.filter((c) => c.path === '/v1/events');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('real Stormwatch client', () => {
  it('makes no request until something happens (empty outbox, no sign-in hash)', async () => {
    const { client, hub } = setup(acceptAll());
    await vi.advanceTimersByTimeAsync(10_000);
    expect(client.enabled).toBe(true);
    expect(client.session()).toBeNull();
    expect(hub.calls).toEqual([]);
  });

  it('sends a run event and hands its grants on as live', async () => {
    const cloak = grant();
    const { client, hub, got } = setup(acceptAll([cloak]));
    client.emit('lastrune.run_completed', { won: true, duration_ms: 90_000 });
    await vi.advanceTimersByTimeAsync(200);
    const sent = eventCalls(hub.calls);
    expect(sent).toHaveLength(1);
    const body = sent[0]!.body as { events: Record<string, unknown>[] };
    expect(body.events[0]).toMatchObject({
      game_id: 'lastrune',
      type: 'lastrune.run_completed',
      payload: { won: true, duration_ms: 90_000 },
    });
    expect(JSON.stringify(body)).not.toContain(client.events.identity.playerKey);
    // The key rides in a header the hub checks (403 bad_player_key otherwise).
    expect(sent[0]!.headers['x-player-key']).toBe(client.events.identity.playerKey);
    expect(got).toEqual([{ grants: [cloak], mode: 'live' }]);
    expect(client.events.pending).toBe(0);
  });

  it('keeps the event while offline, never throws, and sends it once back online', async () => {
    let online = false;
    const { client, hub, got } = setup((call) => {
      if (!online) throw new TypeError('Failed to fetch');
      return acceptAll([grant()])(call);
    });
    expect(() => client.emit('lastrune.run_started', { machines: 16 })).not.toThrow();
    await vi.advanceTimersByTimeAsync(200);
    expect(eventCalls(hub.calls)).toHaveLength(1);
    expect(client.events.pending).toBe(1);
    expect(got).toEqual([]);
    online = true;
    await client.events.flush();
    expect(client.events.pending).toBe(0);
    expect(client.events.deadLetters()).toEqual([]);
    expect(got).toHaveLength(1);
  });

  it('backs off on 429 for at least Retry-After, then delivers', async () => {
    let busy = true;
    const { client, hub } = setup((call) =>
      busy ? json(429, { error: 'rate_limited' }, { 'retry-after': '30' }) : acceptAll()(call),
    );
    client.emit('lastrune.run_started', { machines: 16 });
    await vi.advanceTimersByTimeAsync(200);
    expect(eventCalls(hub.calls)).toHaveLength(1);
    busy = false;
    await vi.advanceTimersByTimeAsync(29_000);
    expect(eventCalls(hub.calls)).toHaveLength(1); // still waiting out Retry-After
    await vi.advanceTimersByTimeAsync(2_000);
    expect(eventCalls(hub.calls)).toHaveLength(2);
    expect(client.events.pending).toBe(0);
    expect(client.events.deadLetters()).toEqual([]);
  });

  it('a backlog from an earlier page comes back as one catch-up batch', async () => {
    const storage = new MemoryStorage();
    // Page 1: offline the whole time; two runs queue up.
    const first = setup(
      () => {
        throw new TypeError('offline');
      },
      { storage },
    );
    first.client.emit('lastrune.run_started', { machines: 16 });
    first.client.emit('lastrune.run_completed', { won: true });
    await vi.advanceTimersByTimeAsync(200);
    first.client.events.dispose();
    expect(first.client.events.pending).toBe(2);
    // Page 2: online; the outbox drains at start.
    const grants = [
      grant(),
      grant({ grant_id: 'g-xp', kind: 'xp', amount: 50, title: 'Run completed' }),
    ];
    const second = setup(acceptAll(grants), { storage });
    await vi.advanceTimersByTimeAsync(0);
    const sent = eventCalls(second.hub.calls);
    expect(sent).toHaveLength(1);
    expect((sent[0]!.body as { events: unknown[] }).events).toHaveLength(2);
    expect(second.got).toEqual([{ grants, mode: 'catchup' }]);
  });

  it('pending() reads the waiting grants with the player key, and signIn remembers them', async () => {
    const waiting = grant({ claimed: false });
    const { client, hub, page, storage } = setup((call) =>
      call.path.endsWith('/pending') ? json(200, { grants: [waiting] }) : json(404, {}),
    );
    expect(await client.pending()).toEqual([waiting]);
    const read = hub.calls[0]!;
    expect(read.path).toBe(`/v1/players/${client.events.identity.playerId}/pending`);
    expect(read.headers['x-player-key']).toBe(client.events.identity.playerKey);

    client.signIn();
    expect(storage.getItem(CLAIM_KEY)).toBe(JSON.stringify(['g-cloak']));
    const [form] = page.document.submitted;
    expect(form?.method).toBe('POST');
    expect(form?.action).toBe(`${HUB}/v1/link/discord/start`);
    const fields = Object.fromEntries(form!.children.map((i) => [i.name, i.value]));
    expect(fields.game_id).toBe('lastrune');
    expect(fields.player_id).toBe(client.events.identity.playerId);
    expect(fields.return_to).toBe('https://game.test/play/');
  });

  it('the sign-in return: clears the hash, names the account, announces what linking claimed', async () => {
    const storage = new MemoryStorage();
    const pid = playerIn(storage);
    storage.setItem(CLAIM_KEY, JSON.stringify(['g-cloak']));
    const cloak = grant();
    const other = grant({ grant_id: 'g-other', game_id: 'othergame', title: 'Hat' });
    const { client, page, got } = setup(
      (call) =>
        call.path === '/v1/me'
          ? json(200, {
              account: { id: 'acc-1', name: 'Tinker', avatar: null },
              member: true,
              wardrobe: [other, cloak],
              game_xp: 50,
            })
          : json(404, {}),
      { hash: `sw_session=${token(pid)}`, storage },
    );
    // The token left the address bar at construction, before boot asked.
    expect(page.location.href).toBe('https://game.test/play/');
    expect(page.history.replaceState).toHaveBeenCalledTimes(1);

    const r = await client.completeSignIn();
    expect(r).toEqual({ status: 'linked', session: { name: 'Tinker' } });
    expect(client.session()).toEqual({ name: 'Tinker' });
    expect(storage.getItem(NAME_KEY)).toBe('Tinker');
    expect(storage.getItem(CLAIM_KEY)).toBeNull();
    expect(got).toEqual([]); // after the "linked" toast, not before
    await vi.advanceTimersByTimeAsync(0);
    expect(got).toEqual([{ grants: [cloak], mode: 'catchup' }]);
    expect(await client.pending()).toEqual([]); // linked: nothing is waiting
    expect(client.completeSignIn()).toBe(client.completeSignIn()); // read once
  });

  it('the sign-in return still links when me() is unreachable (no name yet)', async () => {
    const storage = new MemoryStorage();
    const { client } = setup(
      () => {
        throw new TypeError('offline');
      },
      { hash: `sw_session=${token(playerIn(storage))}`, storage },
    );
    expect(await client.completeSignIn()).toEqual({ status: 'linked', session: { name: null } });
    expect(client.session()).toEqual({ name: null });
  });

  it('a sign-in error comes back as its code', async () => {
    const { client, page, hub } = setup(acceptAll(), { hash: 'sw_error=access_denied' });
    expect(await client.completeSignIn()).toEqual({ status: 'error', code: 'access_denied' });
    expect(page.location.hash).toBe('');
    expect(client.session()).toBeNull();
    expect(hub.calls).toEqual([]);
  });

  it('a session for another player (a crafted link) is refused as wrong_player', async () => {
    const storage = new MemoryStorage();
    const { client, page, hub } = setup(acceptAll(), {
      hash: `sw_session=${token('someone-else')}`,
      storage,
    });
    expect(page.location.hash).toBe(''); // still taken out of the address bar
    expect(await client.completeSignIn()).toEqual({ status: 'error', code: 'wrong_player' });
    expect(client.session()).toBeNull();
    expect(hub.calls).toEqual([]);
  });

  it('a stale session from an earlier visit (unlinked elsewhere) is dropped on boot and reported once', async () => {
    const storage = new MemoryStorage();
    storage.setItem('thunderclap:stormwatch:session', token(playerIn(storage)));
    storage.setItem(NAME_KEY, 'Tinker');
    const { client } = setup(() => json(401, { error: 'stale_session' }), { storage });
    expect(client.session()).toEqual({ name: 'Tinker' });
    expect(await client.completeSignIn()).toEqual({ status: 'ended' });
    expect(client.session()).toBeNull();
    expect(storage.getItem(NAME_KEY)).toBeNull();
  });

  it('a live session from an earlier visit just refreshes the name; an unreachable hub keeps it', async () => {
    const storage = new MemoryStorage();
    storage.setItem('thunderclap:stormwatch:session', token(playerIn(storage)));
    storage.setItem(NAME_KEY, 'Old name');
    let up = true;
    const me = () =>
      json(200, {
        account: { id: 'acc-1', name: 'Tinker', avatar: null },
        member: true,
        wardrobe: [],
      });
    const first = setup(
      () => {
        if (!up) throw new TypeError('offline');
        return me();
      },
      { storage },
    );
    expect(await first.client.completeSignIn()).toEqual({ status: 'none' });
    expect(first.client.session()).toEqual({ name: 'Tinker' });
    up = false;
    const second = setup(
      () => {
        throw new TypeError('offline');
      },
      { storage },
    );
    expect(await second.client.completeSignIn()).toEqual({ status: 'none' });
    expect(second.client.session()).toEqual({ name: 'Tinker' });
  });

  it('unlink: a refused session counts as unlinked; an unreachable hub keeps the link and rejects', async () => {
    const storage = new MemoryStorage();
    storage.setItem('thunderclap:stormwatch:session', token(playerIn(storage)));
    let answer: 'down' | '401' = 'down';
    const { client } = setup(
      () => {
        if (answer === 'down') throw new TypeError('offline');
        return json(401, { error: 'stale_session' });
      },
      { storage },
    );
    await expect(client.unlink()).rejects.toThrow();
    expect(client.session()).not.toBeNull();
    answer = '401';
    await expect(client.unlink()).resolves.toBeUndefined();
    expect(client.session()).toBeNull();
    expect(storage.getItem(NAME_KEY)).toBeNull();
  });

  describe('browser sign-in (desktop)', () => {
    const electron = (
      openExternal: () => 'opened' | 'blocked' = vi.fn(() => 'opened' as const),
    ) => ({
      kind: 'electron' as const,
      openExternal,
    });

    /** A hub for the browser sign-in: begin, then `pending` claims until `done`, then linked. */
    function browserHub(storage: MemoryStorage, opts: { claimError?: string } = {}) {
      const state = { done: false };
      const pid = playerIn(storage);
      const route: Route = (call) => {
        if (call.path === `/v1/players/${pid}/pending`) {
          return json(200, { grants: [grant({ claimed: false })] });
        }
        if (call.path === '/v1/link/discord/begin') {
          return json(200, {
            url: `${HUB}/v1/link/discord/go?s=abc`,
            claim: 'secret-claim',
            expires_at: START + 600_000,
          });
        }
        if (call.path === '/v1/link/claim') {
          if (opts.claimError) return json(400, { error: opts.claimError });
          if (!state.done) return json(202, { status: 'pending' });
          return json(200, {
            status: 'linked',
            session: token(pid),
            account: { id: 'acc-1', name: 'Tinker', avatar: null },
          });
        }
        if (call.path === '/v1/me') {
          return json(200, {
            account: { id: 'acc-1', name: 'Tinker', avatar: null },
            member: true,
            wardrobe: [grant()],
          });
        }
        return json(404, {});
      };
      return { state, route };
    }

    it('the desktop shell signs in through the browser; a web page keeps the redirect', () => {
      expect(setup(acceptAll()).client.signInMethod()).toBe('redirect');
      expect(setup(acceptAll(), { host: electron() }).client.signInMethod()).toBe('browser');
    });

    it('begin, open in the system browser, wait for the hub, then linked with the claimed cloak', async () => {
      const storage = new MemoryStorage();
      const hub = browserHub(storage);
      const openExternal = vi.fn(() => 'opened' as const);
      const {
        client,
        got,
        hub: calls,
      } = setup(hub.route, {
        storage,
        host: electron(openExternal),
      });
      await client.pending(); // the cloak is waiting
      const signIn = await client.beginBrowserSignIn();
      // The desktop shell can't close the system browser: the game says to close it.
      expect(signIn.closesBrowser).toBe(false);
      const begin = calls.calls.find((c) => c.path === '/v1/link/discord/begin')!;
      expect(begin.body).toMatchObject({ game_id: 'lastrune', player_id: playerIn(storage) });
      expect(signIn.open()).toBe('opened');
      expect(openExternal).toHaveBeenCalledWith(`${HUB}/v1/link/discord/go?s=abc`, {
        activation: 'pointer',
      });
      let result: unknown = null;
      void signIn.wait().then((r) => {
        result = r;
      });
      await vi.advanceTimersByTimeAsync(3000);
      expect(result).toBeNull(); // still waiting on the player
      expect(client.session()).toBeNull();
      hub.state.done = true;
      await vi.advanceTimersByTimeAsync(1500);
      expect(result).toEqual({ status: 'linked', session: { name: 'Tinker' } });
      expect(client.session()).toEqual({ name: 'Tinker' });
      await vi.advanceTimersByTimeAsync(0);
      expect(got).toEqual([{ grants: [grant()], mode: 'catchup' }]);
    });

    it('closesBrowser passes through from the package: true on a host with closeExternal (iOS app)', async () => {
      const storage = new MemoryStorage();
      const hub = browserHub(storage);
      const { client } = setup(hub.route, {
        storage,
        host: { ...electron(), kind: 'capacitor' as const, closeExternal: vi.fn() },
      });
      const signIn = await client.beginBrowserSignIn();
      expect(signIn.closesBrowser).toBe(true);
      signIn.cancel();
    });

    it('cancel stops asking and answers cancelled; nothing links', async () => {
      const storage = new MemoryStorage();
      const hub = browserHub(storage);
      const { client, hub: calls } = setup(hub.route, { storage, host: electron() });
      const signIn = await client.beginBrowserSignIn();
      signIn.open();
      const outcome = signIn.wait();
      await vi.advanceTimersByTimeAsync(1500);
      signIn.cancel();
      expect(await outcome).toEqual({ status: 'error', code: 'cancelled' });
      const asked = calls.calls.length;
      hub.state.done = true;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(calls.calls.length).toBe(asked);
      expect(client.session()).toBeNull();
      expect(client.resumeBrowserSignIn()).toBeNull();
    });

    it('a sign-in the game was closed during is picked up on the next boot', async () => {
      const storage = new MemoryStorage();
      const hub = browserHub(storage);
      const first = setup(hub.route, { storage, host: electron() });
      (await first.client.beginBrowserSignIn()).open();
      first.client.events.dispose();
      const second = setup(hub.route, { storage, host: electron() });
      const resumed = second.client.resumeBrowserSignIn();
      expect(resumed).not.toBeNull();
      hub.state.done = true;
      const r = resumed!.wait();
      await vi.advanceTimersByTimeAsync(2500);
      expect(await r).toEqual({ status: 'linked', session: { name: 'Tinker' } });
    });

    it('the hub refusing the claim comes back as its code', async () => {
      const storage = new MemoryStorage();
      const hub = browserHub(storage, { claimError: 'access_denied' });
      const { client } = setup(hub.route, { storage, host: electron() });
      const signIn = await client.beginBrowserSignIn();
      signIn.open();
      const r = signIn.wait();
      await vi.advanceTimersByTimeAsync(1500);
      expect(await r).toEqual({ status: 'error', code: 'access_denied' });
    });

    it('a blocked open says so (the UI offers a button)', async () => {
      const storage = new MemoryStorage();
      const hub = browserHub(storage);
      const { client } = setup(hub.route, {
        storage,
        host: electron(vi.fn(() => 'blocked' as const)),
      });
      const signIn = await client.beginBrowserSignIn();
      expect(signIn.open()).toBe('blocked');
      signIn.cancel();
    });

    it('begin rejects when the hub is unreachable', async () => {
      const { client } = setup(
        () => {
          throw new TypeError('offline');
        },
        { host: electron() },
      );
      await expect(client.beginBrowserSignIn()).rejects.toThrow();
    });
  });
});
