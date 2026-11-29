// Seasonal clothes. Their own look (the editor's) is never changed: the world draws
// `dressFor(look, season)` instead, so switching seasons off gives the original back.

import type { Appearance } from './appearance';
import type { Season } from './season';

const SCARF_WINTER = '#d94a3a';
const SCARF_AUTUMN = '#c98b4b';
const SCARF_CREAM = '#f6f1e9';

/** A reddish top would swallow a red scarf: give it a cream one instead. */
function reddish(hex: string): boolean {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return r > g + 50 && r > b + 30;
}

/**
 * Clothes for the season, built from their own look: same colours where it makes sense, so Bello
 * still looks like Bello in a sweater. A dress stays a dress (with boots and a scarf in winter).
 */
export function dressFor(a: Appearance, season: Season | null): Appearance {
  if (!season) return a;
  const dress = a.top === 'dress';
  const out: Appearance = { ...a };
  switch (season) {
    case 'winter':
      if (!dress) out.top = a.top === 'hoodie' ? 'hoodie' : 'sweater';
      if (!dress && a.bottom !== 'skirt') out.bottom = 'pants';
      out.shoes = 'boots';
      out.shoeColor = '#6b4a35';
      if (a.hat === 'none' || a.hat === 'cap' || a.hat === 'flower') {
        out.hat = 'beanie';
        out.hatColor = SCARF_WINTER;
      }
      out.scarf = reddish(a.topColor) ? SCARF_CREAM : SCARF_WINTER;
      if (a.glasses === 'sun') out.glasses = 'none';
      break;
    case 'autumn':
      if (!dress && (a.top === 'tee' || a.top === 'tank')) out.top = 'hoodie';
      if (!dress && a.bottom === 'shorts') out.bottom = 'pants';
      if (a.shoes === 'slippers' || a.shoes === 'none') out.shoes = 'sneakers';
      out.scarf = SCARF_AUTUMN;
      if (a.glasses === 'sun') out.glasses = 'none';
      break;
    case 'spring':
      if (!dress && (a.top === 'sweater' || a.top === 'hoodie')) out.top = 'shirt';
      if (a.hat === 'beanie') out.hat = 'none';
      // A flower in long or tied-up hair.
      if (out.hat === 'none' && ['long', 'ponytail', 'twin-tails', 'bun', 'bob', 'curly'].includes(a.hairStyle)) {
        out.hat = 'flower';
        out.hatColor = '#e8a5a0';
      }
      break;
    case 'summer':
      if (!dress) out.top = a.top === 'shirt' ? 'shirt' : a.top === 'tank' ? 'tank' : 'tee';
      if (!dress && a.bottom === 'pants') out.bottom = 'shorts';
      out.shoes = 'slippers';
      if (a.hat === 'beanie') out.hat = 'none';
      if (a.glasses === 'none') out.glasses = 'sun';
      break;
  }
  return out;
}

/** Cached per (look object, season) so the sprite cache sees the same object every frame. */
const cache = new WeakMap<Appearance, Map<string, Appearance>>();

export function seasonalLook(a: Appearance, season: Season | null): Appearance {
  if (!season) return a;
  let m = cache.get(a);
  if (!m) {
    m = new Map();
    cache.set(a, m);
  }
  let hit = m.get(season);
  if (!hit) {
    hit = dressFor(a, season);
    m.set(season, hit);
  }
  return hit;
}
