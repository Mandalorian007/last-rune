import { describe, expect, it } from 'vitest';
import { createErrorGate } from './error-gate';

describe('error gate: when the game is broken, not hiccuping', () => {
  it('one error is not enough; three inside the window are', () => {
    let t = 0;
    const gate = createErrorGate({ now: () => t });
    expect(gate.hit()).toBe(false);
    t = 100;
    expect(gate.hit()).toBe(false);
    t = 200;
    expect(gate.hit()).toBe(true);
    expect(gate.recent).toBe(3);
  });

  it('errors spread out never add up', () => {
    let t = 0;
    const gate = createErrorGate({ now: () => t, windowMs: 10_000 });
    for (let i = 0; i < 10; i++) {
      t = i * 6_000;
      expect(gate.hit()).toBe(false);
    }
  });

  it('a frame that throws every frame trips it at once', () => {
    let t = 0;
    const gate = createErrorGate({ now: () => t });
    const hits = [0, 16, 33].map((ms) => {
      t = ms;
      return gate.hit();
    });
    expect(hits).toEqual([false, false, true]);
  });

  it('threshold 1 is the old behaviour', () => {
    expect(createErrorGate({ threshold: 1, now: () => 0 }).hit()).toBe(true);
  });
});
