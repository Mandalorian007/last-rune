import { describe, expect, it } from 'vitest';
import { NOTE_AGAIN_MS, noteDue, parseNoteSeen } from './stormwatch-ui';

describe('the "reward waiting" note across visits', () => {
  const t0 = 1_000_000;
  it('shows when it was never shown', () => {
    expect(noteDue(null, ['a'], t0)).toBe(true);
  });
  it('stays quiet for the same rewards until 3 days have passed', () => {
    const seen = { ids: ['a', 'b'], at: t0 };
    expect(noteDue(seen, ['a', 'b'], t0 + 60_000)).toBe(false);
    expect(noteDue(seen, ['b'], t0 + NOTE_AGAIN_MS - 1)).toBe(false);
    expect(noteDue(seen, ['a', 'b'], t0 + NOTE_AGAIN_MS)).toBe(true);
  });
  it('shows again at once when something new is waiting', () => {
    expect(noteDue({ ids: ['a'], at: t0 }, ['a', 'c'], t0 + 1)).toBe(true);
  });
  it('treats a missing or malformed record as never shown', () => {
    expect(parseNoteSeen(null)).toBeNull();
    expect(parseNoteSeen('not json')).toBeNull();
    expect(parseNoteSeen('{"ids":"a","at":1}')).toBeNull();
    expect(parseNoteSeen('{"ids":["a",3],"at":5}')).toEqual({ ids: ['a'], at: 5 });
  });
});
