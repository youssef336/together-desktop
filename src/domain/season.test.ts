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
  it('gives a whole new outfit in winter: puffer, beanie, scarf, mittens, boots', () => {
    const a = dressFor({ ...BASE_APPEARANCE, top: 'tee', bottom: 'shorts', glasses: 'sun' }, 'winter');
    expect(a.top).toBe('puffer');
    expect(a.topColor).not.toBe(BASE_APPEARANCE.topColor);
    expect(a.bottom).toBe('pants');
    expect(a.shoes).toBe('boots');
    expect(a.seasonHat).toBe('pompom');
    expect(a.scarf).toBeTruthy();
    expect(a.mittens).toBeTruthy();
    expect(a.glasses).toBe('none');
  });

  it('puts a coat over a dress in winter and keeps the dress colour showing under it', () => {
    const a = dressFor({ ...BASE_APPEARANCE, top: 'dress', topColor: '#e8707f', bottom: 'none' }, 'winter');
    expect(a.top).toBe('coat');
    expect(a.bottom).toBe('skirt');
    expect(a.bottomColor).toBe('#e8707f');
    expect(a.seasonHat).toBe('earmuffs');
    expect(a.legwear).toBeTruthy();
  });

  it('dresses each style differently in every season', () => {
    for (const season of ['winter', 'spring', 'summer', 'autumn'] as const) {
      const pants = dressFor({ ...BASE_APPEARANCE, top: 'hoodie', bottom: 'pants' }, season);
      const dress = dressFor({ ...BASE_APPEARANCE, top: 'dress', bottom: 'none' }, season);
      expect(pants.topColor).not.toBe(dress.topColor);
    }
  });

  it('goes light in summer: Hawaiian shirt, shorts, straw hat, sunglasses', () => {
    const a = dressFor({ ...BASE_APPEARANCE, top: 'hoodie', bottom: 'pants' }, 'summer');
    expect(a.top).toBe('hawaiian');
    expect(a.bottom).toBe('shorts');
    expect(a.seasonHat).toBe('straw');
    expect(a.glasses).toBe('sun');
    expect(a.scarf).toBeUndefined();
    expect(a.mittens).toBeUndefined();
  });

  it('keeps real glasses, hair and face', () => {
    const own = { ...BASE_APPEARANCE, glasses: 'round' as const, hairStyle: 'curly' as const };
    for (const season of ['winter', 'summer'] as const) {
      const a = dressFor(own, season);
      expect(a.glasses).toBe('round');
      expect(a.hairStyle).toBe('curly');
      expect(a.skin).toBe(own.skin);
    }
  });

  it('never changes their own look, and returns the same object per season (sprite cache)', () => {
    const own = { ...BASE_APPEARANCE };
    const w1 = seasonalLook(own, 'winter');
    expect(own.scarf).toBeUndefined();
    expect(seasonalLook(own, 'winter')).toBe(w1);
    expect(seasonalLook(own, null)).toBe(own);
  });
});
