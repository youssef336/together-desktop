// Renders Bello and Malouka in their own look and in each season's clothes: `pnpm seasons [out.png]`.
import { writeFileSync } from 'node:fs';
import type { Appearance } from '../src/domain/appearance';
import { SEASONS } from '../src/domain/season';
import { BELLO, MALOUKA } from '../src/domain/templates';
import { dressFor } from '../src/domain/wardrobe';
import { composeCharacter } from '../src/pixel/compose';
import { SPRITE_H, SPRITE_W } from '../src/pixel/layout';
import { pose } from '../src/pixel/pose';
import { encodePng } from './png';

const SCALE = 5;
const columns = [null, ...SEASONS] as const;
const rows: Appearance[] = [BELLO, MALOUKA];

const W = columns.length * SPRITE_W * SCALE;
const H = rows.length * SPRITE_H * SCALE;
const rgba = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) rgba.set([0xf7, 0xf0, 0xe8, 0xff], i * 4);

rows.forEach((own, row) => {
  columns.forEach((season, col) => {
    const buf = composeCharacter(dressFor(own, season), pose({}));
    for (let y = 0; y < SPRITE_H; y++) {
      for (let x = 0; x < SPRITE_W; x++) {
        const c = buf.get(x, y);
        if (!c) continue;
        const n = parseInt(c.slice(1), 16);
        for (let dy = 0; dy < SCALE; dy++) {
          for (let dx = 0; dx < SCALE; dx++) {
            const px = col * SPRITE_W * SCALE + x * SCALE + dx;
            const py = row * SPRITE_H * SCALE + y * SCALE + dy;
            rgba.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], (py * W + px) * 4);
          }
        }
      }
    }
  });
});

const out = process.argv[2] ?? 'docs/seasons.png';
writeFileSync(out, encodePng(rgba, W, H));
console.log(`wrote ${out} (${W}×${H}) — columns: own look, ${SEASONS.join(', ')}`);
