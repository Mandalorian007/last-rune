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
  /** `#sw_error` codes, said plainly. */
  error: (code: string) =>
    code === 'access_denied' || code === 'cancelled'
      ? 'Discord sign-in was cancelled. Nothing changed.'
      : 'Couldn’t link Discord just now. You can try again from Settings.',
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
