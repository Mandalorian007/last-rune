/**
 * Stormwatch configuration (D-055). The hub URL is the one switch: while it is null the game
 * makes no network calls at all and shows no Stormwatch controls. Set by PM decision for 1.3
 * (stormwatch-launch.md step 16): the hub on the Convex deployment `opulent-cat-636`. Kill switch
 * for the game: set it back to null and run `node scripts/desktop/connect.mjs`.
 */
export const STORMWATCH_HUB_URL: string | null = 'https://opulent-cat-636.convex.site';

/** The game's id in the hub's manifests and every event type (`lastrune.*`). */
export const STORMWATCH_GAME_ID = 'lastrune';
