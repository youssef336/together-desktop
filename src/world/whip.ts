import { L, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import type { Box } from '../pixel/draw';
import type { Animal } from './animals';
import type { World } from './runtime';
import { world as native } from '../platform/bridge';

/**
 * Whip mode (right-click → 🪢, Esc to put it away): the cursor turns into a whip and a click on
 * one of them lands a cartoon crack — stars, an "ow!", no harm done. They answer in character:
 * one throws a slipper back at the cursor, the other hides behind the partner, the partner steps
 * in to protect them or just laughs. Overdo it and they both turn their backs on you for a minute.
 */

interface Crack {
  from: { x: number; y: number };
  to: { x: number; y: number };
  t: number;
}

const CRACK_S = 0.28;
const GRUDGE_HITS = 4;
const GRUDGE_WINDOW = 40;
const GRUDGE_S = 60;

let cursorUrl: string | null = null;

/**
 * The whip cursor: a long tan lash with a dark outline that hooks over at the tip and snakes down
 * to a dark leather handle — the tip (top-left) is the click point.
 */
function whipCursor(): string {
  if (cursorUrl) return cursorUrl;
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lash = () => {
    ctx.beginPath();
    ctx.moveTo(4, 10);
    ctx.quadraticCurveTo(10, 2, 19, 6);
    ctx.bezierCurveTo(27, 10, 22, 20, 18, 25);
    ctx.bezierCurveTo(14, 31, 22, 36, 29, 37);
  };
  ctx.strokeStyle = '#5a3a1a';
  ctx.lineWidth = 5;
  lash();
  ctx.stroke();
  ctx.strokeStyle = '#f0b46a';
  ctx.lineWidth = 3;
  lash();
  ctx.stroke();
  // Braid marks along the lash.
  ctx.strokeStyle = '#c8843a';
  ctx.lineWidth = 1;
  for (const [x, y] of [[9, 5], [15, 4], [21, 8], [22, 15], [19, 22], [17, 30], [23, 35]] as const) {
    ctx.beginPath();
    ctx.moveTo(x - 1, y - 1);
    ctx.lineTo(x + 1, y + 1);
    ctx.stroke();
  }
  // Handle.
  ctx.strokeStyle = '#2f1f14';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(29, 37);
  ctx.lineTo(43, 45);
  ctx.stroke();
  ctx.strokeStyle = '#7a4a2c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(30, 37.5);
  ctx.lineTo(42, 44.5);
  ctx.stroke();
  ctx.fillStyle = '#f0b46a';
  for (const t of [0.25, 0.55, 0.85]) ctx.fillRect(30 + 12 * t - 1, 37.5 + 7 * t - 1, 2, 2);
  cursorUrl = `url(${c.toDataURL()}) 4 10, crosshair`;
  return cursorUrl;
}

export class Whip {
  on = false;
  private cracks: Crack[] = [];
  private hits: number[] = [];
  grudgeUntil = -1;

  constructor(
    private readonly w: World,
    private readonly canvas: HTMLCanvasElement,
  ) {}

  get active(): boolean {
    return this.cracks.length > 0;
  }

  get sulking(): boolean {
    return this.w.time < this.grudgeUntil;
  }

  toggle(on = !this.on): void {
    if (on && !this.w.closeness.unlocked('whip')) return;
    this.on = on;
    this.canvas.style.cursor = on ? whipCursor() : '';
    document.body.style.cursor = on ? whipCursor() : '';
    // Take the mouse over the whole screen while the whip is out, so the whip cursor shows at once,
    // everywhere (not only over them). Esc, right-click or the hint puts it away.
    void native.holdCapture(on);
    this.showHint(on);
    const a = this.w.actors.find((x) => x.mode === 'free');
    if (on && a && !this.sulking) {
      a.animator.play('surprise', { force: true });
      this.w.say(a, pick({ en: ['Uh oh… is that a whip? 😰', 'Put that down! 😨'], eg: ['يا نهار… ده كرباج؟ 😰', 'نزّل اللي في إيدك ده! 😨'] }, this.w.rnd));
    }
    this.w.renderer.dirty = true;
    this.w.kick();
  }

  private hint: HTMLDivElement | null = null;

  private showHint(on: boolean): void {
    if (!this.hint) {
      const h = document.createElement('button');
      h.type = 'button';
      h.className = 'td-whip-hint';
      h.textContent = '🪢 Whip out — Esc or right-click to put it away ✕';
      h.addEventListener('click', () => this.toggle(false));
      document.body.appendChild(h);
      this.hint = h as unknown as HTMLDivElement;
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
    const s = this.w.scale;
    this.cracks.push({ from: { x: x - 30 * s, y: y - 22 * s }, to: { x, y }, t: 0 });
    this.w.flash();
    this.w.shake(1, 0.15);
  }

  hitActor(a: Actor, x: number, y: number): void {
    const w = this.w;
    this.crack(x, y);
    w.effect('star', a.x, a.y - w.px(32), 0.5);
    w.effect('pow', x, y, 0.1);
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

  update(dt: number): boolean {
    for (const c of this.cracks) c.t += dt;
    this.cracks = this.cracks.filter((c) => c.t < CRACK_S);
    return this.cracks.length > 0;
  }

  draw(ctx: CanvasRenderingContext2D): Box[] {
    const boxes: Box[] = [];
    const s = this.w.scale;
    for (const c of this.cracks) {
      const u = c.t / CRACK_S;
      // A lash that snaps out along a curve and fades.
      const mid = { x: (c.from.x + c.to.x) / 2 + 10 * s, y: Math.min(c.from.y, c.to.y) - 12 * s * (1 - u) };
      ctx.save();
      ctx.globalAlpha = 1 - u * 0.7;
      ctx.strokeStyle = '#5a3a1a';
      ctx.lineWidth = Math.max(3, s + 1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c.from.x, c.from.y);
      ctx.quadraticCurveTo(mid.x, mid.y, c.to.x, c.to.y);
      ctx.stroke();
      ctx.strokeStyle = '#f0b46a';
      ctx.lineWidth = Math.max(1, s - 1);
      ctx.beginPath();
      ctx.moveTo(c.from.x, c.from.y);
      ctx.quadraticCurveTo(mid.x, mid.y, c.to.x, c.to.y);
      ctx.stroke();
      ctx.restore();
      const x0 = Math.min(c.from.x, c.to.x, mid.x) - 8;
      const y0 = Math.min(c.from.y, c.to.y, mid.y) - 8;
      boxes.push({ x: x0, y: y0, w: Math.max(c.from.x, c.to.x, mid.x) - x0 + 16, h: Math.max(c.from.y, c.to.y, mid.y) - y0 + 16 });
    }
    return boxes;
  }
}
