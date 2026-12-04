/**
 * Picks the Stormwatch client (D-055). Nothing else in the game imports a Stormwatch
 * implementation:
 *   - `?sw=fake` on a dev build: the local fake (./fake.ts), for e2e and screenshots;
 *   - `STORMWATCH_HUB_URL` null (the committed default): the no-op client, no network, no UI;
 *   - otherwise: the real client (./real.ts) on `@thunderclap-engine/engine/stormwatch`.
 */
import type { Host } from '@thunderclap-engine/engine/host';
import type { StormwatchClient } from './client';
import { STORMWATCH_HUB_URL } from './config';
import { createFakeClient } from './fake';
import { noopClient } from './noop';
import { createRealClient } from './real';

export type {
  BrowserSignIn,
  Grant,
  GrantMode,
  SignInMethod,
  SignInResult,
  StormwatchClient,
  StormwatchSession,
} from './client';

/** `host`: the game's host (the Electron one on desktop), for storage, `openExternal` and `kind`. */
export function createStormwatchClient(host?: Host): StormwatchClient {
  // Dev builds only: the local fake hub for e2e and screenshots (`?sw=fake`). Production builds
  // drop this branch, and the fake with it.
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('sw') === 'fake') {
    return createFakeClient({
      storage: localStorage,
      href: () => location.href,
      replaceUrl: (url) => history.replaceState(history.state, '', url),
      navigate: (url) => {
        location.assign(url);
        location.reload();
      },
    });
  }
  if (STORMWATCH_HUB_URL === null) return noopClient;
  // Stormwatch is never the game's problem (D-055 rule 2): if the client can't even be built
  // (storage or crypto refused), the game plays on without it.
  try {
    return createRealClient({ hubUrl: STORMWATCH_HUB_URL, ...(host ? { host } : {}) });
  } catch (e) {
    console.warn('[stormwatch] off for this page:', e);
    return noopClient;
  }
}
