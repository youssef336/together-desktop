import { L, type Lines, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import { bodyBox, type Box } from '../pixel/draw';
import type { HitRect } from '../platform/bridge';
import type { World } from './runtime';
import { halfHeight, type Material, MATERIAL_OF, NAMES, overlap, pieceCanvas, RESULT_NAME, SEASON_OF, sourceCanvas } from './toy-art';

/**
 * Something to build in every season, from the ground of the screen:
 *   ❄️ snowballs → a snowman · ☀️ sand blocks → a sandcastle · 🍂 pumpkins → a jack-o'-lantern
 *   tower · 🌸 painted eggs → a Sham el-Nessim basket.
 *
 * - A pile sits at the bottom of the screen (a snow heap, a bucket, a pumpkin patch, a nest):
 *   drag from it to pull out a piece, and roll it along the ground to make it bigger.
 * - They make pieces too, now and then.
 * - Drop a smaller piece on a bigger one to stack them; three make the thing, and one of them
 *   comes over to finish it (a carrot nose and a scarf, a flag, a carved face, a ribbon).
 *   Then they play with it.
 * - Drop or fling a piece at one of them: a direct hit.
 * - Out of its season it melts / washes away / rots / gets eaten.
 *
 * Positions are CSS px; radii are sprite px.
 */

export interface Stack {
  id: number;
  material: Material;
  x: number;
  /** Bottom of the lowest piece (screen px). */
  y: number;
  /** Radii bottom → top, sprite px. */
  balls: number[];
  /** Egg colours (index per piece). */
  tints: number[];
  vx: number;
  vy: number;
  airborne: boolean;
  /** Finished by one of them: a nose / carved face / flag / ribbon. */
  nose: boolean;
  scarf: string | null;
  hat: boolean;
  /** Seconds left of a little shake (clicked, hit). */
  wobble: number;
  name: string;
}

interface Held {
  material: Material;
  r: number;
  tint: number;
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

/** Sizes (sprite px): a fresh piece, and the biggest one (the base of a character-high snowman). */
const MIN_R = 3;
const MAX_R = 11;
const MAX_STACKS = 6;

const SPLASH: Record<Material, 'snowpoof' | 'dust' | 'splash' | 'sparkle'> = { snow: 'snowpoof', sand: 'dust', pumpkin: 'dust', egg: 'sparkle' };

const LINES = {
  born: {
    snow: { en: ["A snowman! Let's call him {n} ⛄", 'We made a snowman! ⛄'], eg: ['رجل تلج! هنسميه {n} ⛄', 'عملنا رجل تلج! ⛄'] },
    sand: { en: ['A sandcastle! 🏰', 'Our castle: {n} 🏰'], eg: ['قلعة رمل! 🏰', 'قلعتنا: {n} 🏰'] },
    pumpkin: { en: ['A pumpkin tower! 🎃', 'Meet {n} 🎃'], eg: ['برج قرع! 🎃', 'ده {n} 🎃'] },
    egg: { en: ['Happy Sham el-Nessim! 🥚🌼', 'A basket full of eggs! 🧺'], eg: ['شم نسيم سعيد! 🥚🌼', 'سلة مليانة بيض! 🧺'] },
  } as Record<Material, Lines>,
  finish: {
    snow: { en: ['A carrot nose and my scarf 🥕🧣', 'Now you look sharp!'], eg: ['جزرة وكوفيتي 🥕🧣', 'كده بقيت شيك!'] },
    sand: { en: ['A flag on top 🚩', 'And shells for windows 🐚'], eg: ['علم فوق 🚩', 'وصداف للشبابيك 🐚'] },
    pumpkin: { en: ['A scary face! 🎃', 'Boo! 👻'], eg: ['وش يخوّف! 🎃', 'بخخخ! 👻'] },
    egg: { en: ['A ribbon on top 🎀', "Picnic time! 🧺"], eg: ['فيونكة فوق 🎀', 'يلا نعمل بيكنيك! 🧺'] },
  } as Record<Material, Lines>,
  broke: {
    snow: { en: ['Noooo, our snowman! 😱', 'Hey! Put his head back!'], eg: ['لااااا، رجل التلج بتاعنا! 😱', 'رجّع راسه مكانها!'] },
    sand: { en: ['Our castle! 😱', 'Nooo, the tower!'], eg: ['قلعتنا! 😱', 'لاااا، البرج!'] },
    pumpkin: { en: ['My pumpkins! 😱'], eg: ['القرع بتاعي! 😱'] },
    egg: { en: ['Careful, the eggs! 😱'], eg: ['حاسب البيض! 😱'] },
  } as Record<Material, Lines>,
  roll: {
    snow: { en: ['Let me roll a big one ❄️', 'Snowball time!'], eg: ['هعمل كورة كبيرة ❄️', 'وقت الكور!'] },
    sand: { en: ['Let me make a sand block 🏖️', 'Castle time!'], eg: ['هعمل طوبة رمل 🏖️', 'يلا نبني قلعة!'] },
    pumpkin: { en: ['Found a pumpkin! 🎃'], eg: ['لقيت قرعة! 🎃'] },
    egg: { en: ['Found an egg! 🥚', 'Egg hunt! 🐣'], eg: ['لقيت بيضة! 🥚', 'دوّروا على البيض! 🐣'] },
  } as Record<Material, Lines>,
};

let nextId = 1;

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
    return this.stacks.length > 0 || this.held !== null || this.sourceBox() !== null;
  }

  get snowman(): Stack | undefined {
    return this.stacks.find((s) => s.balls.length === 3);
  }

  /** This season's material. */
  private get material(): Material {
    return MATERIAL_OF[this.w.season];
  }

  private get s(): number {
    return this.w.scale;
  }

  private ground(x: number): number {
    return this.w.weather.groundY - Math.min(3, this.w.weather.snowAt(x)) * this.s;
  }

  /** Centre of each piece of a stack, bottom → top. */
  private centres(st: Stack): { x: number; y: number; r: number; hh: number }[] {
    const s = this.s;
    const out: { x: number; y: number; r: number; hh: number }[] = [];
    let y = st.y;
    const k = overlap(st.material);
    st.balls.forEach((r, i) => {
      const hh = halfHeight(st.material, r);
      const cy = i === 0 ? y - hh * s : y - hh * s * k;
      out.push({ x: st.x, y: cy, r, hh });
      y = cy - hh * s * k;
    });
    return out;
  }

  private box(st: Stack): Box {
    const c = this.centres(st);
    const top = c[c.length - 1]!;
    const s = this.s;
    const r0 = st.balls[0]! * s;
    const yTop = top.y - top.hh * s - (st.hat ? 9 * s : 2 * s);
    const reach = st.balls.length === 3 && st.material === 'snow' ? r0 + 8 * s : r0 + 2 * s;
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

  // ── The pile you pull pieces from ──────────────────────────────────────
  /** Where the pile sits (null when there is none: winter needs snow on the ground). */
  sourceBox(): Box | null {
    if (this.w.game || this.w.scene.active || this.w.settings?.season?.weather === 'off') return null;
    if (!this.w.closeness.unlocked('build')) return null;
    if (this.material === 'snow' && this.w.weather.snowDepth < 1) return null;
    const img = sourceCanvas(this.material);
    const s = this.s;
    const { left, right } = this.w.bounds;
    const x = left + (right - left) * 0.08;
    const g = this.w.weather.groundY;
    return { x: Math.round(x - (img.width * s) / 2), y: g - img.height * s, w: img.width * s, h: img.height * s };
  }

  sourceAt(x: number, y: number): boolean {
    const b = this.sourceBox();
    return !!b && x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4;
  }

  /** Pulls a fresh piece out of the pile into your hand. */
  takeFromSource(x: number, y: number): void {
    const m = this.material;
    if (m === 'snow') this.w.weather.take(x, 1.5, 3);
    this.held = { material: m, r: MIN_R, tint: Math.floor(this.w.rnd() * 5), x, y, lastX: x, lastY: y, vx: 0, vy: 0 };
    this.w.effect(SPLASH[m] === 'splash' ? 'dust' : SPLASH[m], x, y, 0.1);
  }

  // ── Your hands ─────────────────────────────────────────────────────────
  /** Picks up the top piece of a stack. */
  grab(st: Stack, x: number, y: number): void {
    if (this.rolling?.stack === st) this.stopRolling();
    const wasDone = st.balls.length === 3;
    const r = st.balls.pop()!;
    const tint = st.tints.pop() ?? 0;
    if (wasDone) {
      st.nose = false;
      st.scarf = null;
      st.hat = false;
      this.react(st.material);
    }
    if (st.balls.length === 0) this.remove(st);
    this.held = { material: st.material, r, tint, x, y, lastX: x, lastY: y, vx: 0, vy: 0 };
  }

  drag(x: number, y: number, dt: number): void {
    const h = this.held;
    if (!h) return;
    const k = Math.max(0.016, dt);
    h.vx = h.vx * 0.6 + ((x - h.lastX) / k) * 0.4;
    h.vy = h.vy * 0.6 + ((y - h.lastY) / k) * 0.4;
    // Rolled along the ground it grows (snow takes some snow with it; the others just grow).
    const g = this.ground(x);
    if (y > g - (halfHeight(h.material, h.r) + 4) * this.s && h.r < MAX_R) {
      const dist = Math.abs(x - h.lastX) / this.s;
      const got = h.material === 'snow' ? this.w.weather.take(x, dist * 0.05, 1) * 1.6 + dist * 0.01 : dist * 0.05;
      h.r = Math.min(MAX_R, h.r + got);
    }
    h.lastX = x;
    h.lastY = y;
    h.x = x;
    h.y = Math.min(y, g - halfHeight(h.material, h.r) * this.s);
  }

  /** Lets go: onto another piece (a stack), onto someone (a hit), or onto the ground. */
  drop(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const s = this.s;
    const target = this.actorAt(h.x, h.y);
    if (target && Math.hypot(h.vx, h.vy) < 1400) {
      this.hit(target, h.x, h.y, h.material);
      return;
    }
    // Onto a stack of the same thing: smaller (or the same size) goes on top, up to three.
    for (const st of this.stacks) {
      if (st.airborne || st.balls.length >= 3 || st.material !== h.material) continue;
      const c = this.centres(st);
      const top = c[c.length - 1]!;
      if (Math.abs(h.x - st.x) > top.r * s * 1.5) continue;
      if (h.y > top.y + top.hh * s) continue;
      if (h.r > top.r + 0.8) continue;
      st.balls.push(h.r);
      st.tints.push(h.tint);
      st.wobble = 0.4;
      this.w.effect(SPLASH[h.material], st.x, top.y - top.hh * s, 0.1);
      if (st.balls.length === 3) this.born(st);
      return;
    }
    const st = this.add(h.x, h.y + halfHeight(h.material, h.r) * s, h.r, h.material, h.tint);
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
    const name = RESULT_NAME[st.material];
    if (a) {
      if (st.balls.length === 3) this.w.say(a, L(`That's ${st.name} 😊`, `ده ${st.name} 😊`));
      else if (st.balls.length === 2) this.w.say(a, L(`One more for ${name.en}!`, `ناقص واحدة و${name.eg} يخلص!`));
      else this.w.say(a, L('Roll it on the ground to make it bigger!', 'دحرجها على الأرض تكبر!'));
    }
    this.w.kick();
  }

  // ── The world ──────────────────────────────────────────────────────────
  update(dt: number): boolean {
    const w = this.w;
    const s = this.s;
    let changed = this.held !== null;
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
        const r = halfHeight(st.material, st.balls[0]!) * s;
        const hitActor = this.actorAt(st.x, st.y - r);
        if (hitActor && Math.hypot(st.vx, st.vy) > 300) {
          this.remove(st);
          this.hit(hitActor, st.x, st.y - r, st.material);
          continue;
        }
        const g = this.ground(st.x);
        if (st.y >= g) {
          st.y = g;
          st.airborne = false;
          st.vx = 0;
          st.vy = 0;
          w.effect(SPLASH[st.material], st.x, g, 0.1);
        }
        changed = true;
      } else if (w.season !== SEASON_OF[st.material]) {
        // Out of season: it melts, washes away, rots, gets eaten.
        st.balls = st.balls.map((r) => r - dt * 0.06).filter((r) => r >= 1.5);
        st.tints = st.tints.slice(0, st.balls.length);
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
    } else if (!w.runner && !w.game && !w.scene.active) {
      if (w.time >= this.rollAt) this.maybeRoll();
      else if (this.snowman && w.time >= this.playAt) this.playWithIt();
    }
    return changed;
  }

  // ── They make pieces themselves ────────────────────────────────────────
  private maybeRoll(): void {
    const w = this.w;
    this.rollAt = w.time + 45 + w.rnd() * 60;
    const m = this.material;
    if (!w.closeness.unlocked('build')) return;
    if (m === 'snow' && w.weather.snowDepth < 2.4) return;
    if (this.stacks.length >= MAX_STACKS) return;
    if (this.stacks.filter((st) => st.balls.length < 3).length >= 3) return;
    const free = this.free();
    const a = free[Math.floor(w.rnd() * free.length)];
    if (!a) return;
    const { left, right } = w.bounds;
    const dir = a.x < (left + right) / 2 ? 1 : -1;
    const dist = w.px(40 + w.rnd() * 60);
    const tx = Math.max(left, Math.min(right, a.x + dir * dist));
    const st = this.add(a.x + dir * w.px(10), this.ground(a.x), MIN_R, m, Math.floor(w.rnd() * 5));
    a.walkTo(tx, a.y, { then: 'happy' });
    a.mode = 'busy'; // free behaviour leaves them alone (we move them ourselves)
    a.facing = dir as 1 | -1;
    a.animator.play('walk', { force: true, speed: 0.7 });
    this.rolling = { actor: a, stack: st };
    if (w.rnd() < 0.6) w.say(a, pick(LINES.roll[m], w.rnd));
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
    const dx = a.target.x - a.x;
    const step = a.speed * 0.6 * (this.s / 3) * dt;
    if (Math.abs(dx) <= step) {
      a.x = a.target.x;
      this.stopRolling();
      return;
    }
    a.x += Math.sign(dx) * step;
    st.x = a.x + a.facing * (st.balls[0]! + 6) * this.s;
    const got = st.material === 'snow' ? w.weather.take(st.x, (step / this.s) * 0.06, 1) * 1.4 : (step / this.s) * 0.04;
    st.balls[0] = Math.min(MAX_R - 1, st.balls[0]! + got);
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

  // ── Three of them: the finished thing ──────────────────────────────────
  private born(st: Stack): void {
    const w = this.w;
    const m = st.material;
    st.name = pick(NAMES[m], w.rnd);
    w.closeness.gain('build');
    w.effect('sparkle', st.x, this.box(st).y, 1.2);
    const [a, b] = this.free();
    if (!a) {
      st.nose = true;
      return;
    }
    for (const x of [a, b]) if (x) { x.faceTowards({ x: st.x } as Actor); x.animator.play('cheer', { force: true }); }
    w.say(a, pick(LINES.born[m], w.rnd).replaceAll('{n}', st.name));
    const finisher = b ?? a;
    const side = finisher.x < st.x ? -1 : 1;
    const tx = st.x + side * (st.balls[0]! + 10) * this.s;
    window.setTimeout(() => {
      if (!this.stacks.includes(st) || st.balls.length < 3 || finisher.mode !== 'free') {
        st.nose = true;
        return;
      }
      finisher.walkTo(tx, finisher.y, { then: 'happy' });
      finisher.nextThinkAt = w.time + 20;
      const ms = (Math.abs(tx - finisher.x) / (finisher.speed * (this.s / 3))) * 1000 + 400;
      window.setTimeout(() => {
        if (!this.stacks.includes(st) || st.balls.length < 3) return;
        finisher.faceTowards({ x: st.x } as Actor);
        st.nose = true;
        st.scarf = m === 'snow' ? (w.lookOf(finisher).scarf ?? '#d94a3a') : null;
        st.hat = true;
        st.wobble = 0.5;
        w.effect('sparkle', st.x, this.box(st).y, 1);
        w.say(finisher, pick(LINES.finish[m], w.rnd));
        if (m === 'egg' && w.actors.length === 2) window.setTimeout(() => w.startActivity('sit', finisher.id, 'auto'), 2500);
        w.kick();
      }, ms);
    }, 1800);
    this.playAt = w.time + 60;
  }

  /** Now and then they play with it. */
  private playWithIt(): void {
    const w = this.w;
    const thing = this.snowman!;
    this.playAt = w.time + 70 + w.rnd() * 80;
    const free = this.free();
    const a = free[Math.floor(w.rnd() * free.length)];
    if (!a) return;
    const side = a.x < thing.x ? -1 : 1;
    const near = thing.x + side * (thing.balls[0]! + 10) * this.s;
    const roll = w.rnd();
    const arrive = (fn: () => void) => {
      a.walkTo(near, a.y);
      a.nextThinkAt = w.time + 25;
      const ms = (Math.abs(near - a.x) / (a.speed * (this.s / 3))) * 1000 + 300;
      window.setTimeout(() => {
        if (!this.stacks.includes(thing) || thing.balls.length < 3 || a.mode !== 'free') return;
        a.faceTowards({ x: thing.x } as Actor);
        fn();
        w.kick();
      }, ms);
    };
    if (roll < 0.35) {
      arrive(() => {
        a.animator.play('hug', { force: true, then: 'hug' });
        w.effect('hearts', thing.x - side * this.s * 4, this.box(thing).y + this.s * 4, 2);
        w.say(a, L(`I love you, ${thing.name} ❤️`, `بحبك يا ${thing.name} ❤️`));
        window.setTimeout(() => a.mode === 'free' && a.stop('happy'), 2600);
      });
    } else if (roll < 0.6) {
      arrive(() => {
        a.animator.play('dance', { force: true, then: 'dance' });
        thing.wobble = 2.5;
        w.effect('note', thing.x, this.box(thing).y, 2.5);
        window.setTimeout(() => a.mode === 'free' && a.stop('happy'), 2800);
      });
    } else if (roll < 0.85 && free.length === 2 && thing.material !== 'egg') {
      // Knock the top off. The other one is not amused.
      const other = free.find((x) => x !== a)!;
      a.faceTowards({ x: thing.x } as Actor);
      a.animator.play('windup', { force: true, then: 'windup' });
      window.setTimeout(() => {
        if (!this.stacks.includes(thing) || thing.balls.length < 3) return a.stop();
        a.animator.play('throw', { force: true, then: 'idle' });
        const head = this.centres(thing)[2]!;
        w.toss({ item: thing.material === 'snow' ? 'snowball' : 'acorn', from: { x: a.x + a.facing * w.px(8), y: a.y - w.px(30) }, to: { x: head.x, y: head.y }, seconds: 0.5, arc: 10, land: 'splat', floor: thing.y });
        window.setTimeout(() => {
          if (!this.stacks.includes(thing) || thing.balls.length < 3) return;
          const r = thing.balls.pop()!;
          const tint = thing.tints.pop() ?? 0;
          thing.nose = false;
          thing.hat = false;
          const fallen = this.add(thing.x, head.y, r, thing.material, tint);
          fallen.airborne = true;
          fallen.vx = (thing.x > a.x ? 1 : -1) * 260 * (this.s / 3);
          fallen.vy = -300 * (this.s / 3);
          w.effect(SPLASH[thing.material], head.x, head.y, 0.1);
          w.say(a, L('Oops 😅', 'أوبس 😅'));
          other.faceTowards(a);
          other.animator.play('pout', { force: true });
          window.setTimeout(() => w.say(other, L(`Why?! Poor ${thing.name} 😭`, `ليه كده؟! يا حرام يا ${thing.name} 😭`)), 700);
          w.kick();
        }, 520);
        w.kick();
      }, 700);
    } else {
      arrive(() => {
        a.animator.play('talk', { force: true, then: 'idle' });
        w.say(a, pick({ en: [`Hi ${thing.name}!`, `${thing.name}, you never talk back…`], eg: [`إزيك يا ${thing.name}؟`, `يا ${thing.name} إنت مش بترد ليه…`] }, w.rnd));
      });
    }
  }

  // ── Hits ───────────────────────────────────────────────────────────────
  private hit(a: Actor, x: number, y: number, m: Material): void {
    const w = this.w;
    w.effect(SPLASH[m], x, y, 0.1);
    if (a.mode === 'free') {
      a.animator.play('hurt', { force: true, then: 'idle' });
      const lines: Record<Material, Lines> = {
        snow: { en: ['Hey! Cold! 🥶', 'Who threw that?!', 'Brrrr!'], eg: ['يا عم! ساقعة! 🥶', 'مين اللي رمى دي؟!', 'برررر!'] },
        sand: { en: ['Sand in my eyes! 😖', 'Pfff! 🏖️'], eg: ['رمل في عيني! 😖', 'بفففف! 🏖️'] },
        pumpkin: { en: ['Ow! A pumpkin?! 🎃', 'Bonk!'], eg: ['آي! قرعة؟! 🎃', 'بونك!'] },
        egg: { en: ['An egg?! 🥚😖', 'Not the eggs!'], eg: ['بيضة؟! 🥚😖', 'مش البيض!'] },
      };
      w.say(a, pick(lines[m], w.rnd));
      a.nextThinkAt = w.time + 3;
    }
    const other = w.actors.find((o) => o !== a && o.mode === 'free');
    if (other && w.rnd() < 0.5) window.setTimeout(() => w.say(other, L('Hahaha 😂', 'هههههه 😂')), 600);
    w.kick();
  }

  private react(m: Material): void {
    const w = this.w;
    const a = this.free()[0];
    if (!a) return;
    a.animator.play('surprise', { force: true });
    w.say(a, pick(LINES.broke[m], w.rnd));
  }

  // ── Helpers ────────────────────────────────────────────────────────────
  private add(x: number, y: number, r: number, material: Material = this.material, tint = 0): Stack {
    const st: Stack = {
      id: nextId++, material, x, y, balls: [r], tints: [tint], vx: 0, vy: 0, airborne: false,
      nose: false, scarf: null, hat: false, wobble: 0, name: '',
    };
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
    const src = this.sourceBox();
    if (src) {
      ctx.drawImage(sourceCanvas(this.material), src.x, src.y, src.w, src.h);
      boxes.push({ x: src.x - 2, y: src.y - 2, w: src.w + 4, h: src.h + 4 });
      hits.push(src);
    }
    for (const st of this.stacks) {
      const tilt = st.wobble > 0 ? Math.sin(time * 30) * 0.06 * Math.min(1, st.wobble * 2) : 0;
      ctx.save();
      ctx.translate(Math.round(st.x), Math.round(st.y));
      ctx.rotate(tilt);
      ctx.translate(-Math.round(st.x), -Math.round(st.y));
      const c = this.centres(st);
      const done = st.balls.length === 3;
      if (done && st.material === 'snow') this.drawArms(ctx, c[1]!, time, st);
      if (done && st.material === 'egg') this.drawBasket(ctx, st, c[0]!);
      c.forEach((b, i) => this.drawPiece(ctx, st.material, b.x, b.y, b.r, st.tints[i] ?? 0));
      if (st.material === 'sand') this.drawCastle(ctx, st, c);
      if (done && st.material === 'snow') this.drawFace(ctx, c[2]!, c[1]!, st);
      if (st.material === 'pumpkin') this.drawPumpkin(ctx, st, c, time);
      if (done && st.material === 'egg' && st.hat) this.drawBow(ctx, c[2]!);
      ctx.restore();
      const box = this.box(st);
      boxes.push({ x: box.x - 4, y: box.y - 4, w: box.w + 8, h: box.h + 8 });
      hits.push(box);
    }
    if (this.held) {
      const h = this.held;
      this.drawPiece(ctx, h.material, h.x, h.y, h.r, h.tint);
      const r = (h.r * 1.4 + 2) * s;
      boxes.push({ x: h.x - r, y: h.y - r, w: r * 2, h: r * 2 });
    }
    ctx.restore();
    return { boxes, hits };
  }

  private drawPiece(ctx: CanvasRenderingContext2D, m: Material, x: number, y: number, r: number, tint: number): void {
    const s = this.s;
    const img = pieceCanvas(m, r, tint);
    ctx.drawImage(img, Math.round(x - (img.width * s) / 2), Math.round(y - (img.height * s) / 2), img.width * s, img.height * s);
  }

  private drawArms(ctx: CanvasRenderingContext2D, mid: { x: number; y: number; r: number }, time: number, st: Stack): void {
    const s = this.s;
    ctx.fillStyle = '#6b4a35';
    const wave = st.wobble > 0 ? Math.round(Math.sin(time * 12) * 1.5) : 0;
    for (const side of [-1, 1]) {
      const x0 = mid.x + side * (mid.r - 1) * s;
      for (let i = 0; i < 8; i++) {
        const lift = side === 1 ? wave : 0;
        ctx.fillRect(Math.round(x0 + side * i * s - (side < 0 ? s : 0)), Math.round(mid.y - (i / 2 + lift) * s), s, s);
      }
      const tip = x0 + side * 8 * s;
      ctx.fillRect(Math.round(tip - (side < 0 ? s : 0)), Math.round(mid.y - 5 * s), s, s);
      ctx.fillRect(Math.round(tip - side * s - (side < 0 ? s : 0)), Math.round(mid.y - 6 * s), s, s);
    }
  }

  private drawFace(ctx: CanvasRenderingContext2D, head: { x: number; y: number; r: number }, mid: { x: number; y: number; r: number }, st: Stack): void {
    const s = this.s;
    const px = (x: number, y: number, c: string, w = 1, h = 1) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(head.x + x * s), Math.round(head.y + y * s), w * s, h * s);
    };
    px(-2, -2, '#2f2b3a');
    px(1, -2, '#2f2b3a');
    if (head.r >= 3) {
      px(-2, 2, '#2f2b3a');
      px(-1, 3, '#2f2b3a');
      px(0, 3, '#2f2b3a');
      px(1, 2, '#2f2b3a');
    }
    if (st.nose) {
      px(0, 0, '#e8782e');
      px(1, 0, '#e8782e', 2, 1);
      px(3, 0, '#f2a35a');
    }
    ctx.fillStyle = '#2f2b3a';
    for (let i = -1; i <= 1; i++) ctx.fillRect(Math.round(mid.x - s / 2), Math.round(mid.y + i * 3 * s), s, s);
    if (st.scarf) {
      const y = head.y + head.r * s - s;
      ctx.fillStyle = st.scarf;
      ctx.fillRect(Math.round(head.x - (head.r + 1) * s), Math.round(y), (head.r * 2 + 2) * s, 2 * s);
      ctx.fillRect(Math.round(head.x + (head.r - 2) * s), Math.round(y + 2 * s), 2 * s, 4 * s);
    }
    if (st.hat) {
      const top = head.y - head.r * s;
      ctx.fillStyle = '#2f2b3a';
      ctx.fillRect(Math.round(head.x - (head.r + 1) * s), Math.round(top), (head.r * 2 + 2) * s, s);
      ctx.fillRect(Math.round(head.x - (head.r - 1) * s), Math.round(top - 5 * s), (head.r * 2 - 2) * s, 5 * s);
      ctx.fillStyle = '#d94a3a';
      ctx.fillRect(Math.round(head.x - (head.r - 1) * s), Math.round(top - s), (head.r * 2 - 2) * s, s);
    }
  }

  /** Battlements on each block, a door and windows, and a flag once finished. */
  private drawCastle(ctx: CanvasRenderingContext2D, st: Stack, c: { x: number; y: number; r: number; hh: number }[]): void {
    const s = this.s;
    c.forEach((b, i) => {
      const top = b.y - b.hh * s;
      ctx.fillStyle = '#e8c98a';
      for (let k = -b.r; k < b.r; k += 3) ctx.fillRect(Math.round(b.x + k * s), Math.round(top - 2 * s), 2 * s, 2 * s);
      ctx.fillStyle = '#9a7a4a';
      if (i === 0) ctx.fillRect(Math.round(b.x - 2 * s), Math.round(b.y + (b.hh - 5) * s), 4 * s, 5 * s);
      if (st.nose && b.r >= 4) {
        ctx.fillStyle = '#9fd0d8';
        ctx.fillRect(Math.round(b.x - (b.r - 2) * s), Math.round(b.y - s), 2 * s, 2 * s);
        ctx.fillRect(Math.round(b.x + (b.r - 4) * s), Math.round(b.y - s), 2 * s, 2 * s);
      }
    });
    if (st.hat && c.length === 3) {
      const t = c[2]!;
      const top = t.y - t.hh * s - 2 * s;
      ctx.fillStyle = '#6b4a35';
      ctx.fillRect(Math.round(t.x), Math.round(top - 8 * s), s, 8 * s);
      ctx.fillStyle = '#e04848';
      ctx.fillRect(Math.round(t.x + s), Math.round(top - 8 * s), 4 * s, 3 * s);
    }
  }

  /** Stems, and on a finished tower a carved, glowing face and a witch's hat. */
  private drawPumpkin(ctx: CanvasRenderingContext2D, st: Stack, c: { x: number; y: number; r: number; hh: number }[], time: number): void {
    const s = this.s;
    const top = c[c.length - 1]!;
    ctx.fillStyle = '#6d8a6f';
    ctx.fillRect(Math.round(top.x - s / 2), Math.round(top.y - top.hh * s - 2 * s), s, 2 * s);
    if (st.balls.length < 3 || !st.nose) return;
    const glow = 0.75 + Math.sin(time * 4) * 0.25;
    ctx.globalAlpha = glow;
    ctx.fillStyle = '#ffe08a';
    const px = (x: number, y: number, w = 1, h = 1) => ctx.fillRect(Math.round(top.x + x * s), Math.round(top.y + y * s), w * s, h * s);
    px(-3, -2, 2, 2);
    px(1, -2, 2, 2);
    px(-3, 1, 6, 1);
    px(-2, 2, 1, 1);
    px(1, 2, 1, 1);
    ctx.globalAlpha = 1;
    if (st.hat) {
      ctx.fillStyle = '#2f2b3a';
      const y = top.y - top.hh * s;
      ctx.fillRect(Math.round(top.x - (top.r + 2) * s), Math.round(y - s), (top.r * 2 + 4) * s, s);
      for (let k = 0; k < 6; k++) ctx.fillRect(Math.round(top.x - (3 - k / 2) * s), Math.round(y - (2 + k) * s), Math.max(1, (6 - k)) * s, s);
      ctx.fillStyle = '#9a8fd8';
      ctx.fillRect(Math.round(top.x - 3 * s), Math.round(y - 2 * s), 6 * s, s);
    }
  }

  /** A woven basket around the bottom egg. */
  private drawBasket(ctx: CanvasRenderingContext2D, st: Stack, bottom: { x: number; y: number; r: number; hh: number }): void {
    const s = this.s;
    const w = (bottom.r + 4) * 2 * s;
    const h = (bottom.hh + 1) * s;
    const x = Math.round(bottom.x - w / 2);
    const y = Math.round(st.y - h);
    ctx.fillStyle = '#a8743a';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#c98b4b';
    for (let k = 0; k * s < w; k += 2) for (let j = 0; j * s < h; j += 2) ctx.fillRect(x + (k + (j % 4 === 0 ? 0 : 1)) * s, y + j * s, s, s);
    ctx.fillStyle = '#7a4a2c';
    ctx.fillRect(x, y, w, s);
  }

  private drawBow(ctx: CanvasRenderingContext2D, top: { x: number; y: number; r: number; hh: number }): void {
    const s = this.s;
    const y = top.y - top.hh * s - s;
    ctx.fillStyle = '#e8707f';
    ctx.fillRect(Math.round(top.x - 4 * s), Math.round(y - 2 * s), 3 * s, 3 * s);
    ctx.fillRect(Math.round(top.x + s), Math.round(y - 2 * s), 3 * s, 3 * s);
    ctx.fillStyle = '#c8442f';
    ctx.fillRect(Math.round(top.x - s), Math.round(y - s), 2 * s, 2 * s);
  }
}
