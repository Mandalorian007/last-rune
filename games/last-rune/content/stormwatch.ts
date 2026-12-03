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
  linkedAs: (name: string) => `Linked as ${name}.`,
  /** A grant came back to a linked player. */
  added: (title: string) => `${title} added to your Stormwatch wardrobe.`,
  /** One reward waiting for an unlinked player (end card, settings). */
  waiting: (title: string) => `${title} is waiting in Stormwatch.`,
  /** The quiet note when a reward is waiting (title screen toast, settings). */
  waitingNote: 'You have a Stormwatch reward waiting.',
  confirmTitle: 'Link Discord',
  confirmBody:
    'Rewards go to your Stormwatch wardrobe: outfits for your profile in the ThunderClap Discord. You’ll sign in with Discord, then come straight back here. Your progress is saved.',
  confirmGo: 'Go to Discord',
  cancel: 'Cancel',
  linkedToast: (name: string) => `Discord linked as ${name}.`,
  unlinkedToast: 'Discord unlinked. Rewards you have stay in your wardrobe.',
  /** `#sw_error` codes, said plainly. */
  error: (code: string) =>
    code === 'access_denied' || code === 'cancelled'
      ? 'Discord sign-in was cancelled. Nothing changed.'
      : 'Couldn’t link Discord just now. You can try again from Settings.',
} as const;
