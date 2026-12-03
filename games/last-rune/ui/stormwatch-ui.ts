/**
 * Stormwatch linking UI (D-055): the "Link Discord" action on the end card and in Settings,
 * the reward toast, the quiet "a reward is waiting" note, and the sign-in round trip.
 *
 * Quiet by design (D-027): nothing appears unless a hub is configured (`client.enabled`);
 * nothing asks twice in a session; signing in is always the player's click, behind a short
 * "you'll come straight back" confirm; and during the ending no toast covers the scene: rewards
 * land on the end card instead.
 */
import { button, h, type Overlay } from '@thunderclap-engine/engine/ui';
import { rewardsLine, SW_COPY } from '../content/stormwatch';
import type { Grant, StormwatchClient } from '../stormwatch';

export interface StormwatchUiDeps {
  readonly client: StormwatchClient;
  readonly ui: Overlay;
  /** Flushes the save before sign-in leaves the page. */
  readonly flush: () => void;
  /** The flow state (`title`, `ending`, …): no toasts over the ending. */
  readonly scene: () => string;
}

export interface StormwatchUi {
  /** A hub is configured: show the controls. */
  readonly enabled: boolean;
  /** On boot: finish a sign-in that just came back, then say if a reward is waiting. */
  boot(): Promise<void>;
  /** "Link Discord": a short confirm, then the sign-in redirect. */
  link(): void;
  /** The end card's Stormwatch line (null when disabled). Updates itself. */
  endCard(): HTMLElement | null;
  /** Settings' Discord section (null when disabled). Updates itself. */
  settingsSection(): HTMLElement | null;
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

export function createStormwatchUi(deps: StormwatchUiDeps): StormwatchUi {
  const { client, ui } = deps;
  /** Grants that came back this session, newest last. */
  const received: Grant[] = [];
  let waiting: readonly Grant[] = [];
  let noted = false;
  /** Live views (end card, settings) re-render on any change. */
  const views = new Set<() => void>();
  const refresh = () => {
    for (const fn of [...views]) fn();
  };

  /** Every Stormwatch toast carries `.lr-sw-toast` (compact on phones, ui/chrome-styles.ts). */
  const toast = (text: string, tone: 'info' | 'success' | 'warn', duration: number) =>
    ui.toasts.show(h('span', { class: 'lr-sw-toast' }, text), { tone, duration });

  const linkButton = (cls = '') =>
    button(SW_COPY.link, () => link(), {
      className: `lr-sw-link${cls ? ` ${cls}` : ''}`,
    });

  /** The calm note for an unlinked player with a reward waiting: once a session, never over the ending. */
  const note = () => {
    if (noted || client.session() || waiting.length === 0 || deps.scene() === 'ending') return;
    noted = true;
    const go = button(SW_COPY.link, () => link(), { className: 'lr-sw-toast-link' });
    ui.toasts.show(h('span', { class: 'lr-sw-toast' }, h('span', null, SW_COPY.waitingNote), go), {
      tone: 'info',
      duration: 10_000,
    });
  };

  client.onGrants((all) => {
    const grants = shown(all);
    if (grants.length === 0) return;
    received.push(...grants);
    const unclaimed = grants.filter((g) => !g.claimed);
    if (unclaimed.length) waiting = [...waiting, ...unclaimed];
    refresh();
    if (deps.scene() === 'ending') return;
    const claimed = grants.filter((g) => g.claimed);
    if (claimed.length > TOAST_EACH_MAX) {
      toast(rewardsLine(summarise(claimed), false) ?? '', 'success', 8000);
    } else {
      for (const g of claimed) {
        toast(
          g.kind === 'item' ? SW_COPY.added(g.title) : SW_COPY.achievement(g.title),
          'success',
          7000,
        );
      }
    }
    if (unclaimed.length) note();
  });

  function link(): void {
    const go = button(
      SW_COPY.confirmGo,
      () => {
        handle.close('programmatic');
        deps.flush();
        client.signIn();
      },
      { variant: 'primary', className: 'lr-sw-go' },
    );
    const no = button(SW_COPY.cancel, () => handle.close('programmatic'));
    const content = h(
      'div',
      { class: 'lr-confirm lr-sw-confirm' },
      h('p', null, SW_COPY.confirmBody),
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

  async function boot(): Promise<void> {
    if (!client.enabled) return;
    const r = await client.completeSignIn();
    if (r.status === 'linked') {
      waiting = [];
      toast(SW_COPY.linkedToast(r.session.name), 'success', 6000);
    } else if (r.status === 'error') {
      toast(SW_COPY.error(r.code), 'warn', 9000);
    }
    if (!client.session()) {
      try {
        waiting = shown(await client.pending());
      } catch {
        waiting = []; // a failed read is never the player's problem (D-055 rule 2)
      }
    }
    refresh();
    note();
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
              void client.unlink().then(() => {
                toast(SW_COPY.unlinkedToast, 'info', 6000);
                refresh();
              });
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
