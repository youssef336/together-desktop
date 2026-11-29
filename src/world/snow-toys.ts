import { L, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import { bodyBox, type Box } from '../pixel/draw';
import type { HitRect } from '../platform/bridge';
import type { World } from './runtime';

/**
 * Winter toys made of the snow that piles up on the floor of the screen.
 *
 * - They roll snowballs now and then (the ball grows as it rolls over deep snow).
 * - You can pick a ball up and roll it yourself along the snow to make it bigger.
 * - Drop a smaller ball on a bigger one to stack them; three make a snowman, and they come over
 *   to give it a carrot nose and a scarf. Then they play with it (hug it, dance with it, and now
 *   and then knock its head off with a snowball).
 * - Drop or fling a ball at one of them: a direct hit.
 * - Out of winter, it all melts.
 *
 * Positions are CSS px; ball radii are sprite px.
 */

export interface Stack {
  id: number;
  x: number;
  /** Bottom of the lowest ball (screen px). */
  y: number;
  /** Radii bottom → top, sprite px. */
  balls: number[];
  vx: number;
  vy: number;
  airborne: boolean;
  /** Snowman dressing, once three balls are stacked. */
  nose: boolean;
  scarf: string | null;
  hat: boolean;
  /** Seconds left of a little shake (clicked, hit). */
  wobble: number;
  name: string;
}

interface Held {
  r: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  vx: number;
  vy: number;
}

interface Rolling {
  actor: Actor;
  stack: Stack;
}

const MIN_R = 2;
const MAX_R = 7;
const MAX_STACKS = 6;
const SNOWMAN_NAMES = { en: ['Frosty Jr.', 'Mr. Snow', 'Chilly', 'Snowy'], eg: ['تلجي', 'شوشو', 'عم تلج', 'بلبل'] };

let nextId = 1;
const ballCache = new Map<number, HTMLCanvasElement>();

/** A pixel circle of radius r (sprite px) with a soft blue shade and an outline. */
function ballCanvas(r: number): HTMLCanvasElement {
  const key = Math.round(r);
  const hit = ballCache.get(key);
  if (hit) return hit;
  const d = key * 2 + 3;
  const c = document.createElement('canvas');
  c.width = d;
  c.height = d;
  const ctx = c.getContext('2d')!;
  const cx = d / 2;
  for (let y = 0; y < d; y++) {
    for (let x = 0; x < d; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cx;
      const dist = Math.hypot(dx, dy);
      if (dist > key + 1) continue;
      if (dist > key) ctx.fillStyle = '#8ea6bf';
      else if (dx + dy > key * 0.7) ctx.fillStyle = '#d4e3f2';
      else if (dx + dy < -key * 0.9) ctx.fillStyle = '#ffffff';
      else ctx.fillStyle = '#f1f6fc';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ballCache.set(key, c);
  return c;
}

export class SnowToys {
  readonly stacks: Stack[] = [];
  held: Held | null = null;
  private rolling: Rolling | null = null;
  private rollAt = 25;
  private playAt = 90;

  constructor(private readonly w: World) {}

  get active(): boolean {
    return this.held !== null || this.rolling !== null || this.stacks.some((s) => s.airborne || s.wobble > 0);
  }

  get any(): boolean {
    return this.stacks.length > 0 || this.held !== null;
  }

  get snowman(): Stack | undefined {
    return this.stacks.find((s) => s.balls.length === 3);
  }

  private get s(): number {
    return this.w.scale;
  }

  private ground(x: number): number {
    return this.w.weather.groundY - Math.min(3, this.w.weather.snowAt(x)) * this.s;
  }

  /** Centre of each ball of a stack, bottom → top. */
  private centres(st: Stack): { x: number; y: number; r: number }[] {
    const s = this.s;
    const out: { x: number; y: number; r: number }[] = [];
    let y = st.y;
    st.balls.forEach((r, i) => {
      const cy = i === 0 ? y - r * s : y - r * s * 0.75;
      out.push({ x: st.x, y: cy, r });
      y = cy - r * s * 0.75;
    });
    return out;
  }

  private box(st: Stack): Box {
    const c = this.centres(st);
    const top = c[c.length - 1]!;
    const s = this.s;
    const r0 = st.balls[0]! * s;
    const yTop = top.y - top.r * s - (st.hat ? 6 * s : 2 * s);
    // Stick arms on a snowman reach out to the sides.
    const reach = st.balls.length === 3 ? r0 + 6 * s : r0 + 2 * s;
    return { x: st.x - reach, y: yTop, w: reach * 2, h: st.y - yTop + 2 };
  }

  hitTest(x: number, y: number): Stack | null {
    for (let i = this.stacks.length - 1; i >= 0; i--) {
      const st = this.stacks[i]!;
      const b = this.box(st);
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return st;
    }
    return null;
  }

  // ── Your hands ─────────────────────────────────────────────────────────
  /** Picks up the top ball of a stack. */
  grab(st: Stack, x: number, y: number): void {
    if (this.rolling?.stack === st) this.stopRolling();
    const wasSnowman = st.balls.length === 3;
    const r = st.balls.pop()!;
    if (wasSnowman) {
      st.nose = false;
      st.scarf = null;
      st.hat = false;
      this.react('broke');
    }
    if (st.balls.length === 0) this.remove(st);
    this.held = { r, x, y, lastX: x, lastY: y, vx: 0, vy: 0 };
  }

  drag(x: number, y: number, dt: number): void {
    const h = this.held;
    if (!h) return;
    const k = Math.max(0.016, dt);
    h.vx = h.vx * 0.6 + ((x - h.lastX) / k) * 0.4;
    h.vy = h.vy * 0.6 + ((y - h.lastY) / k) * 0.4;
    // Rolled along the snow, it picks some up and grows.
    const g = this.ground(x);
    if (y > g - (h.r + 3) * this.s && h.r < MAX_R) {
      const got = this.w.weather.take(x, Math.abs(x - h.lastX) / this.s * 0.04, 1);
      h.r = Math.min(MAX_R, h.r + got * 0.22);
    }
    h.lastX = x;
    h.lastY = y;
    h.x = x;
    h.y = Math.min(y, g - h.r * this.s);
  }

  /** Lets go: onto another ball (a stack), onto someone (a hit), or onto the snow. */
  drop(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const s = this.s;
    // Onto someone's head?
    const target = this.actorAt(h.x, h.y);
    if (target && Math.hypot(h.vx, h.vy) < 1400) {
      this.hit(target, h.x, h.y);
      return;
    }
    // Onto a stack: smaller (or the same size) goes on top, up to three.
    for (const st of this.stacks) {
      if (st.airborne || st.balls.length >= 3) continue;
      const c = this.centres(st);
      const top = c[c.length - 1]!;
      if (Math.abs(h.x - st.x) > top.r * s * 1.4) continue;
      if (h.y > top.y + top.r * s) continue;
      if (h.r > top.r + 0.6) continue;
      st.balls.push(h.r);
      st.wobble = 0.4;
      this.w.effect('snowpoof', st.x, top.y - top.r * s, 0.1);
      if (st.balls.length === 3) this.born(st);
      return;
    }
    // Onto the snow (thrown if you flung it).
    const st = this.add(h.x, h.y + h.r * s, h.r);
    st.airborne = true;
    st.vx = Math.max(-1400, Math.min(1400, h.vx));
    st.vy = Math.max(-1400, Math.min(1400, h.vy));
  }

  /** A click without a drag: it wobbles, and someone says something about it. */
  click(st: Stack): void {
    st.wobble = 0.5;
    const c = this.centres(st);
    this.w.effect('sparkle', st.x, c[c.length - 1]!.y - this.s * 6, 0.6);
    const a = this.nearestFree(st.x);
    if (a) {
      if (st.balls.length === 3) this.w.say(a, pick({ en: [`That's ${st.name} ⛄`, `Hi ${st.name}!`], eg: [`ده ${st.name} صاحبنا ⛄`, `إزيك يا ${st.name}!`] }, this.w.rnd));
      else if (st.balls.length === 2) this.w.say(a, L('One more for a head! ⛄', 'ناقص راس! ⛄'));
      else this.w.say(a, L('Roll it in the snow! ❄️', 'دحرجها في التلج تكبر! ❄️'));
    }
    this.w.kick();
  }

  // ── The world ──────────────────────────────────────────────────────────
  update(dt: number): boolean {
    const w = this.w;
    const s = this.s;
    let changed = this.held !== null;
    const winter = w.season === 'winter';
    for (const st of [...this.stacks]) {
      if (st.wobble > 0) {
        st.wobble = Math.max(0, st.wobble - dt);
        changed = true;
      }
      if (st.airborne) {
        st.vy += 2200 * (s / 3) * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.vx *= 1 - Math.min(1, dt * 0.8);
        const { w: vw } = w.renderer.view;
        if (st.x < 10 || st.x > vw - 10) {
          st.x = Math.max(10, Math.min(vw - 10, st.x));
          st.vx = -st.vx * 0.4;
        }
        const r = st.balls[0]! * s;
        const hitActor = this.actorAt(st.x, st.y - r);
        if (hitActor && Math.hypot(st.vx, st.vy) > 300) {
          this.remove(st);
          this.hit(hitActor, st.x, st.y - r);
          continue;
        }
        const g = this.ground(st.x);
        if (st.y >= g) {
          st.y = g;
          st.airborne = false;
          st.vx = 0;
          st.vy = 0;
          w.effect('snowpoof', st.x, g, 0.1);
        }
        changed = true;
      } else if (!winter) {
        // Melting.
        st.balls = st.balls.map((r) => r - dt * 0.05).filter((r) => r >= 1.5);
        if (st.balls.length < 3) {
          st.nose = false;
          st.scarf = null;
          st.hat = false;
        }
        if (st.balls.length === 0) this.remove(st);
        changed = true;
      } else {
        const g = this.ground(st.x);
        if (Math.abs(st.y - g) > 0.5) {
          st.y = g;
          changed = true;
        }
      }
    }
    if (this.rolling) {
      changed = true;
      this.updateRolling(dt);
    } else if (winter && !w.runner && !w.game && !w.scene.active) {
      // (In a scene they live on its floor, away from the snow on the screen's edge.)
      if (w.time >= this.rollAt) this.maybeRoll();
      else if (this.snowman && w.time >= this.playAt) this.playWithSnowman();
    }
    return changed;
  }

  // ── They roll balls themselves ─────────────────────────────────────────
  private maybeRoll(): void {
    const w = this.w;
    this.rollAt = w.time + 35 + w.rnd() * 50;
    if (w.weather.snowDepth < 2.4 || this.stacks.length >= MAX_STACKS) return;
    if (this.stacks.filter((st) => st.balls.length < 3).length >= 3) return;
    const a = this.free()[Math.floor(w.rnd() * this.free().length)];
    if (!a) return;
    const { left, right } = w.bounds;
    const dir = a.x < (left + right) / 2 ? 1 : -1;
    const dist = w.px(40 + w.rnd() * 60);
    const tx = Math.max(left, Math.min(right, a.x + dir * dist));
    const st = this.add(a.x + dir * w.px(8), this.ground(a.x), MIN_R);
    a.walkTo(tx, a.y, { then: 'happy' });
    a.mode = 'busy'; // free behaviour leaves them alone (we move them ourselves)
    a.facing = dir as 1 | -1;
    a.animator.play('walk', { force: true, speed: 0.7 });
    this.rolling = { actor: a, stack: st };
    if (w.rnd() < 0.6) w.say(a, pick({ en: ['Let me roll a big one ❄️', 'Snowball time!'], eg: ['هعمل كورة كبيرة ❄️', 'وقت الكور!'] }, w.rnd));
  }

  private updateRolling(dt: number): void {
    const w = this.w;
    const r = this.rolling!;
    const a = r.actor;
    const st = r.stack;
    if (!this.stacks.includes(st) || a.mode !== 'busy' || !a.target) {
      this.stopRolling();
      return;
    }
    // Walk by hand (Actor.move skips 'busy').
    const dx = a.target.x - a.x;
    const step = a.speed * 0.6 * (this.s / 3) * dt;
    if (Math.abs(dx) <= step) {
      a.x = a.target.x;
      this.stopRolling();
      return;
    }
    a.x += Math.sign(dx) * step;
    st.x = a.x + a.facing * (st.balls[0]! + 5) * this.s;
    const got = w.weather.take(st.x, step / this.s * 0.05, 1);
    st.balls[0] = Math.min(MAX_R - 1, st.balls[0]! + got * 0.2);
    st.y = this.ground(st.x);
    w.weather.trample(a.x, dt);
  }

  private stopRolling(): void {
    const r = this.rolling;
    this.rolling = null;
    if (!r || r.actor.mode !== 'busy') return;
    r.actor.mode = 'free';
    r.actor.stop('happy');
    r.actor.nextThinkAt = this.w.time + 4;
  }

  // ── Snowman ────────────────────────────────────────────────────────────
  private born(st: Stack): void {
    const w = this.w;
    st.name = pick(SNOWMAN_NAMES, w.rnd);
    w.effect('sparkle', st.x, this.box(st).y, 1.2);
    const [a, b] = this.free();
    if (!a) {
      st.nose = true;
      return;
    }
    for (const x of [a, b]) if (x) { x.faceTowards({ x: st.x } as Actor); x.animator.play('cheer', { force: true }); }
    w.say(a, pick({ en: [`A snowman! Let's call him ${st.name} ⛄`, 'We made a snowman! ⛄'], eg: [`رجل تلج! هنسميه ${st.name} ⛄`, 'عملنا رجل تلج! ⛄'] }, w.rnd));
    // One of them walks over to give it a nose and a scarf.
    const dresser = b ?? a;
    const side = dresser.x < st.x ? -1 : 1;
    const tx = st.x + side * (st.balls[0]! + 9) * this.s;
    window.setTimeout(() => {
      if (!this.stacks.includes(st) || st.balls.length < 3 || dresser.mode !== 'free') {
        st.nose = true;
        return;
      }
      dresser.walkTo(tx, dresser.y, { then: 'happy' });
      dresser.nextThinkAt = w.time + 20;
      const ms = (Math.abs(tx - dresser.x) / (dresser.speed * (this.s / 3))) * 1000 + 400;
      window.setTimeout(() => {
        if (!this.stacks.includes(st) || st.balls.length < 3) return;
        dresser.faceTowards({ x: st.x } as Actor);
        st.nose = true;
        st.scarf = w.lookOf(dresser).scarf ?? '#d94a3a';
        st.hat = true;
        st.wobble = 0.5;
        w.effect('sparkle', st.x, this.box(st).y, 1);
        w.say(dresser, pick({ en: ['A carrot nose and my scarf 🥕🧣', 'Now you look sharp!'], eg: ['جزرة وكوفيتي 🥕🧣', 'كده بقيت شيك!'] }, w.rnd));
        w.kick();
      }, ms);
    }, 1800);
    this.playAt = w.time + 60;
  }

  /** Now and then they play with the snowman. */
  private playWithSnowman(): void {
    const w = this.w;
    const man = this.snowman!;
    this.playAt = w.time + 70 + w.rnd() * 80;
    const free = this.free();
    const a = free[Math.floor(w.rnd() * free.length)];
    if (!a) return;
    const side = a.x < man.x ? -1 : 1;
    const near = man.x + side * (man.balls[0]! + 9) * this.s;
    const roll = w.rnd();
    const arrive = (fn: () => void) => {
      a.walkTo(near, a.y);
      a.nextThinkAt = w.time + 25;
      const ms = (Math.abs(near - a.x) / (a.speed * (this.s / 3))) * 1000 + 300;
      window.setTimeout(() => {
        if (!this.stacks.includes(man) || man.balls.length < 3 || a.mode !== 'free') return;
        a.faceTowards({ x: man.x } as Actor);
        fn();
        w.kick();
      }, ms);
    };
    if (roll < 0.35) {
      arrive(() => {
        a.animator.play('hug', { force: true, then: 'hug' });
        w.effect('hearts', man.x - side * this.s * 4, this.box(man).y + this.s * 4, 2);
        w.say(a, pick({ en: [`I love you ${man.name} ⛄`, 'So cold… so cute'], eg: [`بحبك يا ${man.name} ⛄`, 'ساقع… بس عسول'] }, w.rnd));
        window.setTimeout(() => a.mode === 'free' && a.stop('happy'), 2600);
      });
    } else if (roll < 0.6) {
      arrive(() => {
        a.animator.play('dance', { force: true, then: 'dance' });
        man.wobble = 2.5;
        w.effect('note', man.x, this.box(man).y, 2.5);
        window.setTimeout(() => a.mode === 'free' && a.stop('happy'), 2800);
      });
    } else if (roll < 0.85 && free.length === 2) {
      // Knock its head off with a snowball. The other one is not amused.
      const other = free.find((x) => x !== a)!;
      a.faceTowards({ x: man.x } as Actor);
      a.animator.play('windup', { force: true, then: 'windup' });
      window.setTimeout(() => {
        if (!this.stacks.includes(man) || man.balls.length < 3) return a.stop();
        a.animator.play('throw', { force: true, then: 'idle' });
        const head = this.centres(man)[2]!;
        w.toss({ item: 'snowball', from: { x: a.x + a.facing * w.px(8), y: a.y - w.px(30) }, to: { x: head.x, y: head.y }, seconds: 0.5, arc: 10, land: 'splat', floor: man.y });
        window.setTimeout(() => {
          if (!this.stacks.includes(man) || man.balls.length < 3) return;
          const r = man.balls.pop()!;
          man.nose = false;
          man.hat = false;
          const fallen = this.add(man.x, head.y, r);
          fallen.airborne = true;
          fallen.vx = (man.x > a.x ? 1 : -1) * 260 * (this.s / 3);
          fallen.vy = -300 * (this.s / 3);
          w.effect('snowpoof', head.x, head.y, 0.1);
          w.say(a, L('Oops 😅', 'أوبس 😅'));
          other.faceTowards(a);
          other.animator.play('pout', { force: true });
          window.setTimeout(() => w.say(other, pick({ en: [`Why?! Poor ${man.name} 😭`, 'You monster!'], eg: [`ليه كده؟! يا حرام يا ${man.name} 😭`, 'يا شرير!'] }, w.rnd)), 700);
          w.kick();
        }, 520);
        w.kick();
      }, 700);
    } else {
      arrive(() => {
        a.animator.play('talk', { force: true, then: 'idle' });
        w.say(a, pick({ en: [`Cold today, ${man.name}?`, `${man.name}, you never talk back…`], eg: [`بردان يا ${man.name}؟`, `يا ${man.name} إنت مش بترد ليه…`] }, w.rnd));
      });
    }
  }

  // ── Hits ───────────────────────────────────────────────────────────────
  private hit(a: Actor, x: number, y: number): void {
    const w = this.w;
    w.effect('snowpoof', x, y, 0.1);
    if (a.mode === 'free') {
      a.animator.play('hurt', { force: true, then: 'idle' });
      w.say(a, pick({ en: ['Hey! Cold! 🥶', 'Who threw that?!', 'Brrrr!'], eg: ['يا عم! ساقعة! 🥶', 'مين اللي رمى دي؟!', 'برررر!'] }, w.rnd));
      a.nextThinkAt = w.time + 3;
    }
    const other = w.actors.find((o) => o !== a && o.mode === 'free');
    if (other && w.rnd() < 0.5) window.setTimeout(() => w.say(other, L('Hahaha 😂', 'هههههه 😂')), 600);
    w.kick();
  }

  private react(kind: 'broke'): void {
    const w = this.w;
    const a = this.free()[0];
    if (!a || kind !== 'broke') return;
    a.animator.play('surprise', { force: true });
    w.say(a, pick({ en: ['Noooo, our snowman! 😱', 'Hey! Put his head back!'], eg: ['لااااا، رجل التلج بتاعنا! 😱', 'رجّع راسه مكانها!'] }, w.rnd));
  }

  // ── Helpers ────────────────────────────────────────────────────────────
  private add(x: number, y: number, r: number): Stack {
    const st: Stack = { id: nextId++, x, y, balls: [r], vx: 0, vy: 0, airborne: false, nose: false, scarf: null, hat: false, wobble: 0, name: '' };
    this.stacks.push(st);
    while (this.stacks.length > MAX_STACKS + 2) {
      const old = this.stacks.find((s) => s.balls.length < 3 && s !== this.rolling?.stack);
      if (!old) break;
      this.remove(old);
    }
    return st;
  }

  private remove(st: Stack): void {
    const i = this.stacks.indexOf(st);
    if (i >= 0) this.stacks.splice(i, 1);
  }

  private free(): Actor[] {
    return this.w.actors.filter((a) => a.mode === 'free' && !a.hidden);
  }

  private nearestFree(x: number): Actor | undefined {
    return this.free().sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0];
  }

  private actorAt(x: number, y: number): Actor | null {
    const s = this.s;
    for (const a of this.w.actors) {
      if (a.hidden || a.mode === 'dragged') continue;
      const b = bodyBox(a.x, a.y, s);
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return a;
    }
    return null;
  }

  clear(): void {
    this.stopRolling();
    this.stacks.length = 0;
    this.held = null;
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  draw(ctx: CanvasRenderingContext2D, time: number): { boxes: Box[]; hits: HitRect[] } {
    const s = this.s;
    const boxes: Box[] = [];
    const hits: HitRect[] = [];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const st of this.stacks) {
      const tilt = st.wobble > 0 ? Math.sin(time * 30) * 0.06 * Math.min(1, st.wobble * 2) : 0;
      ctx.save();
      ctx.translate(Math.round(st.x), Math.round(st.y));
      ctx.rotate(tilt);
      ctx.translate(-Math.round(st.x), -Math.round(st.y));
      const c = this.centres(st);
      const man = st.balls.length === 3;
      if (man) this.drawArms(ctx, c[1]!, time, st);
      for (const b of c) this.drawBall(ctx, b.x, b.y, b.r);
      if (man) this.drawFace(ctx, c[2]!, c[1]!, st);
      ctx.restore();
      const box = this.box(st);
      boxes.push({ x: box.x - 4, y: box.y - 4, w: box.w + 8, h: box.h + 8 });
      hits.push(box);
    }
    if (this.held) {
      const h = this.held;
      this.drawBall(ctx, h.x, h.y, h.r);
      const r = (h.r + 2) * s;
      boxes.push({ x: h.x - r, y: h.y - r, w: r * 2, h: r * 2 });
    }
    ctx.restore();
    return { boxes, hits };
  }

  private drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const s = this.s;
    const img = ballCanvas(r);
    const size = img.width * s;
    ctx.drawImage(img, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
  }

  private drawArms(ctx: CanvasRenderingContext2D, mid: { x: number; y: number; r: number }, time: number, st: Stack): void {
    const s = this.s;
    ctx.fillStyle = '#6b4a35';
    const wave = st.wobble > 0 ? Math.round(Math.sin(time * 12) * 1.5) : 0;
    for (const side of [-1, 1]) {
      const x0 = mid.x + side * (mid.r - 1) * s;
      for (let i = 0; i < 6; i++) {
        const lift = side === 1 ? wave : 0;
        ctx.fillRect(Math.round(x0 + side * i * s - (side < 0 ? s : 0)), Math.round(mid.y - (i / 2 + lift) * s), s, s);
      }
      // Twig fingers.
      const tip = x0 + side * 6 * s;
      ctx.fillRect(Math.round(tip - (side < 0 ? s : 0)), Math.round(mid.y - 4 * s), s, s);
    }
  }

  private drawFace(ctx: CanvasRenderingContext2D, head: { x: number; y: number; r: number }, mid: { x: number; y: number; r: number }, st: Stack): void {
    const s = this.s;
    const px = (x: number, y: number, c: string, w = 1, h = 1) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(head.x + x * s), Math.round(head.y + y * s), w * s, h * s);
    };
    // Coal eyes and smile.
    px(-2, -1, '#2f2b3a');
    px(1, -1, '#2f2b3a');
    if (head.r >= 3) {
      px(-2, 2, '#2f2b3a');
      px(-1, 3, '#2f2b3a');
      px(0, 3, '#2f2b3a');
      px(1, 2, '#2f2b3a');
    }
    if (st.nose) {
      px(0, 0, '#e8782e', 1, 1);
      px(1, 0, '#e8782e', 2, 1);
      px(3, 0, '#f2a35a', 1, 1);
    }
    // Coal buttons down the middle ball.
    ctx.fillStyle = '#2f2b3a';
    for (let i = -1; i <= 1; i++) ctx.fillRect(Math.round(mid.x - s / 2), Math.round(mid.y + i * 2 * s), s, s);
    if (st.scarf) {
      const y = head.y + head.r * s - s;
      ctx.fillStyle = st.scarf;
      ctx.fillRect(Math.round(head.x - (head.r + 1) * s), Math.round(y), (head.r * 2 + 2) * s, 2 * s);
      ctx.fillRect(Math.round(head.x + (head.r - 2) * s), Math.round(y + 2 * s), 2 * s, 3 * s);
    }
    if (st.hat) {
      const top = head.y - head.r * s;
      ctx.fillStyle = '#2f2b3a';
      ctx.fillRect(Math.round(head.x - (head.r + 1) * s), Math.round(top), (head.r * 2 + 2) * s, s);
      ctx.fillRect(Math.round(head.x - (head.r - 1) * s), Math.round(top - 4 * s), (head.r * 2 - 2) * s, 4 * s);
      ctx.fillStyle = '#d94a3a';
      ctx.fillRect(Math.round(head.x - (head.r - 1) * s), Math.round(top - s), (head.r * 2 - 2) * s, s);
    }
  }
}
