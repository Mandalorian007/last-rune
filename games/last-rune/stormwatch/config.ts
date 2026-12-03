/**
 * Stormwatch configuration (D-055). The hub URL is the one switch: while it is null the game
 * makes no network calls at all and shows no Stormwatch controls. Never commit a real URL
 * without a PM decision; it is set when the engine package is wired in.
 */
export const STORMWATCH_HUB_URL: string | null = null;

/** The game's id in the hub's manifests and every event type (`lastrune.*`). */
export const STORMWATCH_GAME_ID = 'lastrune';
