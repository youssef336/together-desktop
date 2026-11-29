import type { Appearance } from '../domain/appearance';
import { type PixelBuffer, shade } from './buffer';
import type { Layout } from './layout';

const GOLD = '#f2c94c';
const GEM = '#d95763';
const FRAME = '#3a2a35';
const LENS = '#2f2b3a';

export function drawHat(buf: PixelBuffer, a: Appearance, l: Layout): void {
  const c = a.hatColor;
  const y = l.hy;
  switch (a.hat) {
    case 'beanie':
      buf.span(9, 18, y - 2, c);
      buf.span(8, 19, y - 1, c);
      buf.span(7, 20, y, c);
      buf.span(7, 20, y + 1, shade(c, -0.18));
      buf.span(13, 14, y - 3, shade(c, 0.35));
      break;
    case 'cap':
      buf.span(9, 18, y - 2, c);
      buf.span(8, 19, y - 1, c);
      buf.span(8, 19, y, c);
      buf.span(7, 20, y + 1, shade(c, -0.22));
      buf.px(13, y - 1, '#fbf6ee');
      break;
    case 'bow':
      buf.points([[15, -1], [15, 0], [15, 1], [16, 0], [18, -1], [18, 0], [18, 1], [16, -1], [17, 1]], c, 0, y);
      buf.px(17, y, shade(c, -0.25));
      break;
    case 'flower':
      buf.points([[16, 0], [18, 0], [17, -1], [17, 1]], c, 0, y);
      buf.px(17, y, GOLD);
      break;
    case 'crown':
      buf.span(9, 18, y - 1, GOLD);
      buf.points([[9, -2], [9, -3], [13, -2], [14, -2], [13, -3], [14, -3], [18, -2], [18, -3], [11, -2], [16, -2]], GOLD, 0, y);
      buf.span(13, 14, y - 1, GEM);
      break;
    case 'none':
      break;
  }
}

export function drawGlasses(buf: PixelBuffer, a: Appearance, l: Layout): void {
  if (a.glasses === 'none') return;
  const top = l.hy + 3;
  for (const x0 of [9, 15]) {
    if (a.glasses === 'sun') buf.rect(x0, top + 1, 4, 2, LENS);
    buf.span(x0 + (a.glasses === 'round' ? 1 : 0), x0 + 3 - (a.glasses === 'round' ? 1 : 0), top, FRAME);
    buf.span(x0 + (a.glasses === 'round' ? 1 : 0), x0 + 3 - (a.glasses === 'round' ? 1 : 0), top + 3, FRAME);
    buf.px(x0, top + 1, FRAME);
    buf.px(x0, top + 2, FRAME);
    buf.px(x0 + 3, top + 1, FRAME);
    buf.px(x0 + 3, top + 2, FRAME);
    if (a.glasses === 'sun') buf.px(x0 + 1, top + 1, '#8c8aa0');
  }
  buf.span(13, 14, top + 1, FRAME);
}

export function drawJewelry(buf: PixelBuffer, a: Appearance, l: Layout): void {
  const c = a.jewelryColor;
  if (a.jewelry === 'earrings' || a.jewelry === 'both') {
    buf.px(7, l.hy + 6, c);
    buf.px(20, l.hy + 6, c);
  }
  if (a.jewelry === 'necklace' || a.jewelry === 'both') {
    buf.points([[12, 0], [15, 0], [13, 1], [14, 1]], c, 0, l.ty);
  }
}

/** Scarf tail hanging down the chest (under the arms). */
export function drawScarfTail(buf: PixelBuffer, a: Appearance, l: Layout): void {
  if (!a.scarf) return;
  const c = a.scarf;
  const x = l.torsoL + 2;
  for (let k = 2; k <= 5; k++) buf.span(x, x + 1, l.ty + k, k === 4 ? shade(c, 0.35) : c);
  buf.span(x, x + 1, l.ty + 6, shade(c, -0.2));
}

/** Scarf wrapped round the neck, just under the chin. */
export function drawScarfCollar(buf: PixelBuffer, a: Appearance, l: Layout): void {
  if (!a.scarf) return;
  const c = a.scarf;
  buf.span(l.torsoL, l.torsoR, l.ty, c);
  buf.span(l.torsoL + 1, l.torsoR - 1, l.ty + 1, shade(c, -0.15));
  buf.px(l.torsoL + 2, l.ty, shade(c, 0.35));
  buf.px(l.torsoR - 2, l.ty, shade(c, 0.35));
}

/** Seasonal headwear (domain/wardrobe.ts), drawn instead of `hat`. Uses `hatColor`. */
export function drawSeasonHat(buf: PixelBuffer, a: Appearance, l: Layout): void {
  const c = a.hatColor;
  const y = l.hy;
  switch (a.seasonHat) {
    case 'pompom':
      buf.span(9, 18, y - 2, c);
      buf.span(8, 19, y - 1, c);
      buf.span(7, 20, y, '#fbf6ee');
      buf.span(7, 20, y + 1, shade('#fbf6ee', -0.12));
      buf.span(11, 16, y - 1, shade(c, 0.25)); // stripe
      buf.span(12, 15, y - 4, '#fbf6ee');
      buf.span(12, 15, y - 3, '#fbf6ee');
      buf.span(13, 14, y - 5, '#fbf6ee');
      break;
    case 'earmuffs':
      buf.span(9, 18, y - 2, shade(c, -0.25));
      buf.px(8, y - 1, shade(c, -0.25));
      buf.px(19, y - 1, shade(c, -0.25));
      for (const x0 of [5, 20]) {
        buf.rect(x0, y + 3, 3, 4, c);
        buf.px(x0 + 1, y + 4, shade(c, 0.35));
      }
      break;
    case 'flowers': {
      const cols = ['#e8707f', '#f2c94c', '#f6f1e9', '#9fd0d8'];
      for (let x = 8; x <= 19; x++) buf.px(x, y - 1, x % 2 === 0 ? cols[(x / 2) % 4]! : '#6d8a6f');
      for (const x of [9, 13, 17]) buf.px(x, y - 2, cols[x % 4]!);
      break;
    }
    case 'straw':
      buf.span(9, 18, y - 3, c);
      buf.span(9, 18, y - 2, c);
      buf.span(9, 18, y - 1, '#d94a3a'); // band
      buf.span(6, 21, y, shade(c, -0.1));
      buf.px(5, y + 1, shade(c, -0.2));
      buf.px(22, y + 1, shade(c, -0.2));
      break;
    case 'sunhat':
      buf.span(10, 17, y - 3, c);
      buf.span(9, 18, y - 2, c);
      buf.span(9, 18, y - 1, '#e8707f'); // ribbon
      buf.span(4, 23, y, c);
      buf.span(3, 24, y + 1, shade(c, -0.15));
      buf.px(19, y - 2, '#e8707f');
      buf.px(20, y - 2, '#f4a8c0');
      break;
    case 'veil': {
      // A tiara and a long veil falling behind the head to the shoulders.
      const veil = '#fbf6ee';
      const fold = '#e6e0ea';
      for (let k = 0; k < 13; k++) {
        buf.px(6, y + k, k % 3 === 0 ? fold : veil);
        buf.px(7, y + k - 1, veil);
        buf.px(20, y + k - 1, veil);
        buf.px(21, y + k, k % 3 === 0 ? fold : veil);
      }
      buf.span(8, 19, y - 1, veil);
      for (const x of [10, 13, 14, 17]) buf.px(x, y - 2, '#f2c94c');
      buf.px(13, y - 3, '#bfe8ff');
      buf.px(14, y - 3, '#bfe8ff');
      break;
    }
    case 'beret':
      buf.span(10, 19, y - 2, c);
      buf.span(8, 20, y - 1, c);
      buf.span(8, 19, y, shade(c, -0.2));
      buf.px(14, y - 3, shade(c, -0.2));
      break;
    default:
      break;
  }
}
