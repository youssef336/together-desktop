// Seasonal clothes. Their own look (the editor's) is never changed: the world draws
// `dressFor(look, season)` instead, so switching seasons off gives the original back.
//
// Each season is a whole new outfit, in its own colours, so the change shows at a glance.
// Face, hair, skin, eyes, jewelry and real glasses stay theirs. Who wears which set follows their
// own style: a dress or a skirt → the dress set, anything else → the trousers set.

import type { Appearance } from './appearance';
import type { Season } from './season';

type Style = 'pants' | 'dress';
type Outfit = Partial<Appearance>;

/** Everything an outfit may set; reset first so nothing leaks from their own look. */
const CLEAR: Outfit = {
  hat: 'none',
  seasonHat: undefined,
  scarf: undefined,
  innerColor: undefined,
  topPattern: undefined,
  mittens: undefined,
  legwear: undefined,
};

function outfit(season: Season, style: Style, own: Appearance): Outfit {
  const dressColor = own.top === 'dress' ? own.topColor : own.bottomColor;
  switch (season) {
    case 'winter':
      return style === 'pants'
        ? {
            // Puffer jacket, pompom beanie, scarf and mittens.
            top: 'puffer', topColor: '#2f4a7a', bottom: 'pants', bottomColor: '#3a3f55',
            shoes: 'boots', shoeColor: '#5a3825',
            seasonHat: 'pompom', hatColor: '#d94a3a', scarf: '#d94a3a', mittens: '#d94a3a',
          }
        : {
            // Long cream coat over the dress, earmuffs, tights.
            top: 'coat', topColor: '#ece6dc', innerColor: dressColor, bottom: 'skirt', bottomColor: dressColor,
            shoes: 'boots', shoeColor: '#8a5a36',
            seasonHat: 'earmuffs', hatColor: '#f4a8c0', scarf: '#f4a8c0', mittens: '#f4a8c0', legwear: '#3a2a35',
          };
    case 'spring':
      return style === 'pants'
        ? {
            // Open denim jacket over a white tee, chinos, white sneakers.
            top: 'jacket', topColor: '#6d8fc4', innerColor: '#f6f1e9', bottom: 'pants', bottomColor: '#c8b48a',
            shoes: 'sneakers', shoeColor: '#f6f1e9',
          }
        : {
            // White flowery dress and a crown of flowers.
            top: 'dress', topColor: '#fbf6ee', topPattern: 'floral', bottom: 'none',
            shoes: 'slippers', shoeColor: '#e8a5a0', seasonHat: 'flowers',
          };
    case 'summer':
      return style === 'pants'
        ? {
            // Hawaiian shirt, swim shorts, flip-flops, straw hat.
            top: 'hawaiian', topColor: '#3fa7a0', topPattern: 'hawaii', bottom: 'shorts', bottomColor: '#f2c58c',
            shoes: 'slippers', shoeColor: '#5b7fd1', seasonHat: 'straw', hatColor: '#e8c27a',
          }
        : {
            // Yellow polka-dot sundress and a wide sun hat.
            top: 'dress', topColor: '#f8d86a', topPattern: 'dots', bottom: 'none',
            shoes: 'slippers', shoeColor: '#e8a5a0', seasonHat: 'sunhat', hatColor: '#f6e7c1',
          };
    case 'autumn':
      return style === 'pants'
        ? {
            // Brown leather jacket over an orange sweater, dark jeans, boots, a scarf.
            top: 'jacket', topColor: '#7a4a2c', innerColor: '#e07b2e', bottom: 'pants', bottomColor: '#2f2b3a',
            shoes: 'boots', shoeColor: '#5a3825', scarf: '#c98b4b',
          }
        : {
            // Belted trench coat, a beret, tights and boots.
            top: 'coat', topColor: '#c9a26b', topPattern: 'belt', innerColor: dressColor, bottom: 'skirt', bottomColor: dressColor,
            shoes: 'boots', shoeColor: '#3a2a35', seasonHat: 'beret', hatColor: '#8a2a3a', legwear: '#5a3825',
          };
  }
}

export function styleOf(a: Appearance): Style {
  return a.top === 'dress' || a.bottom === 'skirt' ? 'dress' : 'pants';
}

export function dressFor(a: Appearance, season: Season | null): Appearance {
  if (!season) return a;
  const out: Appearance = { ...a, ...CLEAR, ...outfit(season, styleOf(a), a) };
  // Sunglasses only in summer (real glasses stay on all year).
  if (season === 'summer' && a.glasses === 'none') out.glasses = 'sun';
  if (season !== 'summer' && a.glasses === 'sun') out.glasses = 'none';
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
