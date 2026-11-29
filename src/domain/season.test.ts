import { describe, expect, it } from 'vitest';
import { BASE_APPEARANCE } from './appearance';
import { currentSeason, DEFAULT_SEASON_PREFS, fixSeason, seasonOfMonth, seasonPrefsOf, startCycle } from './season';
import { dressFor, seasonalLook } from './wardrobe';

describe('seasons', () => {
  it('follows the calendar in both hemispheres', () => {
    expect(seasonOfMonth(0)).toBe('winter');
    expect(seasonOfMonth(11)).toBe('winter');
    expect(seasonOfMonth(3)).toBe('spring');
    expect(seasonOfMonth(6)).toBe('summer');
    expect(seasonOfMonth(9)).toBe('autumn');
    expect(seasonOfMonth(0, 'south')).toBe('summer');
    expect(seasonOfMonth(6, 'south')).toBe('winter');
  });

  it('cycles from the season shown when the cycle started', () => {
    const t0 = new Date(2026, 0, 10).getTime(); // January → winter
    const p = startCycle(DEFAULT_SEASON_PREFS, 30, t0);
    expect(p.fixed).toBe('winter');
    expect(currentSeason(p, t0 + 29 * 60_000)).toBe('winter');
    expect(currentSeason(p, t0 + 31 * 60_000)).toBe('spring');
    expect(currentSeason(p, t0 + 91 * 60_000)).toBe('autumn');
    expect(currentSeason(p, t0 + 121 * 60_000)).toBe('winter');
  });

  it('can be fixed to one season', () => {
    expect(currentSeason(fixSeason(DEFAULT_SEASON_PREFS, 'summer'), new Date(2026, 0, 1).getTime())).toBe('summer');
  });

  it('fills in older settings that have no season block', () => {
    expect(seasonPrefsOf(undefined)).toEqual(DEFAULT_SEASON_PREFS);
    expect(seasonPrefsOf({ weather: 'off' }).mode).toBe('calendar');
  });
});

describe('seasonal clothes', () => {
  it('dresses warmly in winter, with a scarf and boots', () => {
    const a = dressFor({ ...BASE_APPEARANCE, top: 'tee', bottom: 'shorts', glasses: 'sun' }, 'winter');
    expect(a.top).toBe('sweater');
    expect(a.bottom).toBe('pants');
    expect(a.shoes).toBe('boots');
    expect(a.scarf).toBeTruthy();
    expect(a.glasses).toBe('none');
  });

  it('keeps a dress a dress', () => {
    expect(dressFor({ ...BASE_APPEARANCE, top: 'dress', bottom: 'none' }, 'winter').top).toBe('dress');
    expect(dressFor({ ...BASE_APPEARANCE, top: 'dress', bottom: 'none' }, 'summer').top).toBe('dress');
  });

  it('goes light in summer', () => {
    const a = dressFor({ ...BASE_APPEARANCE, top: 'hoodie', bottom: 'pants' }, 'summer');
    expect(a.top).toBe('tee');
    expect(a.bottom).toBe('shorts');
    expect(a.glasses).toBe('sun');
    expect(a.scarf).toBeUndefined();
  });

  it('never changes their own look, and returns the same object per season (sprite cache)', () => {
    const own = { ...BASE_APPEARANCE };
    const w1 = seasonalLook(own, 'winter');
    expect(own.scarf).toBeUndefined();
    expect(seasonalLook(own, 'winter')).toBe(w1);
    expect(seasonalLook(own, null)).toBe(own);
  });
});
