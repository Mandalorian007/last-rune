import { describe, expect, it } from 'vitest';
import { fakeAchievements } from '../stormwatch/fake';
import { rewardsLine, SW_COPY } from './stormwatch';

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

describe('sign-in outcomes, said plainly', () => {
  it('a cancel says nothing changed', () => {
    for (const code of ['access_denied', 'cancelled']) {
      expect(SW_COPY.error(code)).toBe('Discord sign-in was cancelled. Nothing changed.');
    }
  });
  it('a session for another device is refused without blame or jargon', () => {
    const line = SW_COPY.error('wrong_player');
    expect(line).toContain('wasn’t started on this device');
    expect(line).toContain('Nothing changed.');
    expect(line).not.toMatch(/player|session|_/);
  });
  it('a timed-out browser sign-in and anything unknown point back to Settings', () => {
    expect(SW_COPY.error('expired')).toContain('took too long');
    expect(SW_COPY.error('state_expired')).toBe(SW_COPY.error('expired'));
    expect(SW_COPY.error('unreachable')).toBe(
      'Couldn’t link Discord just now. You can try again from Settings.',
    );
    expect(SW_COPY.error('internal_error')).toBe(SW_COPY.error('unreachable'));
  });
  it('no code ever reaches the player as-is', () => {
    for (const code of ['wrong_player', 'stale_session', 'bad_state', 'already_linked', 'x_y']) {
      expect(SW_COPY.error(code)).not.toContain(code);
    }
  });
  it('a link that ended (stale session) says so once, plainly', () => {
    expect(SW_COPY.endedToast).toBe(
      'Discord is no longer linked here. You can link it again from Settings.',
    );
  });
  it('XP, if it is ever said, is the game’s XP', () => {
    expect(SW_COPY.xpAdded(10)).toBe('+10 game XP');
  });
});

describe('the title’s Link Discord', () => {
  it('says what linking gives in one short line', () => {
    expect(SW_COPY.titleWhy.length).toBeLessThanOrEqual(36);
    expect(SW_COPY.titleWhy).toMatch(/Discord/);
    expect(SW_COPY.titleWhy).toMatch(/cloak/);
  });
  it('linked, names the account, or says Discord when the name is not known yet', () => {
    expect(SW_COPY.titleLinked('Tinker')).toBe('Linked as Tinker');
    expect(SW_COPY.titleLinked(null)).toBe('Discord linked');
  });
});
