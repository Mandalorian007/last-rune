import type { StormwatchClient } from './client';

/**
 * The shipped default while no hub URL is set (D-055 rule 1): no network, no storage, no UI.
 * `completeSignIn` leaves the URL alone (a stray `#sw_*` means nothing without a hub).
 */
export const noopClient: StormwatchClient = {
  enabled: false,
  emit: () => {},
  signInMethod: () => 'redirect',
  signIn: () => {},
  beginBrowserSignIn: () => Promise.reject(new Error('stormwatch: no hub')),
  resumeBrowserSignIn: () => null,
  completeSignIn: async () => ({ status: 'none' }),
  session: () => null,
  pending: async () => [],
  onGrants: () => () => {},
  unlink: async () => {},
};
