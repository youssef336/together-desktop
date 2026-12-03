import { bitmapCanvas } from '../pixel/effects';
import { type Box, bodyBox, drawCharacter } from '../pixel/draw';
import { world as native, type HitRect } from '../platform/bridge';
import { drawBubble, layoutBubble } from './bubbles';
import type { World } from './runtime';

const pad = (b: Box, p: number): Box => ({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p });

/**
 * Draws the world onto one full-window canvas. Only the regions drawn last frame and this frame
 * are cleared, so an idle couple costs two small blits a few times per second.
 */
export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  view = { w: 0, h: 0 };
  dpr = 1;
  dirty = true;
  private prev: Box[] = [];
  private lastHit = '';
  /** Extra interactive regions by owner (menu, choice bubble, game HUD). */
  readonly extraHit = new Map<string, HitRect[]>();
  /** True while a game wants every click in the window. */
  captureAll = false;
  private offset = { x: 0, y: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly world: World,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize(): void {
    this.dpr = window.devicePixelRatio || 1;
    this.view = { w: window.innerWidth, h: window.innerHeight };
    this.canvas.width = Math.round(this.view.w * this.dpr);
    this.canvas.height = Math.round(this.view.h * this.dpr);
    this.canvas.style.width = `${this.view.w}px`;
    this.canvas.style.height = `${this.view.h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.view.w, this.view.h);
    this.prev = [];
    this.dirty = true;
  }

  /** Screen shake: moves the canvas itself, so dirty rects and hitboxes stay put. */
  setOffset(o: { x: number; y: number }): void {
    if (o.x === this.offset.x && o.y === this.offset.y) return;
    this.offset = { ...o };
    this.canvas.style.transform = o.x || o.y ? `translate(${o.x}px, ${o.y}px)` : '';
  }

  render(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const { ctx, world } = this;
    for (const b of this.prev) ctx.clearRect(b.x, b.y, b.w, b.h);
    const drawn: Box[] = [];
    const hits: HitRect[] = [...this.extraHit.values()].flat();
    if (this.captureAll) hits.push({ x: 0, y: 0, w: this.view.w, h: this.view.h });
    const s = world.scale;

    if (!world.settings?.hidden) {
      if (world.screenFx.active) {
        // The tint covers the whole screen (under everything); it never takes clicks.
        ctx.clearRect(0, 0, this.view.w, this.view.h);
        const shown = world.actors.filter((a) => !a.hidden);
        const focus = shown.length ? { x: shown.reduce((t, a) => t + a.x, 0) / shown.length, y: Math.min(...shown.map((a) => a.y)) - 20 * s } : null;
        world.screenFx.draw(ctx, this.view, focus, world.time);
        drawn.push({ x: 0, y: 0, w: this.view.w, h: this.view.h });
      }
      const sceneBox = world.game ? null : world.scene.draw(ctx, world.time);
      if (sceneBox) {
        drawn.push(pad(sceneBox, 2));
        hits.push(sceneBox);
      }
      // Snow and leaves on the floor of the screen (under everyone), then snowballs and snowmen.
      const ground = world.weather.level === 'off' ? null : world.weather.drawGround(ctx, world.time);
      if (ground) drawn.push(ground);
      if (world.toys.any && !world.game) {
        const toys = world.toys.draw(ctx, world.time);
        drawn.push(...toys.boxes);
        hits.push(...toys.hits);
      }
      if (!world.game && world.occasions.current) drawn.push(...world.occasions.draw(ctx));
      if (world.animals.any && !world.game) {
        const zoo = world.animals.draw(ctx, this.view);
        drawn.push(...zoo.boxes);
        hits.push(...zoo.hits);
      }
      const actors = [...world.actors].filter((a) => !a.hidden).sort((a, b) => a.y - b.y);
      for (const a of actors) {
        const frame = a.animator.frame();
        const look = a.look !== 0 ? a.look : frame.pose.look;
        drawn.push(pad(drawCharacter(ctx, world.lookOf(a), frame, a.x, a.y, s, a.facing, { look }), 2));
        hits.push(bodyBox(a.x, a.y - (frame.lift ?? 0) * s, s, frame.lie));
      }
      if (!world.game) {
        for (const kid of world.story.kids) {
          const k = kid.draw(ctx, this.view);
          drawn.push(...k.boxes);
          hits.push(...k.hits);
        }
        const suitor = world.story.suitors.draw(ctx, this.view);
        drawn.push(...suitor.boxes);
        hits.push(...suitor.hits);
        if (world.props.active) drawn.push(...world.props.draw(ctx, s));
        if (world.closeness.star) {
          drawn.push(...world.closeness.drawStar(ctx));
          const hb = world.closeness.hitBox;
          if (hb) hits.push(hb);
        }
      }
      for (const t of world.projectiles.items) {
        const img = bitmapCanvas(t.item);
        const ps = Math.max(2, Math.round(s * 0.85));
        const w = img.width * ps;
        const h = img.height * ps;
        ctx.save();
        ctx.globalAlpha = t.alpha;
        ctx.imageSmoothingEnabled = false;
        ctx.translate(Math.round(t.x), Math.round(t.y));
        ctx.rotate(t.angle);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
        const r = Math.hypot(w, h) / 2;
        drawn.push(pad({ x: t.x - r, y: t.y - r, w: 2 * r, h: 2 * r }, 2));
      }
      for (const p of world.particles.items) {
        const img = bitmapCanvas(p.bmp);
        const alpha = Math.min(1, (p.ttl - p.age) / (p.pop ? 0.15 : 0.5));
        const grow = p.pop ? Math.min(1, 0.4 + (p.age / 0.15) * 0.6) : 1;
        const ps = Math.max(2, Math.round(s * 0.75 * p.size * grow));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.imageSmoothingEnabled = false;
        const box = { x: Math.round(p.x - (img.width * ps) / 2), y: Math.round(p.y - img.height * ps), w: img.width * ps, h: img.height * ps };
        ctx.drawImage(img, box.x, box.y, box.w, box.h);
        ctx.restore();
        drawn.push(pad(box, 2));
      }
      if (world.weather.flakes.length) drawn.push(...world.weather.drawAir(ctx, world.time));
      if (world.whip.on || world.whip.active) drawn.push(...world.whip.draw(ctx));
      if (world.game?.draw) drawn.push(...world.game.draw(ctx));
      const bubbles: Box[] = [];
      // A bubble still shows from inside the dust cloud (the cursing has to be seen).
      for (const a of [...world.actors].sort((p, q) => p.y - q.y)) {
        if (!a.bubble) continue;
        const frame = a.animator.frame();
        const top = frame.lie ? a.y - 18 * s : a.y - (frame.lift ?? 0) * s - 36 * s;
        const layout = layoutBubble(ctx, a.bubble.text, a.x, top, a.y, s, this.view);
        // Two bubbles at once (a game reveal): stack instead of overlapping.
        for (const other of bubbles) {
          if (layout.x < other.x + other.w && layout.x + layout.w > other.x && layout.y < other.y + other.h && layout.y + layout.h > other.y) {
            layout.y = other.y - layout.h - 6 * s;
          }
        }
        const alpha = Math.min(1, a.bubble.ttl / 0.4);
        const box = drawBubble(ctx, layout, alpha);
        bubbles.push(layout);
        drawn.push(pad(box, 2));
      }
    }
    if (!world.settings?.hidden && world.fightHud.active) {
      for (const b of world.fightHud.draw(ctx, this.view, s, world.time)) drawn.push(pad(b, 4));
    }
    this.prev = drawn;
    this.reportHits(hits);
  }

  private reportHits(hits: HitRect[]): void {
    // A little margin so a quick move-and-click still lands (the Rust loop polls the cursor).
    const m = 10;
    const rounded = hits.map((h) => ({ x: Math.round(h.x - m), y: Math.round(h.y - m), w: Math.round(h.w + 2 * m), h: Math.round(h.h + 2 * m) }));
    const json = JSON.stringify(rounded);
    if (json === this.lastHit) return;
    this.lastHit = json;
    void native.setHitboxes(rounded);
  }

  hitTest(x: number, y: number): string | null {
    const s = this.world.scale;
    const actors = [...this.world.actors].filter((a) => !a.hidden).sort((a, b) => b.y - a.y);
    for (const a of actors) {
      const f = a.animator.frame();
      const b = bodyBox(a.x, a.y - (f.lift ?? 0) * s, s, f.lie);
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return a.id;
    }
    return null;
  }
}
