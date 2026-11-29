import { describe, expect, it } from 'vitest';
import { can, EMPTY_BOND, feed, FEED_EVERY_MS, hurt, play, PLAY_EVERY_MS, waitFor } from './bond';

describe('trust bar with an animal', () => {
  it('fills by feeding (only when hungry), then by playing', () => {
    const t = 1_000_000;
    let b = feed(EMPTY_BOND, t);
    expect(b.trust).toBeGreaterThan(0);
    expect(feed(b, t + 1000).trust).toBe(b.trust); // not hungry yet
    expect(waitFor(b, 'feed', t + 1000)).toBeGreaterThan(0);
    b = feed(b, t + FEED_EVERY_MS);
    expect(can(b, 'play')).toBe(true);
    const before = b.trust;
    b = play(b, t + FEED_EVERY_MS);
    expect(b.trust).toBeGreaterThan(before);
    expect(play(b, t + FEED_EVERY_MS + 1000).trust).toBe(b.trust); // tired
    expect(play(b, t + FEED_EVERY_MS + PLAY_EVERY_MS).trust).toBeGreaterThan(b.trust);
  });

  it("won't play with a stranger, and unlocks things in order", () => {
    expect(play(EMPTY_BOND).trust).toBe(0);
    const mid = { ...EMPTY_BOND, trust: 50 };
    expect(can(mid, 'call')).toBe(true);
    expect(can(mid, 'trick')).toBe(false);
    expect(can(mid, 'special')).toBe(false);
    expect(can({ ...EMPTY_BOND, trust: 100 }, 'special')).toBe(true);
  });

  it('the whip costs trust, never below zero', () => {
    expect(hurt({ ...EMPTY_BOND, trust: 30 }).trust).toBe(5);
    expect(hurt({ ...EMPTY_BOND, trust: 10 }).trust).toBe(0);
  });
});
