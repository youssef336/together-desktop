import { describe, expect, it } from 'vitest';
import { occasionOn } from './occasions';
import { advance, babyAge, bellyOf, canSplit, DEFAULT_STORY, growUp, loveNeeded, nextAge, nextStep, reunite, split, type Story } from './story';

const DAY = 86_400_000;
const t0 = Date.UTC(2026, 10, 1);
const fresh = (p: Partial<Story> = {}): Story => ({ ...DEFAULT_STORY, stageAt: t0, ...p });

describe('their story', () => {
  it('proposes once there is enough love (or when asked)', () => {
    expect(nextStep(fresh({ love: 10 }), t0)).toBeNull();
    expect(nextStep(fresh({ love: loveNeeded(fresh()) }), t0)).toBe('propose');
    expect(nextStep(fresh({ forceNext: true }), t0)).toBe('propose');
    expect(nextStep(fresh({ enabled: false, forceNext: true }), t0)).toBeNull();
  });

  it('a "let me think" makes the next proposal need more love', () => {
    expect(loveNeeded(fresh({ proposalTries: 1 }))).toBeGreaterThan(loveNeeded(fresh()));
  });

  it('waits for the wedding, the news and the birth', () => {
    const engaged = advance(fresh(), 'engaged', t0);
    expect(nextStep(engaged, t0 + DAY / 2)).toBeNull();
    expect(nextStep(engaged, t0 + DAY)).toBe('wedding');
    const married = advance(fresh(), 'married', t0);
    expect(nextStep(married, t0 + 2 * DAY)).toBe('news');
    const expecting = advance(fresh(), 'expecting', t0);
    expect(nextStep(expecting, t0 + 8 * DAY)).toBeNull();
    expect(nextStep(expecting, t0 + 9 * DAY)).toBe('birth');
  });

  it('the belly grows through the pregnancy', () => {
    const s = advance(fresh(), 'expecting', t0);
    expect(bellyOf(s, t0 + DAY)).toBe(0);
    expect(bellyOf(s, t0 + 3 * DAY)).toBe(1);
    expect(bellyOf(s, t0 + 6 * DAY)).toBe(2);
    expect(bellyOf(s, t0 + 8 * DAY)).toBe(3);
    expect(bellyOf(fresh(), t0)).toBe(0);
  });

  it('the child grows up: baby, toddler, child, teen, grown-up', () => {
    const s = advance(fresh(), 'parents', t0);
    expect(babyAge(s, t0 + DAY)).toBe('infant');
    expect(babyAge(s, t0 + 6 * DAY)).toBe('toddler');
    expect(babyAge(s, t0 + 16 * DAY)).toBe('child');
    expect(babyAge(s, t0 + 31 * DAY)).toBe('teen');
    expect(babyAge(s, t0 + 51 * DAY)).toBe('adult');
    expect(babyAge(fresh(), t0)).toBe('none');
  });

  it('grows the child up one age at a time, on demand', () => {
    const s = advance(fresh(), 'parents', t0);
    expect(nextAge(s, t0)).toBe('toddler');
    let g = growUp(s, t0);
    expect(babyAge(g, t0)).toBe('toddler');
    for (const want of ['child', 'teen', 'adult'] as const) {
      g = growUp(g, t0);
      expect(babyAge(g, t0)).toBe(want);
    }
    expect(nextAge(g, t0)).toBeNull();
    expect(growUp(g, t0)).toBe(g);
    expect(growUp(fresh(), t0)).toEqual(fresh());
  });

  it('divorce keeps the child and its age; getting back together makes them parents again', () => {
    const parents = growUp(advance(fresh(), 'parents', t0), t0);
    expect(canSplit(parents)).toBe(true);
    const d = split(parents, 'dad', t0 + DAY);
    expect(d.stage).toBe('divorced');
    expect(d.custody).toBe('dad');
    expect(d.divorces).toBe(1);
    expect(babyAge(d, t0 + DAY)).toBe('toddler');
    expect(nextStep(d, t0 + DAY)).toBeNull();
    expect(nextStep({ ...d, love: loveNeeded(d) }, t0 + DAY)).toBe('reunite');
    const back = reunite(d, t0 + 2 * DAY);
    expect(back.stage).toBe('parents');
    expect(back.custody).toBeNull();
    expect(babyAge(back, t0 + 2 * DAY)).toBe('toddler');
  });

  it('a couple with no child goes back to married; an engagement just ends', () => {
    const d = split(advance(fresh(), 'married', t0), null, t0);
    expect(d.custody).toBeNull();
    expect(babyAge(d, t0)).toBe('none');
    expect(reunite(d, t0).stage).toBe('married');
    expect(split(advance(fresh(), 'engaged', t0), null, t0).stage).toBe('dating');
    expect(canSplit(advance(fresh(), 'expecting', t0))).toBe(false);
  });

  it('fast speed fits in an evening', () => {
    const s = advance(fresh({ speed: 'fast' }), 'engaged', t0);
    expect(nextStep(s, t0 + 11 * 60_000)).toBe('wedding');
  });
});

describe('occasions', () => {
  it('knows the fixed dates', () => {
    expect(occasionOn(new Date(2027, 1, 14))).toBe('valentine');
    expect(occasionOn(new Date(2027, 0, 1))).toBe('new-year');
  });

  it('finds Ramadan and the Eids in the Islamic calendar', () => {
    // Ramadan 1448 ≈ 8 Feb – 9 Mar 2027; Eid al-Adha 1448 ≈ 16 May 2027.
    expect(occasionOn(new Date(2027, 1, 20))).toBe('ramadan');
    expect(occasionOn(new Date(2027, 4, 17))).toBe('eid-adha');
    expect(occasionOn(new Date(2027, 6, 1))).toBeNull();
  });
});
