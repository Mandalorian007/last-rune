/**
 * Picks the Stormwatch client (D-055). Nothing else in the game imports a Stormwatch
 * implementation:
 *   - `?sw=fake` on a dev build: the local fake (./fake.ts), for e2e and screenshots;
 *   - `STORMWATCH_HUB_URL` null (the committed default): the no-op client, no network, no UI;
 *   - otherwise: the real client (./real.ts) on `@thunderclap-engine/stormwatch`.
 */
import type { StormwatchClient } from './client';
import { STORMWATCH_HUB_URL } from './config';
import { createFakeClient } from './fake';
import { noopClient } from './noop';
import { createRealClient } from './real';

export type {
  Grant,
  GrantMode,
  SignInResult,
  StormwatchClient,
  StormwatchSession,
} from './client';

export function createStormwatchClient(): StormwatchClient {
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
  return createRealClient({ hubUrl: STORMWATCH_HUB_URL });
}
