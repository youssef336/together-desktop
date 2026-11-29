import type { Season, WeatherLevel } from '../domain/season';
import type { BitmapId } from '../pixel/effects';
import { bitmapCanvas } from '../pixel/effects';
import type { Box } from '../pixel/draw';

/**
 * Seasonal weather over the whole desktop: snow that piles up on the floor of the screen, autumn
 * leaves that gather in drifts, spring petals and butterflies, summer motes in the sun.
 *
 * Positions are CSS px of the world window; speeds scale with the pixel scale so it looks the same
 * at every size. The ground cover is a height map (sprite px per column) along the bottom edge.
 */

type Kind = 'snow' | 'leaf' | 'petal' | 'butterfly' | 'mote';

interface Flake {
  kind: Kind;
  bmp: BitmapId | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Sway phase. */
  ph: number;
  /** Size in sprite px (snow) or bitmap multiplier. */
  size: number;
  age: number;
  ttl: number;
  flip: boolean;
}

const LEAVES: BitmapId[] = ['leafOrange', 'leafRed', 'leafYellow'];
/** Max ground-cover heights, sprite px. */
export const SNOW_MAX = 8;
const LEAF_MAX = 3;
/** Column width, sprite px. */
const COL = 2;

export class Weather {
  season: Season | null = null;
  level: WeatherLevel = 'full';
  readonly flakes: Flake[] = [];
  /** Snow depth per column (sprite px). */
  snow = new Float32Array(0);
  leaves = new Float32Array(0);
  private view = { w: 0, h: 0 };
  private s = 3;
  private spawnDebt = 0;
  /** 0..1 — how hard it snows / blows right now. Drifts between calm and heavy spells. */
  intensity = 0.4;
  private spellLeft = 30;
  private spellTarget = 0.4;
  private wind = 0;
  private coverDirty = true;
  /** Spring: flowers that grow where they walk (x, which one, 0..1 grown). */
  readonly flowers: { x: number; kind: 0 | 1; grow: number }[] = [];
  /** True once the ground had real snow (the world reacts once per winter). */
  bigSnow = false;

  configure(season: Season | null, level: WeatherLevel, view: { w: number; h: number }, s: number): void {
    const resized = view.w !== this.view.w || view.h !== this.view.h || s !== this.s;
    const first = this.season === null && this.snow.length === 0;
    this.season = season;
    this.level = level;
    this.view = { ...view };
    this.s = s;
    if (resized) {
      const cols = Math.max(1, Math.ceil(view.w / (COL * s)));
      const keep = (old: Float32Array) => {
        const next = new Float32Array(cols);
        for (let i = 0; i < cols; i++) next[i] = old[Math.floor((i / cols) * old.length)] ?? 0;
        return next;
      };
      this.snow = keep(this.snow);
      this.leaves = keep(this.leaves);
      this.coverDirty = true;
    }
    if (level === 'off') this.flakes.length = 0;
    // Opening the app in winter / autumn: it has already been snowing (falling) for a while.
    if (first && level !== 'off') {
      for (let i = 0; i < this.snow.length; i++) {
        const wave = Math.sin(i * 0.21) * 0.5 + Math.sin(i * 0.07 + 1) * 0.6;
        if (season === 'winter') this.snow[i] = Math.max(0, 1.6 + wave);
        if (season === 'autumn') this.leaves[i] = Math.max(0, 0.6 + wave);
      }
      this.coverDirty = true;
    }
  }

  /** Something to animate (flakes in the air or cover still melting). */
  get active(): boolean {
    if (this.level === 'off') return false;
    // Summer only has a few motes now and then: no need to keep the clock fast for it.
    return this.flakes.length > 0 || (this.spawning && this.season !== 'summer') || this.melting;
  }

  private get spawning(): boolean {
    return this.season !== null && this.level !== 'off';
  }

  private get melting(): boolean {
    return (this.season !== 'winter' && this.maxOf(this.snow) > 0) || (this.season !== 'autumn' && this.maxOf(this.leaves) > 0) || this.flowers.some((f) => f.grow < 1);
  }

  private maxOf(a: Float32Array): number {
    let m = 0;
    for (const v of a) if (v > m) m = v;
    return m;
  }

  get groundY(): number {
    return this.view.h;
  }

  /** Average snow depth (sprite px). */
  get snowDepth(): number {
    if (!this.snow.length) return 0;
    let t = 0;
    for (const v of this.snow) t += v;
    return t / this.snow.length;
  }

  /** Average leaf-pile depth (sprite px). */
  get leafDepth(): number {
    if (!this.leaves.length) return 0;
    let t = 0;
    for (const v of this.leaves) t += v;
    return t / this.leaves.length;
  }

  /** Snow depth at a screen x. */
  snowAt(x: number): number {
    return this.snow[this.col(x)] ?? 0;
  }

  private col(x: number): number {
    return Math.max(0, Math.min(this.snow.length - 1, Math.floor(x / (COL * this.s))));
  }

  /** Scoops snow from around x (a snowball rolling, feet walking). Returns how much was taken. */
  take(x: number, amount: number, radiusCols = 2): number {
    const c = this.col(x);
    let got = 0;
    for (let i = c - radiusCols; i <= c + radiusCols; i++) {
      if (i < 0 || i >= this.snow.length) continue;
      const t = Math.min(this.snow[i]!, amount / (radiusCols * 2 + 1));
      this.snow[i]! -= t;
      got += t;
    }
    if (got > 0) this.coverDirty = true;
    return got;
  }

  /** Feet pressing a path through the snow and scattering the leaves (and, in spring, flowers spring up). */
  trample(x: number, dt: number): void {
    if (this.season === 'spring' && this.level !== 'off' && Math.random() < dt * 0.25 && this.flowers.length < 30) {
      if (!this.flowers.some((f) => Math.abs(f.x - x) < 6 * this.s)) {
        this.flowers.push({ x, kind: Math.random() < 0.5 ? 0 : 1, grow: 0 });
        this.coverDirty = true;
      }
    }
    const c = this.col(x);
    for (const arr of [this.snow, this.leaves]) {
      if (arr[c] !== undefined && arr[c]! > 1.5) {
        arr[c] = Math.max(1.5, arr[c]! - dt * 2);
        this.coverDirty = true;
      }
    }
  }

  /** Throws leaves up into the air from a pile (someone jumped in). */
  burstLeaves(x: number, rnd: () => number): void {
    const s = this.s;
    for (let i = 0; i < 14; i++) {
      this.flakes.push({
        kind: 'leaf', bmp: LEAVES[Math.floor(rnd() * 3)]!, x: x + (rnd() - 0.5) * 16 * s, y: this.groundY - 2 * s,
        vx: (rnd() - 0.5) * 60 * (s / 3), vy: -(60 + rnd() * 80) * (s / 3), ph: rnd() * 6, size: 1, age: 0, ttl: 12, flip: rnd() < 0.5,
      });
    }
    const c = this.col(x);
    for (let i = c - 4; i <= c + 4; i++) if (this.leaves[i] !== undefined) this.leaves[i] = Math.max(0, this.leaves[i]! - 2);
    this.coverDirty = true;
  }

  update(dt: number, rnd: () => number): boolean {
    if (this.level === 'off') return false;
    const s = this.s;
    const k = s / 3;
    // Calm and heavy spells.
    this.spellLeft -= dt;
    if (this.spellLeft <= 0) {
      const heavy = rnd() < 0.35;
      this.spellTarget = heavy ? 0.85 + rnd() * 0.15 : 0.15 + rnd() * 0.35;
      this.spellLeft = heavy ? 40 + rnd() * 60 : 60 + rnd() * 120;
    }
    this.intensity += (this.spellTarget - this.intensity) * Math.min(1, dt * 0.2);
    this.wind += ((this.intensity - 0.5) * 18 * Math.sin(this.spellLeft * 0.07) - this.wind) * Math.min(1, dt * 0.5);

    if (this.spawning) {
      this.spawnDebt += dt * this.rate();
      const cap = this.level === 'light' ? 30 : 90;
      while (this.spawnDebt >= 1) {
        this.spawnDebt -= 1;
        if (this.flakes.length < cap) this.spawn(rnd);
      }
    }

    const ground = this.groundY;
    for (let i = this.flakes.length - 1; i >= 0; i--) {
      const f = this.flakes[i]!;
      f.age += dt;
      if (f.kind === 'butterfly') {
        f.ph += dt * 3;
        f.vx += (rnd() - 0.5) * 120 * k * dt;
        f.vy += ((rnd() - 0.5) * 120 + Math.sin(f.ph) * 30) * k * dt;
        f.vx = Math.max(-40 * k, Math.min(40 * k, f.vx));
        f.vy = Math.max(-30 * k, Math.min(30 * k, f.vy));
        // Stay in the lower half of the screen, where they live.
        if (f.y < this.view.h * 0.45) f.vy += 30 * k * dt;
        if (f.y > ground - 10 * s) f.vy -= 60 * k * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.age > f.ttl || f.x < -30 || f.x > this.view.w + 30) this.flakes.splice(i, 1);
        continue;
      }
      if (f.kind === 'leaf' && f.vy < 0) f.vy += 160 * k * dt; // tossed up from a pile
      const sway = Math.sin(f.age * (f.kind === 'leaf' ? 2.2 : 1.6) + f.ph) * (f.kind === 'leaf' ? 22 : f.kind === 'petal' ? 14 : 8) * k;
      f.x += (f.vx + sway + this.wind * k) * dt;
      f.y += f.vy * dt;
      if (f.kind === 'leaf' && rnd() < dt * 1.5) f.flip = !f.flip;
      const covered = f.kind === 'snow' ? this.snowAt(f.x) * s : f.kind === 'leaf' ? (this.leaves[this.col(f.x)] ?? 0) * s : 0;
      if (f.kind === 'mote' ? f.age > f.ttl : f.y >= ground - covered) {
        if (f.kind === 'snow') this.land(this.snow, f.x, 0.3 * f.size, SNOW_MAX);
        if (f.kind === 'leaf' && f.vy > 0) this.land(this.leaves, f.x, 0.6, LEAF_MAX);
        this.flakes.splice(i, 1);
        continue;
      }
      if (f.x < -40 || f.x > this.view.w + 40 || f.age > f.ttl) this.flakes.splice(i, 1);
    }

    // Snow melts outside winter (and settles a little while it is calm); leaves rot away.
    const melt = this.season === 'winter' ? (this.intensity < 0.3 ? 0.004 : 0) : 0.06;
    const rot = this.season === 'autumn' ? 0 : 0.05;
    if (melt || rot) {
      for (let i = 0; i < this.snow.length; i++) {
        if (melt && this.snow[i]! > 0) {
          this.snow[i] = Math.max(0, this.snow[i]! - melt * dt);
          this.coverDirty = true;
        }
        if (rot && this.leaves[i]! > 0) {
          this.leaves[i] = Math.max(0, this.leaves[i]! - rot * dt);
          this.coverDirty = true;
        }
      }
    }
    // Flowers grow in spring and fade the rest of the year.
    for (let i = this.flowers.length - 1; i >= 0; i--) {
      const f = this.flowers[i]!;
      const g = f.grow;
      f.grow = this.season === 'spring' ? Math.min(1, g + dt * 0.25) : g - dt * 0.02;
      if (Math.floor(g * 3) !== Math.floor(f.grow * 3)) this.coverDirty = true;
      if (f.grow <= 0) {
        this.flowers.splice(i, 1);
        this.coverDirty = true;
      }
    }
    if (this.snowDepth > 3.2) this.bigSnow = true;
    if (this.season !== 'winter' && this.snowDepth < 0.3) this.bigSnow = false;
    return this.flakes.length > 0 || this.coverDirty;
  }

  /** Flakes per second for the season and the current spell. */
  private rate(): number {
    const lv = this.level === 'light' ? 0.35 : 1;
    switch (this.season) {
      case 'winter':
        return (3 + 22 * this.intensity) * lv;
      case 'autumn':
        return (0.8 + 4 * this.intensity) * lv;
      case 'spring':
        return (0.6 + 1.8 * this.intensity) * lv;
      case 'summer':
        return 0.5 * lv;
      default:
        return 0;
    }
  }

  private spawn(rnd: () => number): void {
    const s = this.s;
    const k = s / 3;
    const w = this.view.w;
    const x = -20 + rnd() * (w + 40) - this.wind * 4;
    switch (this.season) {
      case 'winter':
        this.flakes.push({
          kind: 'snow', bmp: rnd() < 0.12 ? 'flake' : null, x, y: -6, vx: 0, vy: (22 + rnd() * 26) * k * (0.8 + this.intensity * 0.5),
          ph: rnd() * 6, size: rnd() < 0.3 ? 2 : 1, age: 0, ttl: 120, flip: false,
        });
        break;
      case 'autumn':
        this.flakes.push({
          kind: 'leaf', bmp: LEAVES[Math.floor(rnd() * 3)]!, x, y: -8, vx: (rnd() - 0.3) * 10 * k, vy: (18 + rnd() * 14) * k,
          ph: rnd() * 6, size: 1, age: 0, ttl: 120, flip: rnd() < 0.5,
        });
        break;
      case 'spring': {
        // Mostly petals; now and then a butterfly flies in from the side.
        const fly = rnd() < 0.05 && this.flakes.filter((f) => f.kind === 'butterfly').length < 2;
        if (fly) this.butterfly(rnd);
        else {
          this.flakes.push({
            kind: 'petal', bmp: 'petal', x, y: -4, vx: (8 + rnd() * 12) * k, vy: (14 + rnd() * 10) * k,
            ph: rnd() * 6, size: 1, age: 0, ttl: 120, flip: rnd() < 0.5,
          });
        }
        break;
      }
      case 'summer': {
        if (rnd() < 0.08 && this.flakes.filter((f) => f.kind === 'butterfly').length < 1) this.butterfly(rnd);
        else {
          this.flakes.push({
            kind: 'mote', bmp: 'sunMote', x: rnd() * w, y: this.view.h * (0.55 + rnd() * 0.4), vx: 0, vy: -(4 + rnd() * 5) * k,
            ph: rnd() * 6, size: 0.7, age: 0, ttl: 4 + rnd() * 3, flip: false,
          });
        }
        break;
      }
    }
  }

  private butterfly(rnd: () => number): void {
    const s = this.s;
    const left = rnd() < 0.5;
    this.flakes.push({
      kind: 'butterfly', bmp: 'butterflyUp', x: left ? -10 : this.view.w + 10, y: this.view.h - (30 + rnd() * 60) * s,
      vx: (left ? 1 : -1) * 25 * (s / 3), vy: 0, ph: rnd() * 6, size: 1, age: 0, ttl: 25 + rnd() * 15, flip: false,
    });
  }

  private land(arr: Float32Array, x: number, amount: number, max: number): void {
    const c = this.col(x);
    // Snow slides off peaks: drop it on the lowest of the three columns under the flake.
    let best = c;
    for (const n of [c - 1, c + 1]) if (n >= 0 && n < arr.length && arr[n]! < arr[best]! - 0.4) best = n;
    arr[best] = Math.min(max, arr[best]! + amount);
    this.coverDirty = true;
  }

  /** Pre-drawn ground cover (rebuilt at most a few times a second, only when it changed). */
  private coverCanvas: HTMLCanvasElement | null = null;
  private coverBox: Box | null = null;
  private coverBuiltAt = -1;

  /** Ground cover, drawn under the characters: one blit. Returns the strip it covered. */
  drawGround(ctx: CanvasRenderingContext2D, time: number): Box | null {
    if (this.coverDirty && (time - this.coverBuiltAt > 0.4 || this.coverBuiltAt < 0 || time < this.coverBuiltAt)) {
      this.coverBuiltAt = time;
      this.coverDirty = false;
      this.buildCover();
    }
    const c = this.coverCanvas;
    const b = this.coverBox;
    if (!c || !b) return null;
    ctx.drawImage(c, b.x, b.y, b.w, b.h);
    return b;
  }

  private buildCover(): void {
    const g = this.groundY;
    const maxH = Math.ceil((SNOW_MAX + 1) * this.s) + 2;
    if (!this.coverCanvas) this.coverCanvas = document.createElement('canvas');
    const c = this.coverCanvas;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.ceil(this.view.w * dpr) || c.height !== Math.ceil(maxH * dpr)) {
      c.width = Math.ceil(this.view.w * dpr);
      c.height = Math.ceil(maxH * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.view.w, maxH);
    // Draw as if the ground line were at maxH, then place the strip at g - maxH.
    ctx.translate(0, maxH - g);
    const box = this.paintCover(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The canvas is at device pixels; it is drawn back at CSS size.
    this.coverBox = box ? { x: 0, y: g - maxH, w: this.view.w, h: maxH } : null;
  }

  private paintCover(ctx: CanvasRenderingContext2D): Box | null {
    const s = this.s;
    const cw = COL * s;
    const g = this.groundY;
    let top = Infinity;
    for (let i = 0; i < this.leaves.length; i++) {
      const hgt = Math.floor(this.leaves[i]!);
      if (hgt <= 0) continue;
      for (let r = 0; r < hgt; r++) {
        ctx.fillStyle = (i * 7 + r * 3) % 5 === 0 ? '#c8442f' : (i + r) % 3 === 0 ? '#f2c24c' : '#e07b2e';
        ctx.fillRect(i * cw, g - (r + 1) * s, cw, s);
      }
      top = Math.min(top, g - hgt * s);
    }
    for (let i = 0; i < this.snow.length; i++) {
      const hgt = Math.round(this.snow[i]! * 2) / 2;
      if (hgt < 0.5) continue;
      const y = Math.round(g - hgt * s);
      ctx.fillStyle = '#f4f8ff';
      ctx.fillRect(i * cw, y, cw, g - y);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(i * cw, y, cw, s);
      // A blue shadow on the right-hand side of each step down.
      const next = this.snow[i + 1] ?? 0;
      if (next < this.snow[i]! - 0.5) {
        ctx.fillStyle = '#c9dcf0';
        ctx.fillRect(i * cw + cw - Math.max(1, s / 2), y + s, Math.max(1, s / 2), g - y - s);
      }
      top = Math.min(top, y);
    }
    for (const f of this.flowers) {
      const img = bitmapCanvas(f.kind === 0 ? 'flower' : 'flowerBlue');
      const rows = Math.max(1, Math.ceil(img.height * Math.min(1, f.grow)));
      const ps = Math.max(2, Math.round(s * 0.8));
      // Grows from the stem up: draw only the bottom rows until it's fully out.
      ctx.drawImage(img, 0, img.height - rows, img.width, rows, Math.round(f.x - (img.width * ps) / 2), g - rows * ps, img.width * ps, rows * ps);
      top = Math.min(top, g - rows * ps);
    }
    if (top === Infinity) return null;
    return { x: 0, y: top - 2, w: this.view.w, h: g - top + 2 };
  }

  /** The things in the air, drawn over the characters. */
  drawAir(ctx: CanvasRenderingContext2D, time: number): Box[] {
    const s = this.s;
    const boxes: Box[] = [];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#ffffff';
    for (const f of this.flakes) {
      if (f.kind === 'snow' && !f.bmp) {
        const px = Math.max(2, Math.round((s * f.size) / 1.5));
        const x = Math.round(f.x);
        const y = Math.round(f.y);
        ctx.globalAlpha = 0.92;
        ctx.fillRect(x, y, px, px);
        boxes.push({ x: x - 1, y: y - 1, w: px + 2, h: px + 2 });
        continue;
      }
      let bmp = f.bmp!;
      if (f.kind === 'butterfly') bmp = Math.floor(time * 8 + f.ph) % 2 === 0 ? 'butterflyUp' : 'butterflyDown';
      const img = bitmapCanvas(bmp);
      const ps = Math.max(1, Math.round(s * (f.kind === 'snow' ? 0.6 : f.kind === 'mote' ? 0.6 : 0.75)));
      const w = img.width * ps;
      const h = img.height * ps;
      ctx.globalAlpha = f.kind === 'mote' ? Math.max(0, Math.min(1, Math.sin((f.age / f.ttl) * Math.PI))) * 0.8 : 1;
      const x = Math.round(f.x - w / 2);
      const y = Math.round(f.y - h / 2);
      if (f.flip) {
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

  clearAll(): void {
    this.flakes.length = 0;
    this.flowers.length = 0;
    this.snow.fill(0);
    this.leaves.fill(0);
    this.coverDirty = true;
  }
}
