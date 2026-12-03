/**
 * E2E server ports, shared by playwright.config.ts, scripts/cover and the specs.
 *
 * Several checkouts may run `pnpm test:e2e` at once, and `reuseExistingServer` would silently
 * test whichever build already holds a port. So each run picks its own offset (port-offset.ts):
 * `E2E_PORT_OFFSET` if set, else 0 for the main checkout or a stable per-worktree hash for any git
 * worktree, moved along to the first offset whose ports are all free.
 *
 * The choice is written back to `process.env.E2E_PORT_OFFSET`, so Playwright workers and the
 * webServer commands, which inherit the runner's environment, use exactly these ports.
 */
import { chooseOffset } from './port-offset';

function offset(): number {
  const given = process.env.E2E_PORT_OFFSET;
  const chosen = chooseOffset(given, process.cwd());
  if (given === undefined || given === '') {
    // Printed once, by the runner; workers inherit the env var below and skip this.
    if (chosen !== 0)
      console.log(`e2e ports: E2E_PORT_OFFSET=${chosen} (picked for this checkout)`);
    process.env.E2E_PORT_OFFSET = String(chosen);
  }
  return chosen;
}

export const PORT_OFFSET = offset();
export const PREVIEW_PORT = 4173 + PORT_OFFSET;
export const DEV_PORT = 5175 + PORT_OFFSET;

export const PREVIEW_URL = `http://localhost:${PREVIEW_PORT}`;
export const DEV_URL = `http://127.0.0.1:${DEV_PORT}/`;
/** `pnpm social` (scripts/cover/) serves the social card page here. */
export const COVER_PORT = 6290 + PORT_OFFSET;
