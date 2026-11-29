// Your bond with each kind of animal: a trust bar you fill by feeding it, then by playing with it.
// Things unlock as the bar fills — play, come when called, a trick, and at the top its special
// move on one of the couple (and you can keep it). Whip it and the bar drops.
// Stored per species, so the bar is still there the next time one visits.

import type { Species } from '../pixel/animals';

export interface Bond {
  trust: number; // 0..100
  /** Epoch ms of the last meal / game (they only count when it's hungry / up for it). */
  fedAt: number;
  playedAt: number;
}

export type BondAction = 'feed' | 'play' | 'call' | 'trick' | 'special' | 'keep';

/** Trust needed for each action. */
export const UNLOCK: Record<BondAction, number> = { feed: 0, play: 20, call: 40, trick: 65, special: 100, keep: 100 };

export const FEED_GAIN = 14;
export const PLAY_GAIN = 10;
export const WHIP_LOSS = 25;
/** It's hungry again / wants to play again after this long. */
export const FEED_EVERY_MS = 25_000;
export const PLAY_EVERY_MS = 15_000;

export const EMPTY_BOND: Bond = { trust: 0, fedAt: 0, playedAt: 0 };

export function bondOf(bonds: Partial<Record<Species, Bond>> | undefined, s: Species): Bond {
  return { ...EMPTY_BOND, ...(bonds?.[s] ?? {}) };
}

export function can(b: Bond, action: BondAction): boolean {
  return b.trust >= UNLOCK[action];
}

export function hungry(b: Bond, now: number = Date.now()): boolean {
  return now - b.fedAt >= FEED_EVERY_MS;
}

export function playful(b: Bond, now: number = Date.now()): boolean {
  return now - b.playedAt >= PLAY_EVERY_MS;
}

/** Seconds until it's hungry / playful again (0 = now). */
export function waitFor(b: Bond, action: 'feed' | 'play', now: number = Date.now()): number {
  const last = action === 'feed' ? b.fedAt : b.playedAt;
  const every = action === 'feed' ? FEED_EVERY_MS : PLAY_EVERY_MS;
  return Math.max(0, Math.ceil((every - (now - last)) / 1000));
}

export function feed(b: Bond, now: number = Date.now()): Bond {
  if (!hungry(b, now)) return b;
  return { ...b, trust: Math.min(100, b.trust + FEED_GAIN), fedAt: now };
}

/** Playing needs a little trust first (it won't play with a stranger), and only counts when it's up for it. */
export function play(b: Bond, now: number = Date.now()): Bond {
  if (!can(b, 'play') || !playful(b, now)) return b;
  return { ...b, trust: Math.min(100, b.trust + PLAY_GAIN), playedAt: now };
}

export function hurt(b: Bond): Bond {
  return { ...b, trust: Math.max(0, b.trust - WHIP_LOSS) };
}

/** Each animal's special move on one of the couple, once it trusts you completely. */
export const SPECIAL: Record<Species, { en: string; eg: string; emoji: string }> = {
  dog: { en: 'Bite', eg: 'يعض', emoji: '😈' },
  cat: { en: 'Scratch', eg: 'يخربش', emoji: '😾' },
  pigeon: { en: 'Poop on the head of', eg: 'يعمل على راس', emoji: '💩' },
  penguin: { en: 'Slide into', eg: 'يزحلق', emoji: '🐧' },
  squirrel: { en: 'Throw an acorn at', eg: 'يحدف بندقة على', emoji: '🌰' },
};

export const PLAY_LABEL: Record<Species, string> = {
  dog: '🎾 Play fetch',
  cat: '🧶 Play with yarn',
  pigeon: '🌾 Scatter seeds',
  penguin: '🐟 Sliding game',
  squirrel: '🌰 Hide a nut',
};

export const FOOD_LABEL: Record<Species, string> = {
  dog: '🦴 Give a bone',
  cat: '🐟 Give a fish',
  pigeon: '🌾 Give some seeds',
  penguin: '🐟 Give a fish',
  squirrel: '🌰 Give an acorn',
};
