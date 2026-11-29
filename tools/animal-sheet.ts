// Renders every animal in every pose, and the props: `pnpm animals [out.png]`.
import { writeFileSync } from 'node:fs';
import { animalBitmap, type Bitmap, PROPS, SPECIES } from '../src/pixel/animals';
import { encodePng } from './png';

const SCALE = 6;
const CELL = 26;
const poses = ['walk1', 'walk2', 'sit', 'sleep', 'act'] as const;
const rows: Bitmap[][] = SPECIES.map((s) => [...poses.map((p) => animalBitmap(s, p)), ...(s === 'pigeon' ? [animalBitmap(s, 'walk1', true)] : [])]);
rows.push(Object.values(PROPS).slice(0, 6));
rows.push(Object.values(PROPS).slice(6));
const cols = Math.max(...rows.map((r) => r.length));
const W = cols * CELL * SCALE;
const H = rows.length * CELL * SCALE;
const rgba = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) rgba.set([0x9f, 0xc4, 0xd8, 0xff], i * 4);
rows.forEach((row, r) =>
  row.forEach((bmp, c) =>
    bmp.rows.forEach((line, y) =>
      [...line].forEach((ch, x) => {
        const col = bmp.palette[ch];
        if (!col) return;
        const n = parseInt(col.slice(1, 7), 16);
        for (let dy = 0; dy < SCALE; dy++)
          for (let dx = 0; dx < SCALE; dx++) {
            const px = (c * CELL + 2 + x) * SCALE + dx;
            const py = (r * CELL + 2 + y) * SCALE + dy;
            rgba.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], (py * W + px) * 4);
          }
      }),
    ),
  ),
);
const out = process.argv[2] ?? 'docs/animals.png';
writeFileSync(out, encodePng(rgba, W, H));
console.log(`wrote ${out}`);
