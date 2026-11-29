import { describe, expect, it } from 'vitest';
import { occasionOn } from './occasions';
import { advance, babyAge, bellyOf, DEFAULT_STORY, loveNeeded, nextStep, type Story } from './story';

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
