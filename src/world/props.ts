import type { Actor } from '../engine/actor';
import { artCanvas, PROPS, type PropId as AnimalPropId } from '../pixel/animals';
import { bitmapCanvas, type BitmapId } from '../pixel/effects';
import type { Box } from '../pixel/draw';

export type PropId = AnimalPropId | 'hat';

/**
 * Things that appear in their story and seasons: a ring held up, a wedding cake, a stork flying
 * in with a bundle, a mango, a lantern. They can follow someone (held), fly, or fall.
 */
export interface PropItem {
  id: PropId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  ttl: number;
  /** Held: stays at this offset (sprite px) from the actor's feet, mirrored with their facing. */
  hold?: { actor: Actor; dx: number; dy: number };
  /** Stops falling at this y. */
  floor?: number;
  size: number;
}

export class Props {
  readonly items: PropItem[] = [];

  get active(): boolean {
    return this.items.length > 0;
  }

  add(id: PropId, x: number, y: number, seconds: number, opts: Partial<Omit<PropItem, 'id' | 'x' | 'y' | 'ttl'>> = {}): PropItem {
    const p: PropItem = { id, x, y, vx: 0, vy: 0, gravity: 0, ttl: seconds, size: 1, ...opts };
    this.items.push(p);
    return p;
  }

  remove(p: PropItem): void {
    const i = this.items.indexOf(p);
    if (i >= 0) this.items.splice(i, 1);
  }

  update(dt: number, s: number): void {
    for (const p of this.items) {
      p.ttl -= dt;
      if (p.hold) {
        p.x = p.hold.actor.x + p.hold.actor.facing * p.hold.dx * s;
        p.y = p.hold.actor.y - p.hold.dy * s;
        continue;
      }
      p.vy += p.gravity * (s / 3) * dt;
      p.x += p.vx * (s / 3) * dt;
      p.y += p.vy * (s / 3) * dt;
      if (p.floor !== undefined && p.y >= p.floor) {
        p.y = p.floor;
        p.vx = 0;
        p.vy = 0;
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i]!.ttl <= 0) this.items.splice(i, 1);
  }

  draw(ctx: CanvasRenderingContext2D, s: number): Box[] {
    const boxes: Box[] = [];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const p of this.items) {
      const img = p.id === 'hat' ? bitmapCanvas('hat' as BitmapId) : artCanvas(p.id, PROPS[p.id]);
      const ps = Math.max(2, Math.round(s * p.size));
      const w = img.width * ps;
      const h = img.height * ps;
      ctx.globalAlpha = Math.min(1, p.ttl / 0.4);
      const x = Math.round(p.x - w / 2);
      const y = Math.round(p.y - h);
      if (p.vx < 0) {
        ctx.save();
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.restore();
      } else ctx.drawImage(img, x, y, w, h);
      boxes.push({ x: x - 2, y: y - 2, w: w + 4, h: h + 4 });
    }
    ctx.restore();
    return boxes;
  }
}
