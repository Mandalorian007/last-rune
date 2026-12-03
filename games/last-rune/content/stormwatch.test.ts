import { describe, expect, it } from 'vitest';
import { fakeAchievements } from '../stormwatch/fake';
import { rewardsLine } from './stormwatch';

const CLOAK = 'Cloak of the Last Rune';
const JOURNAL = 'Journal of the Last Rune';

describe('rewardsLine: several rewards in one end-card line', () => {
  it('none: nothing to say', () => {
    expect(rewardsLine({ items: [], achievements: [] }, false)).toBeNull();
  });
  it('one reward keeps its own wording', () => {
    expect(rewardsLine({ items: [CLOAK], achievements: [] }, false)).toBe(
      'Cloak of the Last Rune added to your Stormwatch wardrobe.',
    );
    expect(rewardsLine({ items: [CLOAK], achievements: [] }, true)).toBe(
      'Cloak of the Last Rune is waiting in Stormwatch.',
    );
    expect(rewardsLine({ items: [], achievements: ['Steady Hands'] }, false)).toBe(
      'Achievement unlocked: Steady Hands.',
    );
    expect(rewardsLine({ items: [], achievements: ['Steady Hands'] }, true)).toBe(
      'The Steady Hands achievement is waiting in Stormwatch.',
    );
  });
  it('several: counted, the one piece named', () => {
    expect(rewardsLine({ items: [CLOAK], achievements: ['Steady Hands'] }, false)).toBe(
      'Cloak of the Last Rune and 1 achievement added to Stormwatch.',
    );
    expect(rewardsLine({ items: [CLOAK, JOURNAL], achievements: ['A', 'B', 'C', 'D'] }, true)).toBe(
      '2 wardrobe pieces and 4 achievements are waiting in Stormwatch.',
    );
    expect(rewardsLine({ items: [], achievements: ['A', 'B'] }, false)).toBe(
      '2 achievements added to Stormwatch.',
    );
  });
  it('fits the end card: never much longer than the one-reward line', () => {
    const long = rewardsLine({ items: [CLOAK], achievements: ['A', 'B', 'C', 'D'] }, false)!;
    expect(long.length).toBeLessThanOrEqual(62);
  });
});

describe('the fake hub mirrors the hub achievements (dev only)', () => {
  const run = {
    won: true,
    machines: 16,
    machines_solved: 16,
    duration_ms: 20 * 60_000,
    play_seconds: 20 * 60,
    attempts: 16,
    breakers_tripped: 0,
    journal_pages: 16,
    journal_read: 16,
  };
  it('a perfect run earns all four and the journal', () => {
    expect(fakeAchievements(run).map((a) => a.rule_id)).toEqual([
      'steady_hands',
      'archivist',
      'archivist_journal',
      'storm_runner',
      'struck_true',
    ]);
  });
  it('a seeded finish with no strikes earns none (the plausibility floor)', () => {
    expect(fakeAchievements({ ...run, attempts: 0 })).toEqual([]);
    expect(fakeAchievements({ ...run, duration_ms: 1000, play_seconds: 1 })).toEqual([]);
  });
});
