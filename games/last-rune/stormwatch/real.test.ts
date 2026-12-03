import { MemoryStorage } from '@thunderclap-engine/engine/save';
import type { Grant } from '@thunderclap-engine/stormwatch';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GrantMode } from './client';
import { CLAIM_KEY, createRealClient, NAME_KEY } from './real';

const HUB = 'https://hub.test';
const START = 1_800_000_000_000;

/** A session token as the hub mints it: base64url(json claims) + "." + signature. */
function token(exp = START / 1000 + 3600): string {
  const json = JSON.stringify({ acc: 'acc-1', pid: 'p', gid: 'lastrune', exp });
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

function fakePage(hash = '') {
  const page = {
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

function setup(route: Route, opts: { hash?: string; storage?: MemoryStorage } = {}) {
  const hub = fakeHub(route);
  const storage = opts.storage ?? new MemoryStorage();
  const page = fakePage(opts.hash);
  const client = createRealClient({
    hubUrl: HUB,
    fetch: hub.fetch,
    storage,
    page,
    win: null,
    liveDelayMs: 100,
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
    const to = new URL(page.location.assign.mock.calls[0]![0] as string);
    expect(to.origin + to.pathname).toBe(`${HUB}/v1/link/discord/start`);
    expect(to.searchParams.get('game_id')).toBe('lastrune');
    expect(to.searchParams.get('return_to')).toBe('https://game.test/play/');
  });

  it('the sign-in return: clears the hash, names the account, announces what linking claimed', async () => {
    const storage = new MemoryStorage();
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
      { hash: `sw_session=${token()}`, storage },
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
    const { client } = setup(
      () => {
        throw new TypeError('offline');
      },
      { hash: `sw_session=${token()}` },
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

  it('a stale session from an earlier visit is dropped on boot (me() answers 401)', async () => {
    const storage = new MemoryStorage();
    storage.setItem('thunderclap:stormwatch:session', token());
    storage.setItem(NAME_KEY, 'Tinker');
    const { client } = setup(() => json(401, { error: 'stale_session' }), { storage });
    expect(client.session()).toEqual({ name: 'Tinker' });
    expect(await client.completeSignIn()).toEqual({ status: 'none' });
    expect(client.session()).toBeNull();
  });

  it('unlink: a refused session counts as unlinked; an unreachable hub keeps the link and rejects', async () => {
    const storage = new MemoryStorage();
    storage.setItem('thunderclap:stormwatch:session', token());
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
});
