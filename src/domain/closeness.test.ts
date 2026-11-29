import { describe, expect, it } from 'vitest';
import { addXp, dayKey, EMPTY_DAILY, questsFor, rollDay, streakXp, tickQuest, allowed, LEVEL_XP, levelOf, MAX_LEVEL, newlyUnlocked, progress, unlocked } from './closeness';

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

describe('daily quests', () => {
  const day = new Date(2026, 10, 29, 10);
  it('picks three stable quests a day, no building before it opens', () => {
    const q = questsFor('2026-11-29', 0);
    expect(q).toHaveLength(3);
    expect(new Set(q).size).toBe(3);
    expect(questsFor('2026-11-29', 0)).toEqual(q);
    for (let i = 1; i <= 28; i++) expect(questsFor(`2026-11-${String(i).padStart(2, '0')}`, 0)).not.toContain('build');
  });

  it('keeps the streak going on consecutive days and resets after a gap', () => {
    const d1 = rollDay(EMPTY_DAILY, day, 0);
    expect(d1.daily.streak).toBe(1);
    expect(d1.bonus).toBe(streakXp(1));
    expect(rollDay(d1.daily, day, 0).bonus).toBe(0);
    const next = new Date(2026, 10, 30, 9);
    const d2 = rollDay(d1.daily, next, 0);
    expect(d2.daily.streak).toBe(2);
    expect(d2.bonus).toBe(15);
    expect(rollDay(d2.daily, new Date(2026, 11, 3), 0).daily.streak).toBe(1);
    expect(dayKey(next)).toBe('2026-11-30');
  });

  it('pays out a quest at its target, and a bonus for all three', () => {
    let d = { ...EMPTY_DAILY, day: 'x', quests: ['game', 'build', 'talk'] as const } as typeof EMPTY_DAILY;
    let r = tickQuest(d, 'game');
    expect(r.reward).toBe(30);
    d = r.daily;
    expect(tickQuest(d, 'game').reward).toBe(0);
    d = tickQuest(d, 'build').daily;
    d = tickQuest(d, 'talk').daily;
    d = tickQuest(d, 'talk').daily;
    r = tickQuest(d, 'talk');
    expect(r.all).toBe(true);
    expect(r.reward).toBe(70);
    expect(tickQuest(d, 'poke').reward).toBe(0);
  });
});
