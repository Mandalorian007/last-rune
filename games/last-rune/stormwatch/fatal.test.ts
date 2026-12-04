import { describe, expect, it } from 'vitest';
import { createErrorGate } from '../error-gate';
import { createIsFatal } from './fatal';

const named = (name: string, message = 'x') => {
  const e = new Error(message);
  e.name = name;
  return e;
};

const ours = { kind: 'rejection', byDefault: true } as const;
const noise = { kind: 'error', byDefault: false } as const;

describe('crash card: the game rules on top of the engine filter', () => {
  it('Stormwatch and events failures never show the card, and never count towards it', () => {
    const gate = createErrorGate({ threshold: 1, now: () => 0 });
    const isFatal = createIsFatal(gate);
    expect(isFatal(named('StormwatchError'), ours)).toBe(false);
    expect(isFatal(named('EventsTransportError'), ours)).toBe(false);
    expect(isFatal(new Error('stormwatch: hub said 500'), ours)).toBe(false);
    expect(isFatal(new Error('events: flush failed'), ours)).toBe(false);
    expect(gate.recent).toBe(0);
  });

  it('noise the engine ignores stays ignored and does not count', () => {
    const gate = createErrorGate({ now: () => 0 });
    const isFatal = createIsFatal(gate);
    for (let i = 0; i < 5; i++) expect(isFatal(new Error('boom'), noise)).toBe(false);
    expect(gate.recent).toBe(0);
  });

  it("the game's own errors show the card only when they keep coming", () => {
    let t = 0;
    const isFatal = createIsFatal(createErrorGate({ now: () => t }));
    expect(isFatal(new Error('boom'), ours)).toBe(false);
    t += 1000;
    expect(isFatal('a string', ours)).toBe(false);
    t += 1000;
    // The prefix must lead the message: this one is the game's.
    expect(isFatal(new Error('lost stormwatch: link'), ours)).toBe(true);
  });

  it('errors spread out past the window play on', () => {
    let t = 0;
    const isFatal = createIsFatal(createErrorGate({ now: () => t }));
    for (let i = 0; i < 5; i++) {
      expect(isFatal(new Error('boom'), ours)).toBe(false);
      t += 6000;
    }
  });
});
