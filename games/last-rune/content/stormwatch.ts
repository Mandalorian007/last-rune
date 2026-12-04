/**
 * On-screen words for Stormwatch linking (D-055). UI text, not lore: nothing here is FUSE's,
 * and Discord stays out of the story (D-005, D-032). Plain and short; the player can always
 * ignore it.
 */
export const SW_COPY = {
  link: 'Link Discord',
  unlink: 'Unlink',
  heading: 'Discord',
  /** Settings, signed out. */
  pitch:
    'Link Discord to collect rewards in your Stormwatch wardrobe: outfits for your profile in the ThunderClap Discord.',
  /**
   * The title's Link Discord button, signed out: what linking gives, in one short line under the
   * name (the finish posts a card in the ThunderClap Discord and the hub gives the cloak).
   */
  titleWhy: 'Run cards and a cloak in Discord',
  /** The title, linked: a compact status that opens Settings → Discord. */
  titleLinked: (name: string | null) => (name ? `Linked as ${name}` : 'Discord linked'),
  /** End card, signed out, nothing known to be waiting. */
  endPitch: 'Rewards go to your Stormwatch wardrobe.',
  /** `name` is null when the hub hasn't told us the Discord name yet. */
  linkedAs: (name: string | null) => (name ? `Linked as ${name}.` : 'Discord is linked.'),
  /** Settings, linked: what Unlink does, said before it is pressed. */
  unlinkNote: 'Unlink stops new rewards going to this Discord account. Rewards you have stay.',
  /** A grant came back to a linked player. */
  added: (title: string) => `${title} added to your Stormwatch wardrobe.`,
  /** An achievement came back to a linked player. */
  achievement: (title: string) => `Achievement unlocked: ${title}.`,
  /**
   * An XP grant, if one is ever said. Not shown today: game XP is quiet (every run earns it), so
   * the UI drops XP grants. "game XP", never "Stormwatch XP": it is this game's XP on the hub.
   */
  xpAdded: (amount: number) => `+${amount} game XP`,
  /** One reward waiting for an unlinked player (end card, settings). */
  waiting: (title: string) => `${title} is waiting in Stormwatch.`,
  /** The quiet note when a reward is waiting (title screen toast, settings). */
  waitingNote: 'You have a Stormwatch reward waiting.',
  confirmTitle: 'Link Discord',
  confirmBody:
    'Rewards go to your Stormwatch wardrobe: outfits for your profile in the ThunderClap Discord. You’ll sign in with Discord, then come straight back here. Your progress is saved.',
  confirmGo: 'Go to Discord',
  cancel: 'Cancel',
  linkedToast: (name: string | null) => (name ? `Discord linked as ${name}.` : 'Discord linked.'),
  unlinkedToast: 'Discord unlinked. Rewards you have stay in your wardrobe.',
  /** Unlink couldn't reach the hub: nothing changed. */
  unlinkError: 'Couldn’t unlink just now. Try again in a moment.',
  /** Desktop (and other builds that sign in through the system browser): the confirm's body. */
  confirmBodyBrowser:
    'Rewards go to your Stormwatch wardrobe: outfits for your profile in the ThunderClap Discord. Discord sign-in opens in your web browser. Finish there, then come back here. Your progress is saved.',
  confirmGoBrowser: 'Open my browser',
  /** The waiting panel while the browser sign-in is under way. */
  waitStarting: 'Opening your browser…',
  waitTitle: 'Finish signing in in your browser…',
  waitHint: 'Sign in with Discord there. This links by itself once you’re done.',
  /** Under the hint when the browser can't close by itself (desktop, Android, installed PWA). */
  waitClose: 'When Discord says you’re signed in, close the browser to come back.',
  /** The browser didn't open (a web page outside a tap): the player opens it from here. */
  waitBlocked: 'Your browser didn’t open. Use the button to open Discord sign-in.',
  waitOpen: 'Open sign-in',
  /** A link from an earlier visit that the hub no longer honours (unlinked elsewhere, expired). */
  endedToast: 'Discord is no longer linked here. You can link it again from Settings.',
  /** Sign-in error codes (`#sw_error`, a browser sign-in's outcome), said plainly. */
  error: (code: string) => {
    switch (code) {
      case 'access_denied':
      case 'cancelled':
        return 'Discord sign-in was cancelled. Nothing changed.';
      case 'expired':
      case 'state_expired':
        return 'Discord sign-in took too long, so it stopped. Nothing changed. You can try again from Settings.';
      case 'wrong_player':
        return 'That sign-in wasn’t started on this device, so it wasn’t used. Nothing changed.';
      case 'already_linked':
        return 'This game is already linked to a different Discord account. Nothing changed.';
      case 'bad_state':
        return 'Sign-in finished in a different browser. Try again from Settings and finish in the browser that opens.';
      default:
        return 'Couldn’t link Discord just now. You can try again from Settings.';
    }
  },
} as const;

/** The rewards to say in one line: wardrobe pieces and achievements, by title. */
export interface RewardSummary {
  readonly items: readonly string[];
  readonly achievements: readonly string[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Several rewards in one short line (the end card has room for one), e.g. "Cloak of the
 * Last Rune and 4 achievements added to Stormwatch." One reward keeps its own wording.
 * `waiting`: held for an unlinked player ("… are waiting in Stormwatch."). Null when there is none.
 */
export function rewardsLine(r: RewardSummary, waiting: boolean): string | null {
  const { items, achievements: ach } = r;
  const n = items.length + ach.length;
  if (n === 0) return null;
  if (n === 1) {
    if (items[0]) return waiting ? SW_COPY.waiting(items[0]) : SW_COPY.added(items[0]);
    return waiting
      ? SW_COPY.waiting(`The ${ach[0]} achievement`)
      : SW_COPY.achievement(ach[0] ?? '');
  }
  const parts = [
    items.length === 1
      ? items[0]
      : items.length > 1
        ? plural(items.length, 'piece', 'wardrobe pieces')
        : null,
    ach.length ? plural(ach.length, 'achievement', 'achievements') : null,
  ].filter(Boolean);
  const what = parts.join(' and ');
  return waiting ? `${what} are waiting in Stormwatch.` : `${what} added to Stormwatch.`;
}
