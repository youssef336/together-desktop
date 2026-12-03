import { L, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import type { Box } from '../pixel/draw';
import type { Animal } from './animals';
import type { Baby } from './baby';
import type { World } from './runtime';
import { world as native } from '../platform/bridge';

/**
 * Whip mode (right-click → 🪢, Esc to put it away): a whip drawn on the canvas follows the mouse —
 * the handle in your hand, the lash swinging after it on rope physics — and a click snaps it out
 * onto the aim point: a cartoon crack, stars, an "ow!", no harm done. Their children get it too
 * (and their parents step in); a suitor runs for his life. They answer in character:
 * one throws a slipper back at the cursor, the other hides behind the partner, the partner steps
 * in to protect them or just laughs. Overdo it and they both turn their backs on you for a minute.
 */

/** One point of the lash (Verlet: the velocity is position − previous position). */
interface Knot {
  x: number;
  y: number;
  px: number;
  py: number;
}

/** Knots in the lash, and each one's length in sprite px (× scale / 3). */
const KNOTS = 15;
const KNOT_LEN = 6;
/** The snap: the lash arcs up and over, then lands on the aim point. */
const SNAP_S = 0.17;
const GRUDGE_HITS = 4;
const GRUDGE_WINDOW = 40;
const GRUDGE_S = 60;

const C = {
  outline: '#2b1a10',
  lash: '#9a5b2c',
  lashHi: '#d39a5a',
  popper: '#f3e2b3',
  grip: '#5a3a22',
  wrap: '#c98b4b',
  metal: '#d8b25a',
  aim: '#3a2a35',
  aimHi: '#fffaf3',
};

export class Whip {
  on = false;
  private hits: number[] = [];
  grudgeUntil = -1;
  /** The aim point (the mouse): where a crack lands. */
  private at = { x: -1, y: -1 };
  private lastPointer = { x: -1, y: -1 };
  private lash: Knot[] = [];
  /** The hand is to the right of the aim (left of it near the right edge of the screen). */
  private side: 1 | -1 = 1;
  private sideX = 1;
  private tilt = 0;
  private prevHand: { x: number; y: number } | null = null;
  /** Seconds since the mouse last moved. */
  private still = 99;
  private snap: { t: number; x: number; y: number } | null = null;

  constructor(
    private readonly w: World,
    private readonly canvas: HTMLCanvasElement,
  ) {
    // The menu and the hint are DOM: follow the mouse over them too.
    window.addEventListener('pointermove', (e) => {
      this.lastPointer = { x: e.clientX, y: e.clientY };
      if (this.on) this.aim(e.clientX, e.clientY);
    });
    window.addEventListener('pointerdown', (e) => (this.lastPointer = { x: e.clientX, y: e.clientY }));
  }

  /** Moving, snapping or still swinging: the world keeps drawing at full rate. */
  get active(): boolean {
    return this.on && (this.snap !== null || this.still < 1.2);
  }

  get sulking(): boolean {
    return this.w.time < this.grudgeUntil;
  }

  /** Size of the whip (a bit bigger than the characters' pixels, so it reads well). */
  private get k(): number {
    return (this.w.scale / 3) * 1.35;
  }

  /** The mouse moved: the hand follows, the lash swings after it. */
  aim(x: number, y: number): void {
    const first = this.at.x < 0 || !this.lash.length;
    this.at = { x, y };
    this.still = 0;
    if (first) this.resetLash();
    this.w.kick();
  }

  /** Where the lash leaves the handle. */
  private hand(): { x: number; y: number } {
    const k = this.k;
    return { x: this.at.x + this.sideX * 46 * k, y: this.at.y - 30 * k };
  }

  /** The lash at rest: up and over from the hand, curling down toward the aim point. */
  private rest(i: number, hand: { x: number; y: number }): { x: number; y: number } {
    const k = this.k;
    const u = i / (KNOTS - 1);
    const c = { x: hand.x - this.sideX * 22 * k, y: hand.y - 34 * k };
    const e = { x: this.at.x + this.sideX * 4 * k, y: this.at.y + 6 * k };
    const v = 1 - u;
    return { x: v * v * hand.x + 2 * v * u * c.x + u * u * e.x, y: v * v * hand.y + 2 * v * u * c.y + u * u * e.y };
  }

  private resetLash(): void {
    const h = this.hand();
    this.prevHand = h;
    this.lash = Array.from({ length: KNOTS }, (_, i) => {
      const p = this.rest(i, h);
      return { x: p.x, y: p.y, px: p.x, py: p.y };
    });
  }

  toggle(on = !this.on): void {
    if (on && !this.w.closeness.unlocked('whip')) return;
    this.on = on;
    // The whip is drawn on the canvas, following the mouse: no system cursor while it's out.
    this.canvas.style.cursor = on ? 'none' : '';
    document.body.style.cursor = on ? 'none' : '';
    if (on) {
      this.snap = null;
      const p = this.lastPointer.x >= 0 ? this.lastPointer : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      this.at = { x: -1, y: -1 };
      this.aim(p.x, p.y);
    }
    // Take the mouse over the whole screen while the whip is out, so it follows the mouse everywhere
    // (not only over them). Esc, right-click or the hint puts it away.
    void native.holdCapture(on);
    this.showHint(on);
    const a = this.w.actors.find((x) => x.mode === 'free');
    if (on && a && !this.sulking) {
      a.animator.play('surprise', { force: true });
      this.w.say(a, pick({ en: ['Uh oh… is that a whip? 😰', 'Put that down! 😨'], eg: ['يا نهار… ده كرباج؟ 😰', 'نزّل اللي في إيدك ده! 😨'] }, this.w.rnd));
    }
    if (on) {
      for (const kid of this.w.story.kidsHome.filter((x) => x.age !== 'infant' && x.age !== 'adult')) {
        if (this.w.rnd() < 0.5) kid.say(pick({ en: ['Uh oh 😳', 'I didn’t do it! 😰'], eg: ['يا نهار 😳', 'مش أنا! 😰'] }, this.w.rnd));
      }
    }
    this.w.renderer.dirty = true;
    this.w.kick();
  }

  private hint: HTMLButtonElement | null = null;

  private showHint(on: boolean): void {
    if (!this.hint) {
      const h = document.createElement('button');
      h.type = 'button';
      h.className = 'td-whip-hint';
      h.textContent = '🪢 Whip out — Esc or right-click to put it away ✕';
      h.addEventListener('click', () => this.toggle(false));
      document.body.appendChild(h);
      this.hint = h;
    }
    this.hint.hidden = !on;
  }

  /** A crack in the air (a click on nothing). */
  swing(x: number, y: number): void {
    this.crack(x, y);
    const near = this.w.actors.find((a) => Math.abs(a.x - x) < this.w.px(40) && a.mode === 'free');
    if (near && !this.sulking) {
      near.animator.play('surprise', { force: true });
      this.w.say(near, pick({ en: ['Whoa! 😨', 'That was close!'], eg: ['يا ساتر! 😨', 'كانت هتيجي فيا!'] }, this.w.rnd));
    }
    this.w.renderer.dirty = true;
    this.w.kick();
  }

  private crack(x: number, y: number): void {
    if (this.at.x < 0) this.aim(x, y);
    this.snap = { t: 0, x, y };
    this.still = 0;
    this.w.flash();
    this.w.shake(1, 0.15);
    this.w.effect('pow', x, y, 0.1);
  }

  hitActor(a: Actor, x: number, y: number): void {
    const w = this.w;
    this.crack(x, y);
    w.effect('star', a.x, a.y - w.px(32), 0.5);
    if (w.runner && [w.runner.ctx.initiator, w.runner.ctx.partner].includes(a)) {
      w.runner.finish();
      w.runner = null;
    }
    a.target = null;
    a.animator.play('hurt', { force: true, then: 'idle' });
    w.mood(a, 'whipped');
    w.closeness.gain('whip');
    this.hits = [...this.hits.filter((t) => w.time - t < GRUDGE_WINDOW), w.time];
    if (this.hits.length >= GRUDGE_HITS) {
      this.hits = [];
      this.grudge();
      return;
    }
    w.say(a, pick({ en: ['OW! 😫', 'Hey!! That hurts!', 'Ouch ouch ouch!', 'What did I do?! 😭', 'Yes boss. Typing faster. 😰'], eg: ['آآآه! 😫', 'يا عم!! بيوجع!', 'آي آي آي!', 'أنا عملت إيه؟! 😭', 'حاضر يا ريس. هشتغل أسرع. 😰'] }, w.rnd));
    const p = a.character.personality;
    const partner = w.actors.find((o) => o !== a) ?? null;
    window.setTimeout(() => {
      if (a.mode !== 'free' && a.mode !== 'activity') return;
      if (p.playfulness + (100 - p.shyness) > 110 || w.rnd() < 0.35) {
        // Fights back: a slipper at the cursor.
        a.faceTowards({ x } as Actor);
        a.animator.play('throw', { force: true, then: 'idle' });
        w.toss({ item: 'slipper', from: { x: a.x, y: a.y - w.px(30) }, to: { x, y }, seconds: 0.5, arc: 10, land: 'past', floor: a.y });
        w.say(a, pick({ en: ['Take THAT! 🩴', 'Two can play! 😤'], eg: ['خد دي بقى! 🩴', 'وأنا كمان أعرف أرمي! 😤'] }, w.rnd));
      } else if (partner && partner.mode === 'free') {
        // Hides behind the partner.
        a.walkTo(partner.x - partner.facing * w.px(10), partner.y, { run: true, then: 'duck' });
        a.nextThinkAt = w.time + 8;
      }
      w.kick();
    }, 650);
    if (partner && partner.mode === 'free') {
      window.setTimeout(() => {
        if (partner.mode !== 'free') return;
        if (partner.character.personality.affection > 55) {
          partner.faceTowards({ x } as Actor);
          partner.animator.play('angry', { force: true, then: 'idle' });
          w.say(partner, pick({ en: ['Leave them alone! 😠', 'Hey! Not cool!'], eg: ['سيبه في حاله! 😠', 'إيه ده! عيب كده!'] }, w.rnd));
        } else {
          partner.animator.play('happy', { force: true });
          w.say(partner, L('Hahaha 😂', 'هههههه 😂'));
        }
        w.kick();
      }, 900);
    }
    w.kick();
  }

  hitAnimal(a: Animal, x: number, y: number): void {
    this.crack(x, y);
    this.w.animals.whipped(a);
    const owner = a.pet?.ownerId ? this.w.actors.find((o) => o.id === a.pet!.ownerId) : null;
    if (owner && owner.mode === 'free') {
      window.setTimeout(() => this.w.say(owner, L(`Not ${a.pet!.name}! 😠`, `إلا ${a.pet!.name}! 😠`)), 600);
    }
    this.w.kick();
  }

  /** Too much: they both turn their backs on you. */
  private grudge(): void {
    const w = this.w;
    this.grudgeUntil = w.time + GRUDGE_S;
    for (const a of w.actors) {
      if (a.mode !== 'free' && a.mode !== 'activity') continue;
      a.target = null;
      a.facing = (a.facing * -1) as 1 | -1;
      a.animator.play('sulk', { force: true, then: 'sulk' });
      w.effect('storm', a.x, a.y - w.px(40), 6);
    }
    const a = w.actors[0];
    if (a) w.say(a, L("That's it. We're not talking to you. 😤", 'خلاص. مش بنكلمك. 😤'));
    w.screen('sulk', 6);
    window.setTimeout(() => {
      for (const x of w.actors) if (x.animator.clip === 'sulk' && x.mode === 'free') x.animator.play('idle', { force: true });
      w.kick();
    }, GRUDGE_S * 1000);
    if (this.on) this.toggle(false);
  }

  /** While they sulk, a click just gets a "hmph". */
  snub(a: Actor): void {
    a.animator.play('sulk', { force: true, then: 'idle' });
    this.w.say(a, pick({ en: ['Hmph. 😤', '…', 'Say sorry first.'], eg: ['همف. 😤', '…', 'اعتذر الأول.'] }, this.w.rnd));
    this.w.kick();
  }

  /** Children: a cartoon crack, a cry, and their parents are NOT happy about it. */
  hitChild(kid: Baby, x: number, y: number): void {
    const w = this.w;
    this.crack(x, y);
    const at = kid.where();
    if (!at) return;
    w.closeness.gain('whip');
    const r = w.story.roles();
    const mum = r?.bride ?? w.actors[0] ?? null;
    if (kid.age === 'infant') {
      kid.cry();
      const h = kid.holder;
      if (h) {
        h.animator.play('rock', { force: true, then: 'rock' });
        window.setTimeout(() => {
          h.faceTowards({ x } as Actor);
          w.say(h, pick({ en: ['NOT THE BABY!! 😱', 'Are you crazy?! 😡'], eg: ['إلا البيبي!! 😱', 'إنت اتجننت؟! 😡'] }, w.rnd));
          w.kick();
        }, 500);
      }
      this.count();
      w.kick();
      return;
    }
    w.effect('star', at.x, at.y - w.px(kid.age === 'toddler' ? 22 : 30), 0.5);
    kid.animator.play('hurt', { force: true, then: 'idle' });
    const big = kid.age === 'teen' || kid.age === 'adult';
    kid.say(
      kid.age === 'toddler'
        ? L('WAAAAH 😭', 'وااااااء 😭')
        : kid.age === 'child'
          ? pick({ en: ['OW! I’m telling mum! 😭', 'What did I do?! 😭'], eg: ['آي! هقول لماما! 😭', 'أنا عملت إيه؟! 😭'] }, w.rnd)
          : pick({ en: ['Seriously?! 😤', 'I’m not a kid anymore! 😤'], eg: ['بجد؟! 😤', 'أنا مش عيل صغير! 😤'] }, w.rnd),
    );
    window.setTimeout(() => {
      if (big) {
        // Fights back: a slipper at the cursor.
        kid.facing = x < kid.x ? -1 : 1;
        kid.animator.play('throw', { force: true, then: 'idle' });
        w.toss({ item: 'slipper', from: { x: kid.x, y: kid.y - w.px(24) }, to: { x, y }, seconds: 0.5, arc: 10, land: 'past', floor: kid.y });
        kid.say(L('Take THAT! 🩴', 'خد دي بقى! 🩴'));
      } else if (mum && !kid.held) {
        // Runs to mum and hides behind her.
        kid.goTo(mum.x - mum.facing * w.px(10), 8);
        kid.say(L('Mamaaa 😭', 'ماماااا 😭'));
      }
      w.kick();
    }, 600);
    // A parent steps in.
    const parent = [...w.actors].filter((p) => p.mode === 'free').sort((p, q) => Math.abs(p.x - at.x) - Math.abs(q.x - at.x))[0];
    if (parent) {
      window.setTimeout(() => {
        if (parent.mode !== 'free') return;
        parent.faceTowards({ x } as Actor);
        parent.animator.play('angry', { force: true, then: 'idle' });
        w.say(parent, pick({ en: [`Leave ${kid.name} alone! 😠`, 'Not the kids!! 😡', 'Touch my child again. I dare you. 😠'], eg: [`سيب ${kid.name} في حاله! 😠`, 'إلا العيال!! 😡', 'المسه تاني كده وشوف 😠'] }, w.rnd));
        w.kick();
      }, 900);
    }
    this.count();
    w.kick();
  }

  /** A suitor gets the whip: he runs for his life. */
  hitSuitor(x: number, y: number): void {
    this.crack(x, y);
    this.w.story.suitors.whipped();
    this.w.kick();
  }

  /** Too many cracks in a short time: the grudge. */
  private count(): void {
    const w = this.w;
    this.hits = [...this.hits.filter((t) => w.time - t < GRUDGE_WINDOW), w.time];
    if (this.hits.length >= GRUDGE_HITS) {
      this.hits = [];
      window.setTimeout(() => this.grudge(), 1200);
    }
  }

  update(dt: number): boolean {
    if (!this.on || this.at.x < 0) return false;
    const k = this.k;
    dt = Math.min(dt, 1 / 24);
    this.still += dt;
    // Keep the hand on the screen: near the right edge it holds the whip from the left.
    const margin = 70 * k;
    if (this.at.x > window.innerWidth - margin) this.side = -1;
    else if (this.at.x < margin) this.side = 1;
    this.sideX += (this.side - this.sideX) * Math.min(1, dt * 10);
    const hand = this.hand();
    const prev = this.prevHand ?? hand;
    const vx = (hand.x - prev.x) / Math.max(dt, 1e-3);
    this.prevHand = hand;
    // The handle leans into the swing, then settles.
    this.tilt += (Math.max(-0.6, Math.min(0.6, -vx * 0.0011)) - this.tilt) * Math.min(1, dt * 12);
    const lash = this.lash;
    if (!lash.length) this.resetLash();
    lash[0]!.x = lash[0]!.px = hand.x;
    lash[0]!.y = lash[0]!.py = hand.y;
    const len = KNOT_LEN * k;
    if (this.snap) {
      // The snap: up and over in an arc, then out flat onto the aim point; the lash springs back after.
      const sn = this.snap;
      sn.t += dt;
      const u = Math.min(1, sn.t / SNAP_S);
      const over = u < 0.5;
      const ctrl = over
        ? { x: hand.x - this.sideX * 8 * k, y: hand.y - 70 * k }
        : { x: (hand.x + sn.x) / 2, y: Math.min(hand.y, sn.y) - 18 * k * (1 - u) };
      const end = over ? { x: hand.x - this.sideX * 40 * k, y: hand.y - 50 * k } : { x: sn.x, y: sn.y };
      for (let i = 1; i < KNOTS; i++) {
        const t = i / (KNOTS - 1);
        const v = 1 - t;
        const tx = v * v * hand.x + 2 * v * t * ctrl.x + t * t * end.x;
        const ty = v * v * hand.y + 2 * v * t * ctrl.y + t * t * end.y;
        const p = lash[i]!;
        const pull = over ? 0.55 : 0.8;
        p.px = p.x;
        p.py = p.y;
        p.x += (tx - p.x) * pull;
        p.y += (ty - p.y) * pull;
      }
      if (u >= 1) {
        this.snap = null;
        // Recoil: the tip flies back a little toward the hand.
        for (let i = 1; i < KNOTS; i++) {
          const p = lash[i]!;
          const t = i / (KNOTS - 1);
          p.px = p.x + (sn.x - hand.x) * 0.06 * t;
          p.py = p.y + (sn.y - hand.y) * 0.06 * t + 4 * k * t;
        }
      }
    } else {
      const g = 1200 * k * dt * dt;
      for (let i = 1; i < KNOTS; i++) {
        const p = lash[i]!;
        const nx = p.x + (p.x - p.px) * 0.93;
        const ny = p.y + (p.y - p.py) * 0.93 + g;
        p.px = p.x;
        p.py = p.y;
        p.x = nx;
        p.y = ny;
        // A braided whip has some spring: near the handle it holds its curl, toward the tip it's loose.
        const r = this.rest(i, hand);
        const stiff = 0.22 * Math.pow(1 - i / KNOTS, 1.4) + 0.015;
        p.x += (r.x - p.x) * stiff;
        p.y += (r.y - p.y) * stiff;
      }
    }
    for (let it = 0; it < 10; it++) {
      for (let i = 0; i < KNOTS - 1; i++) {
        const a = lash[i]!;
        const b = lash[i + 1]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-3;
        const diff = (d - len) / d;
        if (i === 0) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.5;
          a.y += dy * diff * 0.5;
          b.x -= dx * diff * 0.5;
          b.y -= dy * diff * 0.5;
        }
      }
    }
    const tip = lash[KNOTS - 1]!;
    if (Math.hypot(tip.x - tip.px, tip.y - tip.py) > 0.4) this.still = Math.min(this.still, 0.6);
    return true;
  }

  draw(ctx: CanvasRenderingContext2D): Box[] {
    if (!this.on || this.at.x < 0 || !this.lash.length) return [];
    const k = this.k;
    const lash = this.lash;
    const hand = lash[0]!;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // The aim point: a small pixel crosshair (the crack lands here).
    if (!this.snap) {
      const s = Math.max(2, Math.round(k * 2));
      const { x, y } = { x: Math.round(this.at.x), y: Math.round(this.at.y) };
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const cx = x + dx * s * 2.5 - s / 2;
        const cy = y + dy * s * 2.5 - s / 2;
        ctx.fillStyle = C.aimHi;
        ctx.fillRect(cx - 1, cy - 1, s + 2, s + 2);
        ctx.fillStyle = C.aim;
        ctx.fillRect(cx, cy, s, s);
      }
    }
    // The lash: tapering from the handle to the tip, outline first, then the leather, then a shine.
    const width = (i: number) => (4.4 - 3 * (i / (KNOTS - 1))) * k;
    const seg = (i: number) => {
      const a = lash[i]!;
      const b = lash[i + 1]!;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    ctx.strokeStyle = C.outline;
    for (let i = 0; i < KNOTS - 1; i++) {
      ctx.lineWidth = width(i) + 2.4 * k;
      seg(i);
    }
    ctx.strokeStyle = C.lash;
    for (let i = 0; i < KNOTS - 1; i++) {
      ctx.lineWidth = width(i);
      seg(i);
    }
    // Braid: little light ticks along the first part.
    ctx.strokeStyle = C.lashHi;
    ctx.lineWidth = Math.max(1, 0.9 * k);
    for (let i = 1; i < KNOTS - 4; i += 1) {
      const a = lash[i]!;
      const b = lash[i + 1]!;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const nx = -(b.y - a.y);
      const ny = b.x - a.x;
      const n = Math.hypot(nx, ny) || 1;
      const h = width(i) * 0.32;
      ctx.beginPath();
      ctx.moveTo(mx - (nx / n) * h, my - (ny / n) * h);
      ctx.lineTo(mx + (nx / n) * h * 0.2 + (b.x - a.x) * 0.25, my + (ny / n) * h * 0.2 + (b.y - a.y) * 0.25);
      ctx.stroke();
    }
    // The popper: a frayed tassel at the tip.
    const tip = lash[KNOTS - 1]!;
    const pre = lash[KNOTS - 2]!;
    const ang = Math.atan2(tip.y - pre.y, tip.x - pre.x);
    ctx.strokeStyle = C.popper;
    ctx.lineWidth = Math.max(1, 1.1 * k);
    for (const da of [-0.45, 0, 0.45]) {
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x + Math.cos(ang + da) * 6 * k, tip.y + Math.sin(ang + da) * 6 * k);
      ctx.stroke();
    }
    // The handle: from the hand down and out, leaning into the swing.
    const base = Math.atan2(16, this.sideX * 13) + this.tilt * this.sideX;
    const gl = 19 * k;
    const end = { x: hand.x + Math.cos(base) * gl, y: hand.y + Math.sin(base) * gl };
    ctx.strokeStyle = C.outline;
    ctx.lineWidth = 8 * k;
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.strokeStyle = C.grip;
    ctx.lineWidth = 5.2 * k;
    ctx.stroke();
    // Leather wraps around the grip.
    ctx.strokeStyle = C.wrap;
    ctx.lineWidth = Math.max(1, 1.3 * k);
    const ux = Math.cos(base);
    const uy = Math.sin(base);
    for (const t of [0.35, 0.55, 0.75]) {
      const cx = hand.x + ux * gl * t;
      const cy = hand.y + uy * gl * t;
      ctx.beginPath();
      ctx.moveTo(cx - uy * 2.4 * k - ux * 1.2 * k, cy + ux * 2.4 * k - uy * 1.2 * k);
      ctx.lineTo(cx + uy * 2.4 * k + ux * 1.2 * k, cy - ux * 2.4 * k + uy * 1.2 * k);
      ctx.stroke();
    }
    // A brass collar where the lash starts, and a knob at the end.
    ctx.fillStyle = C.outline;
    ctx.beginPath();
    ctx.arc(hand.x, hand.y, 3.6 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.metal;
    ctx.beginPath();
    ctx.arc(hand.x, hand.y, 2.3 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.outline;
    ctx.beginPath();
    ctx.arc(end.x, end.y, 4.4 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.wrap;
    ctx.beginPath();
    ctx.arc(end.x - 0.6 * k, end.y - 0.6 * k, 2.6 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    let x0 = Math.min(this.at.x, end.x);
    let y0 = Math.min(this.at.y, end.y);
    let x1 = Math.max(this.at.x, end.x);
    let y1 = Math.max(this.at.y, end.y);
    for (const p of lash) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    const m = 12 * k + 6;
    return [{ x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m }];
  }
}
