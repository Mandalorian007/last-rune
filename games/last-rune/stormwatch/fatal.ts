/**
 * The game's say on the engine crash card (`createGame({ crash: { isFatal } })`). Since engine
 * 2.2.1 the engine's own filter counts only errors from the page's own scripts and treats network
 * failures as benign (the iPad Brave fix, 2026-12-03). The game adds one rule on top: Stormwatch
 * and the events transport degrade quietly (D-055 rule 2), so their failures never show the card,
 * even when the stack runs through the game's bundle. And even the game's own errors show the
 * card only when they keep coming (error-gate.ts, bug 2026-12-04): a single one is logged and the
 * game plays on.
 */
import type { CrashCheck } from '@thunderclap-engine/engine';
import { createErrorGate, type ErrorGate } from '../error-gate';

/** Stormwatch hub and events-transport failures: background work, never the game breaking. */
export function isStormwatchFailure(reason: unknown): boolean {
  if (typeof reason !== 'object' || reason === null) return false;
  const { name, message } = reason as { name?: unknown; message?: unknown };
  if (name === 'StormwatchError' || name === 'EventsTransportError') return true;
  return (
    typeof message === 'string' &&
    (message.startsWith('stormwatch:') || message.startsWith('events:'))
  );
}

/**
 * `CrashScreenOptions.isFatal`: never for Stormwatch; otherwise the engine's own choice, once the
 * game's own errors keep coming (`gate.hit()`). Each of the game's own is logged with its count
 * (`[crash] game error (1/3, playing on)`); the engine logs each one it ignores.
 */
export function createIsFatal(gate: ErrorGate): (reason: unknown, info: CrashCheck) => boolean {
  return (reason, info) => {
    if (isStormwatchFailure(reason) || !info.byDefault) return false;
    const fatal = gate.hit();
    console.warn(
      `[crash] game ${info.kind} (${gate.recent}/${gate.threshold}, ${fatal ? 'showing the card' : 'playing on'}):`,
      reason,
    );
    return fatal;
  };
}

/** The page's hook, with one gate for the page (main.ts passes it to `createGame`). */
export const isFatal = createIsFatal(createErrorGate());
