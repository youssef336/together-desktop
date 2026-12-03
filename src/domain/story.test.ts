import { describe, expect, it } from 'vitest';
import { occasionOn } from './occasions';
import {
  addChild, advance, babyAge, bellyOf, canSplit, childAge, childNextAge, DEFAULT_STORY, growUp, loveNeeded, marryOff, MAX_CHILDREN, nextStep, removeChild, reunite, split, type Story, storyOf,
} from './story';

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

  const born = (p: Partial<Story> = {}, at = t0) => addChild(fresh(p), { id: 'a', name: 'Lily', kind: 'girl', bornAt: at }, at);

  it('the child grows up: baby, toddler, child, teen, grown-up', () => {
    const s = born();
    expect(s.stage).toBe('parents');
    expect(babyAge(s, t0 + DAY)).toBe('infant');
    expect(babyAge(s, t0 + 6 * DAY)).toBe('toddler');
    expect(babyAge(s, t0 + 16 * DAY)).toBe('child');
    expect(babyAge(s, t0 + 31 * DAY)).toBe('teen');
    expect(babyAge(s, t0 + 51 * DAY)).toBe('adult');
    expect(babyAge(fresh(), t0)).toBe('none');
  });

  it('grows a child up one age at a time, on demand', () => {
    const s = born();
    const c = () => g.children[0]!;
    let g = s;
    expect(childNextAge(g, c(), t0)).toBe('toddler');
    for (const want of ['toddler', 'child', 'teen', 'adult'] as const) {
      g = growUp(g, 'a', t0);
      expect(childAge(g, c(), t0)).toBe(want);
    }
    expect(childNextAge(g, c(), t0)).toBeNull();
    expect(growUp(g, 'a', t0)).toBe(g);
    expect(growUp(g, 'nobody', t0)).toBe(g);
  });

  it('another baby when asked: good news again, and the older child stays', () => {
    const s = born();
    expect(nextStep(s, t0 + 99 * DAY)).toBeNull();
    expect(nextStep({ ...s, forceNext: true }, t0)).toBe('news');
    const two = addChild(advance(s, 'expecting', t0), { id: 'b', name: 'Adam', kind: 'boy', bornAt: t0 + 10 * DAY }, t0 + 10 * DAY);
    expect(two.children.map((c) => c.id)).toEqual(['a', 'b']);
    expect(two.stage).toBe('parents');
    expect(childAge(two, two.children[0]!, t0 + 10 * DAY)).toBe('toddler');
    expect(babyAge(two, t0 + 10 * DAY)).toBe('infant');
    const full = { ...two, children: Array.from({ length: MAX_CHILDREN }, (_, i) => ({ ...two.children[0]!, id: `k${i}` })), forceNext: true };
    expect(nextStep(full, t0)).toBeNull();
  });

  it('a married child leaves for good; a removed child leaves no trace', () => {
    const two = addChild(born(), { id: 'b', name: 'Adam', kind: 'boy', bornAt: t0 }, t0);
    const m = marryOff(two, 'a', 'Karim', t0 + DAY);
    expect(m.children.map((c) => c.id)).toEqual(['b']);
    expect(m.married).toEqual([{ name: 'Lily', kind: 'girl', spouse: 'Karim', at: t0 + DAY }]);
    const none = removeChild(m, 'b');
    expect(none.children).toEqual([]);
    expect(none.married).toHaveLength(1);
    expect(none.stage).toBe('married');
    expect(removeChild(born(), 'a').married).toEqual([]);
  });

  it('moves an older one-child save into the children list', () => {
    const old = storyOf({ stage: 'parents', stageAt: t0, babyName: 'Lily', babyKind: 'girl', childBornAt: t0 - DAY, childAway: true } as Partial<Story>);
    expect(old.children).toEqual([{ id: 'c1', name: 'Lily', kind: 'girl', bornAt: t0 - DAY, away: true }]);
    expect(old.babyKind).toBeNull();
    expect('childBornAt' in old).toBe(false);
    const older = storyOf({ stage: 'parents', stageAt: t0, babyName: 'Adam' } as Partial<Story>);
    expect(older.children[0]?.bornAt).toBe(t0);
    expect(storyOf({ stage: 'married' }).children).toEqual([]);
  });

  it('divorce keeps the children and their ages; getting back together makes them parents again', () => {
    const parents = growUp(born(), 'a', t0);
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
