/**
 * Picks the Stormwatch client (D-055). This is the one file to change when the engine's
 * `@thunderclap-engine/stormwatch` package is published: build the real client here when
 * `STORMWATCH_HUB_URL` is set, adapting it to `StormwatchClient` (./client.ts). Nothing else in
 * the game imports a Stormwatch implementation.
 */
import type { StormwatchClient } from './client';
import { STORMWATCH_HUB_URL } from './config';
import { createFakeClient } from './fake';
import { noopClient } from './noop';

export type { Grant, SignInResult, StormwatchClient, StormwatchSession } from './client';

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
  // The real client goes here (engine package, not yet published). Until then a set URL still
  // means no calls.
  return noopClient;
}
