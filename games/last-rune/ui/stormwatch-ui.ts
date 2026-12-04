/**
 * Stormwatch linking UI (D-055): the "Link Discord" action on the end card and in Settings,
 * the reward toast, the quiet "a reward is waiting" note, and the sign-in round trip.
 *
 * Quiet by design (D-027): nothing appears unless a hub is configured (`client.enabled`);
 * nothing asks twice in a session; signing in is always the player's click, behind a short
 * "you'll come straight back" confirm; and during the ending no toast covers the scene: rewards
 * land on the end card instead.
 */
import type { StorageLike } from '@thunderclap-engine/engine/save';
import { button, h, type Overlay, type ToastHandle } from '@thunderclap-engine/engine/ui';
import { rewardsLine, SW_COPY } from '../content/stormwatch';
import type { BrowserSignIn, Grant, SignInResult, StormwatchClient } from '../stormwatch';

export interface StormwatchUiDeps {
  readonly client: StormwatchClient;
  readonly ui: Overlay;
  /** Flushes the save before sign-in leaves the page. */
  readonly flush: () => void;
  /** The flow state (`title`, `ending`, …): no toasts over the ending. */
  readonly scene: () => string;
  /**
   * Where the "reward waiting" note remembers it was shown (`host.storage.open()`); null when
   * storage is blocked, and the note then shows once per page load as before.
   */
  readonly storage?: Pick<StorageLike, 'getItem' | 'setItem'> | null;
  /** Clock for the note's "again after 3 days" (tests). Default `Date.now`. */
  readonly now?: () => number;
}

export interface StormwatchUi {
  /** A hub is configured: show the controls. */
  readonly enabled: boolean;
  /** On boot: finish a sign-in that just came back, then say if a reward is waiting. */
  boot(): Promise<void>;
  /**
   * "Link Discord": a short confirm, then the sign-in: the redirect on the web, or on desktop
   * Discord in the system browser with a "finish signing in in your browser" panel (Cancel).
   */
  link(): void;
  /** The end card's Stormwatch line (null when disabled). Updates itself. */
  endCard(): HTMLElement | null;
  /** Settings' Discord section (null when disabled). Updates itself. */
  settingsSection(): HTMLElement | null;
  /**
   * The title's top-level entry (null when disabled). Signed out: a Link Discord button with one
   * line on what linking gives. Linked: a compact "Linked as X" that calls `openSettings` (the
   * Discord section, where Unlink is). Updates itself.
   */
  titleEntry(openSettings: () => void): HTMLElement | null;
}

/**
 * What the player is told about: wardrobe pieces and achievements. Game XP is quiet (it has no
 * place in the game and every run earns it), so it never toasts or fills a "waiting" line.
 */
const shown = (grants: readonly Grant[]) => grants.filter((g) => g.kind !== 'xp');

/** Grants as one line's worth of titles (see `rewardsLine`). */
export const summarise = (grants: readonly Grant[]) => ({
  items: grants.filter((g) => g.kind === 'item').map((g) => g.title),
  achievements: grants.filter((g) => g.kind === 'achievement').map((g) => g.title),
});

/** More grants than this arriving together toast as one summary line. */
const TOAST_EACH_MAX = 2;

/** Where the "reward waiting" note records what it last showed, and when. */
export const NOTE_KEY = 'thunderclap:last-rune:sw-noted';
/** The same waiting rewards are mentioned again after this long. */
export const NOTE_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;

/** What the note last told the player: the waiting grant ids, and when (Unix ms). */
export interface NoteSeen {
  readonly ids: readonly string[];
  readonly at: number;
}

/**
 * Whether the "reward waiting" note is due: never shown, something new is waiting since, or
 * the last showing was at least `NOTE_AGAIN_MS` ago. Pure.
 */
export function noteDue(seen: NoteSeen | null, ids: readonly string[], now: number): boolean {
  if (!seen) return true;
  const known = new Set(seen.ids);
  if (ids.some((id) => !known.has(id))) return true;
  return now - seen.at >= NOTE_AGAIN_MS;
}

/** Parses a stored `NoteSeen`; anything malformed counts as never shown. */
export function parseNoteSeen(raw: string | null): NoteSeen | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<NoteSeen>;
    if (!Array.isArray(v.ids) || typeof v.at !== 'number') return null;
    return { ids: v.ids.filter((x): x is string => typeof x === 'string'), at: v.at };
  } catch {
    return null;
  }
}

export function createStormwatchUi(deps: StormwatchUiDeps): StormwatchUi {
  const { client, ui } = deps;
  const storage = deps.storage ?? null;
  const now = deps.now ?? Date.now;
  /** Grants that came back this session, newest last. */
  const received: Grant[] = [];
  let waiting: readonly Grant[] = [];
  let noted = false;
  /** True while `completeSignIn` runs: a claim then belongs to the linked toast. */
  let linking = false;
  const pendingLinkClaims: Grant[] = [];
  /** Live views (end card, settings) re-render on any change. */
  const views = new Set<() => void>();
  const refresh = () => {
    for (const fn of [...views]) fn();
  };

  /** Every Stormwatch toast carries `.lr-sw-toast` (compact on phones, ui/chrome-styles.ts). */
  const toast = (text: string, tone: 'info' | 'success' | 'warn', duration: number) =>
    ui.toasts.show(h('span', { class: 'lr-sw-toast' }, text), { tone, duration });

  const rewardText = (g: Grant) =>
    g.kind === 'item' ? SW_COPY.added(g.title) : SW_COPY.achievement(g.title);

  const linkButton = (cls = '') =>
    button(SW_COPY.link, () => link(), {
      className: `lr-sw-link${cls ? ` ${cls}` : ''}`,
    });

  /** The linked toast while it is up, so a claim that follows can join it (one toast, not two). */
  let linkedToast: { name: string | null; handle: ToastHandle | null; claimed: Grant[] } | null =
    null;

  /** "Discord linked as X." plus what the link claimed, as one toast. */
  const showLinked = () => {
    if (!linkedToast) return;
    linkedToast.handle?.dismiss();
    const got = rewardsLine(summarise(linkedToast.claimed), false);
    const text = SW_COPY.linkedToast(linkedToast.name) + (got ? ` ${got}` : '');
    linkedToast.handle = toast(text, 'success', got ? 8000 : 6000);
  };

  const readSeen = (): NoteSeen | null => {
    try {
      return parseNoteSeen(storage?.getItem(NOTE_KEY) ?? null);
    } catch {
      return null;
    }
  };

  /**
   * The calm note for an unlinked player with a reward waiting: never over the ending, once a
   * session, and across visits only when something new is waiting or every `NOTE_AGAIN_MS`.
   */
  const note = () => {
    if (noted || client.session() || waiting.length === 0 || deps.scene() === 'ending') return;
    const ids = waiting.map((g) => g.grant_id);
    if (!noteDue(readSeen(), ids, now())) return;
    noted = true;
    try {
      storage?.setItem(NOTE_KEY, JSON.stringify({ ids, at: now() } satisfies NoteSeen));
    } catch {
      // Storage full or blocked: the note may show again next visit, which is harmless.
    }
    const go = button(SW_COPY.link, () => link(), { className: 'lr-sw-toast-link' });
    ui.toasts.show(h('span', { class: 'lr-sw-toast' }, h('span', null, SW_COPY.waitingNote), go), {
      tone: 'info',
      duration: 10_000,
    });
  };

  client.onGrants((all, mode) => {
    const grants = shown(all);
    if (grants.length === 0) return;
    received.push(...grants);
    const unclaimed = grants.filter((g) => !g.claimed);
    if (unclaimed.length) waiting = [...waiting, ...unclaimed];
    refresh();
    if (deps.scene() === 'ending') return;
    const claimed = grants.filter((g) => g.claimed);
    // Claimed by the sign-in that just came back: said in the linked toast, not a second one.
    if (claimed.length && linking) {
      pendingLinkClaims.push(...claimed);
    } else if (claimed.length && linkedToast?.handle?.element.isConnected) {
      linkedToast.claimed.push(...claimed);
      showLinked();
    } else if (claimed.length > TOAST_EACH_MAX || (mode === 'catchup' && claimed.length > 1)) {
      // A backlog (time offline, another tab) is one line, not a stack of toasts.
      toast(rewardsLine(summarise(claimed), false) ?? '', 'success', 8000);
    } else {
      for (const g of claimed) toast(rewardText(g), 'success', 7000);
    }
    if (unclaimed.length) note();
  });

  function link(): void {
    const browser = client.signInMethod() === 'browser';
    const go = button(
      browser ? SW_COPY.confirmGoBrowser : SW_COPY.confirmGo,
      () => {
        handle.close('programmatic');
        deps.flush();
        if (browser) linkInBrowser();
        else client.signIn();
      },
      { variant: 'primary', className: 'lr-sw-go' },
    );
    const no = button(SW_COPY.cancel, () => handle.close('programmatic'));
    const content = h(
      'div',
      { class: 'lr-confirm lr-sw-confirm' },
      h('p', null, browser ? SW_COPY.confirmBodyBrowser : SW_COPY.confirmBody),
      h('div', { class: 'lr-row' }, no, go),
    );
    const handle = ui.stack.push({
      content,
      title: SW_COPY.confirmTitle,
      modal: true,
      dismissible: true,
      initialFocus: go,
    });
  }

  /** What a finished sign-in says: the linked toast (with what it claimed), or why not. */
  function announce(r: SignInResult, quietCancel = false): void {
    if (r.status === 'linked') {
      waiting = [];
      linkedToast = { name: r.session.name, handle: null, claimed: pendingLinkClaims.splice(0) };
      showLinked();
    } else if (r.status === 'ended') {
      toast(SW_COPY.endedToast, 'info', 8000);
    } else if (r.status === 'error' && !(quietCancel && r.code === 'cancelled')) {
      toast(SW_COPY.error(r.code), 'warn', 9000);
    }
    refresh();
  }

  /**
   * The browser sign-in's panel: "Opening your browser…", then "Finish signing in in your
   * browser…" with Cancel until the hub says it is done. Closing it any way cancels the sign-in.
   * `resumed`: a sign-in begun before the game was closed (no new browser window).
   */
  function waitPanel(resumed?: BrowserSignIn): {
    readonly closed: () => boolean;
    attach(b: BrowserSignIn): void;
    fail(): void;
  } {
    let signIn: BrowserSignIn | null = null;
    let closed = false;
    let settled = false;
    const title = h('p', { class: 'lr-sw-wait-title' }, SW_COPY.waitStarting);
    const hint = h('p', { class: 'lr-sw-wait-hint' }, SW_COPY.waitHint);
    hint.hidden = true;
    const closeLine = h('p', { class: 'lr-sw-wait-close' }, SW_COPY.waitClose);
    closeLine.hidden = true;
    const cancel = button(SW_COPY.cancel, () => handle.close('programmatic'), {
      className: 'lr-sw-wait-cancel',
    });
    const row = h('div', { class: 'lr-row' }, cancel);
    const content = h(
      'div',
      { class: 'lr-confirm lr-sw-wait', role: 'status', 'aria-live': 'polite' },
      h('div', { class: 'lr-sw-wait-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      title,
      hint,
      closeLine,
      row,
    );
    const handle = ui.stack.push({
      content,
      title: SW_COPY.confirmTitle,
      modal: true,
      dismissible: true,
      initialFocus: cancel,
      onClose: () => {
        closed = true;
        if (!settled) signIn?.cancel();
      },
    });
    const waitingNow = () => {
      title.textContent = SW_COPY.waitTitle;
      hint.textContent = SW_COPY.waitHint;
      hint.hidden = false;
      // A browser that can't close by itself: say how to get back once Discord is done.
      closeLine.hidden = !signIn || signIn.closesBrowser;
      content.dataset.state = 'waiting';
    };
    const attach = (b: BrowserSignIn) => {
      signIn = b;
      if (closed) {
        b.cancel();
        return;
      }
      void b.wait().then((r) => {
        settled = true;
        if (!closed) handle.close('programmatic');
        announce(r, true);
      });
      if (resumed) return waitingNow();
      if (b.open() === 'opened') return waitingNow();
      // Blocked (a web page outside the tap): the player opens it from this panel.
      title.textContent = SW_COPY.waitTitle;
      hint.textContent = SW_COPY.waitBlocked;
      hint.hidden = false;
      content.dataset.state = 'blocked';
      const open = button(
        SW_COPY.waitOpen,
        () => {
          if (b.open() === 'opened') {
            open.remove();
            waitingNow();
          }
        },
        { variant: 'primary', className: 'lr-sw-wait-open' },
      );
      row.append(open);
      open.focus();
    };
    if (resumed) attach(resumed);
    return {
      closed: () => closed,
      attach,
      fail() {
        settled = true;
        if (!closed) handle.close('programmatic');
      },
    };
  }

  function linkInBrowser(): void {
    const panel = waitPanel();
    client.beginBrowserSignIn().then(
      (b) => panel.attach(b),
      () => {
        // Cancelled before the hub answered: nothing to say. Otherwise the hub couldn't start it.
        if (panel.closed()) return;
        panel.fail();
        toast(SW_COPY.error('unreachable'), 'warn', 9000);
      },
    );
  }

  async function boot(): Promise<void> {
    if (!client.enabled) return;
    linking = true;
    const r = await client.completeSignIn().finally(() => {
      linking = false;
    });
    announce(r);
    // Claims that arrived during the sign-in with no link to join (rare) toast on their own.
    if (pendingLinkClaims.length) {
      for (const g of pendingLinkClaims.splice(0)) toast(rewardText(g), 'success', 7000);
    }
    if (!client.session()) {
      try {
        waiting = shown(await client.pending());
      } catch {
        waiting = []; // a failed read is never the player's problem (D-055 rule 2)
      }
    }
    refresh();
    // Desktop: a browser sign-in was under way when the game closed. Keep waiting for it.
    const resumed = client.resumeBrowserSignIn();
    if (resumed) {
      waitPanel(resumed);
      return;
    }
    // The player just declined or failed sign-in: don't ask again in the same breath.
    if (r.status !== 'error') note();
  }

  /** A view that rebuilds its body on every change while it is in the page. */
  const live = (root: HTMLElement, render: () => (HTMLElement | null)[]): HTMLElement => {
    const draw = () => {
      if (!root.isConnected && root.dataset.drawn) {
        views.delete(draw);
        return;
      }
      root.dataset.drawn = '';
      root.replaceChildren(...render().filter((x): x is HTMLElement => !!x));
    };
    views.add(draw);
    draw();
    return root;
  };

  return {
    enabled: client.enabled,
    boot,
    link,
    endCard() {
      if (!client.enabled) return null;
      const root = h('div', { class: 'lr-end-sw', role: 'status' });
      return live(root, () => {
        const s = client.session();
        if (s) {
          const got = rewardsLine(summarise(received.filter((g) => g.claimed)), false);
          return [
            h(
              'p',
              { class: 'lr-end-sw-text', dataset: got ? { reward: '' } : {} },
              got ?? SW_COPY.linkedAs(s.name),
            ),
          ];
        }
        const w = rewardsLine(summarise(waiting), true);
        return [
          h(
            'p',
            { class: 'lr-end-sw-text', dataset: w ? { reward: '' } : {} },
            w ?? SW_COPY.endPitch,
          ),
          linkButton('lr-end-sw-link'),
        ];
      });
    },
    titleEntry(openSettings) {
      if (!client.enabled) return null;
      const root = h('div', { class: 'lr-title-sw' });
      return live(root, () => {
        const s = client.session();
        root.toggleAttribute('data-linked', !!s);
        if (s) {
          return [
            h(
              'button',
              {
                type: 'button',
                class: 'lr-stone-button lr-title-sw-linked',
                dataset: { action: 'discord' },
                'aria-label': `${SW_COPY.titleLinked(s.name)}. Discord settings`,
                on: { click: () => openSettings() },
              },
              h('span', { class: 'lr-title-sw-tick', 'aria-hidden': 'true' }, '✓'),
              h('span', null, SW_COPY.titleLinked(s.name)),
            ),
          ];
        }
        return [
          h(
            'button',
            {
              type: 'button',
              class: 'lr-stone-button lr-sw-link lr-title-sw-link',
              dataset: { action: 'link-discord' },
              'aria-label': SW_COPY.link,
              'aria-description': SW_COPY.titleWhy,
              on: { click: () => link() },
            },
            h('span', { class: 'lr-title-sw-name' }, SW_COPY.link),
            h('span', { class: 'lr-title-sw-why' }, SW_COPY.titleWhy),
          ),
        ];
      });
    },
    settingsSection() {
      if (!client.enabled) return null;
      const root = h('section', { class: 'lr-sw-settings' });
      return live(root, () => {
        const s = client.session();
        const head = h('h3', null, SW_COPY.heading);
        if (s) {
          const unlink = button(
            SW_COPY.unlink,
            () => {
              void client.unlink().then(
                () => {
                  toast(SW_COPY.unlinkedToast, 'info', 6000);
                  refresh();
                },
                () => toast(SW_COPY.unlinkError, 'warn', 7000),
              );
            },
            { className: 'lr-sw-unlink' },
          );
          return [
            head,
            h(
              'div',
              { class: 'lr-sw-row' },
              h('p', { class: 'lr-note lr-sw-status' }, SW_COPY.linkedAs(s.name)),
              unlink,
            ),
            h('p', { class: 'lr-note lr-sw-unlink-note' }, SW_COPY.unlinkNote),
          ];
        }
        const w = rewardsLine(summarise(waiting), true);
        return [
          head,
          h('p', { class: 'lr-note lr-sw-status' }, SW_COPY.pitch),
          w ? h('p', { class: 'lr-note lr-sw-waiting' }, w) : null,
          h('div', { class: 'lr-sw-row' }, linkButton()),
        ];
      });
    },
  };
}
