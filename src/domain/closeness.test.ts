import { describe, expect, it } from 'vitest';
import { addXp, allowed, LEVEL_XP, levelOf, MAX_LEVEL, newlyUnlocked, progress, unlocked } from './closeness';

describe('closeness', () => {
  it('levels up at the thresholds', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(24)).toBe(1);
    expect(levelOf(25)).toBe(2);
    expect(levelOf(10_000)).toBe(MAX_LEVEL);
  });

  it('starts with the basics only', () => {
    expect(allowed(0, 'hug')).toBe(true);
    expect(allowed(0, 'coffee-catch')).toBe(true);
    expect(allowed(0, 'dance')).toBe(false);
    expect(unlocked(0, 'whip')).toBe(false);
    expect(unlocked(LEVEL_XP[5], 'whip')).toBe(true);
  });

  it('reports progress through the level and what is next', () => {
    const p = progress(40);
    expect(p.level).toBe(2);
    expect(p.fill).toBeCloseTo((40 - 25) / (60 - 25));
    expect(p.next).toEqual(['build']);
    expect(progress(9999).fill).toBe(1);
    expect(progress(9999).next).toEqual([]);
  });

  it('losses never drop you below the level you reached', () => {
    expect(addXp(30, -8)).toBe(25);
    expect(addXp(40, -8)).toBe(32);
    expect(addXp(0, -8)).toBe(0);
    expect(addXp(10, 5)).toBe(15);
  });

  it('lists what a gain unlocked', () => {
    expect(newlyUnlocked(20, 30)).toEqual(['dance', 'walk', 'heart-pop']);
    expect(newlyUnlocked(20, 61)).toContain('build');
    expect(newlyUnlocked(30, 31)).toEqual([]);
  });
});
