import type { Season } from '../domain/season';

/**
 * The pieces you stack in each season and what three of them become:
 *   winter → snowballs → a snowman        summer → sand blocks → a sandcastle
 *   autumn → pumpkins → a jack-o'-lantern tower        spring → painted eggs → a Sham el-Nessim basket
 * Pieces are drawn as small 1× canvases (cached) and blitted at the pixel scale.
 */

export type Material = 'snow' | 'sand' | 'pumpkin' | 'egg';

export const MATERIAL_OF: Record<Season, Material> = { winter: 'snow', summer: 'sand', autumn: 'pumpkin', spring: 'egg' };

export const SEASON_OF: Record<Material, Season> = { snow: 'winter', sand: 'summer', pumpkin: 'autumn', egg: 'spring' };

const OUT = '#3a2a35';
const EGG_TINTS = [
  ['#f4a8c0', '#fbf6ee'],
  ['#9fd0d8', '#f8d86a'],
  ['#b8d8a8', '#e8707f'],
  ['#c9b3e0', '#fbf6ee'],
  ['#f8d86a', '#5b9fe0'],
];

/** Half the height of a piece (sprite px) for its radius. */
export function halfHeight(m: Material, r: number): number {
  return m === 'egg' ? r * 1.3 : m === 'sand' ? r * 0.8 : m === 'pumpkin' ? r * 0.85 : r;
}

/** How much a piece sinks into the one below (1 = none). */
export function overlap(m: Material): number {
  return m === 'sand' ? 1 : m === 'egg' ? 0.85 : 0.75;
}

const cache = new Map<string, HTMLCanvasElement>();

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** One piece, centred in its canvas. */
export function pieceCanvas(m: Material, radius: number, tint = 0): HTMLCanvasElement {
  const r = Math.round(radius);
  const key = `${m}|${r}|${m === 'egg' ? tint % EGG_TINTS.length : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const hh = Math.round(halfHeight(m, r));
  const w = r * 2 + 3;
  const h = hh * 2 + 3;
  const [c, ctx] = canvas(w, h);
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  const cx = w / 2;
  const cy = h / 2;
  if (m === 'sand') {
    // A block of packed sand (a bucket's worth), lighter on top.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        px(x, y, edge ? '#9a7a4a' : y < 2 ? '#f6dca4' : (x * 7 + y * 3) % 11 === 0 ? '#d9b475' : x > w - 4 ? '#d9b475' : '#e8c98a');
      }
    }
    cache.set(key, c);
    return c;
  }
  const [base, light, dark, line] =
    m === 'snow'
      ? ['#f1f6fc', '#ffffff', '#d4e3f2', '#8ea6bf']
      : m === 'pumpkin'
        ? ['#e8822e', '#f6a85a', '#c8601e', '#7a3a1a']
        : [EGG_TINTS[tint % EGG_TINTS.length]![0]!, '#ffffff', EGG_TINTS[tint % EGG_TINTS.length]![0]!, OUT];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - cx) / (r + 0.5);
      const dy = (y + 0.5 - cy) / (hh + 0.5);
      const d = Math.hypot(dx, dy);
      if (d > 1.08) continue;
      if (d > 0.95) {
        px(x, y, line);
        continue;
      }
      let col = dx + dy > 0.7 ? dark : dx + dy < -0.9 ? light : base;
      if (m === 'pumpkin' && r >= 3 && (Math.abs(dx) < 0.08 || Math.abs(Math.abs(dx) - 0.5) < 0.07)) col = dark; // ribs
      if (m === 'egg') {
        const t = EGG_TINTS[tint % EGG_TINTS.length]!;
        const band = Math.floor((dy + 1) * 3.5);
        if (band === 3) col = t[1]!;
        if (band === 2 && (x + tint) % 3 === 0) col = t[1]!;
      }
      px(x, y, col);
    }
  }
  cache.set(key, c);
  return c;
}

/** What three pieces become, in each language. */
export const RESULT_NAME: Record<Material, { en: string; eg: string }> = {
  snow: { en: 'a snowman', eg: 'رجل تلج' },
  sand: { en: 'a sandcastle', eg: 'قلعة رمل' },
  pumpkin: { en: 'a pumpkin tower', eg: 'برج قرع' },
  egg: { en: 'an Easter basket', eg: 'سلة شم النسيم' },
};

export const PIECE_NAME: Record<Material, { en: string; eg: string }> = {
  snow: { en: 'snowball', eg: 'كورة تلج' },
  sand: { en: 'sand block', eg: 'طوبة رمل' },
  pumpkin: { en: 'pumpkin', eg: 'قرعة' },
  egg: { en: 'egg', eg: 'بيضة' },
};

export const NAMES: Record<Material, { en: string[]; eg: string[] }> = {
  snow: { en: ['Frosty Jr.', 'Mr. Snow', 'Chilly', 'Snowy'], eg: ['تلجي', 'شوشو', 'عم تلج', 'بلبل'] },
  sand: { en: ['Castle Bello', 'Sandy Keep', 'Fort Malouka'], eg: ['قلعة بلو', 'قصر ملوكة', 'قلعة الرمل'] },
  pumpkin: { en: ['Jack', 'Pumpy', 'Mr. Orange'], eg: ['قرعون', 'أبو قرعة', 'برتقان'] },
  egg: { en: ['Our basket', 'The egg hunt'], eg: ['سلتنا', 'بيض شم النسيم'] },
};

export type DrawPx = (x: number, y: number, col: string, w?: number, h?: number) => void;

/** The source pile you pull pieces from (bottom of the screen): a heap, a bucket, a patch, a nest. */
export function sourceCanvas(m: Material): HTMLCanvasElement {
  const key = `source|${m}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rows: Record<Material, { rows: string[]; pal: Record<string, string> }> = {
    snow: {
      rows: ['......oooo......', '....ooWWWWoo....', '..ooWWWWLWWWoo..', '.oWWWLWWWWWWWLo.', 'oWWWWWWWWWLWWWWo', 'oLLLLLLLLLLLLLLo'],
      pal: { o: '#8ea6bf', W: '#ffffff', L: '#d4e3f2' },
    },
    sand: {
      rows: ['.........o......', '..oooo...o......', '.oRRRRo..o......', '.oRRRRo.oSo.....', '..oRRo...o......', '..oRRo.ooooo....', '.oSSSSSSSSSSSo..', 'oSSSDSSSSSDSSSSo', 'oooooooooooooooo'],
      pal: { o: OUT, R: '#e04848', S: '#e8c98a', D: '#c9a56a' },
    },
    pumpkin: {
      rows: ['...G.......G....', '..oGo.....oGo...', '.oOOOo...oOOOo..', 'oOoOOOo.oOoOOOo.', 'oOOoOOo.oOOoOOo.', '.oOOOo...oOOOo..', 'LLLLYLLLLLLRLLLL'],
      pal: { o: '#7a3a1a', O: '#e8822e', G: '#6d8a6f', L: '#c98b4b', Y: '#f2c24c', R: '#c8442f' },
    },
    egg: {
      rows: ['.....o..o.......', '..oo.oPoo.oo....', '.oPPoBBBooYYo...', 'oBWBoBWBoYWYo...', 'oPPPoBBBoYYYo...', 'NNNNNNNNNNNNNN..', '.NnNnNnNnNnNn...', '..NNNNNNNNNN....'],
      pal: { o: OUT, P: '#f4a8c0', B: '#9fd0d8', Y: '#f8d86a', W: '#fbf6ee', N: '#a8743a', n: '#c98b4b' },
    },
  };
  const def = rows[m];
  const w = Math.max(...def.rows.map((r) => r.length));
  const [c, ctx] = canvas(w, def.rows.length);
  def.rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const col = def.pal[ch];
      if (!col) return;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  cache.set(key, c);
  return c;
}
