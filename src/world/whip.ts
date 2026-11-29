import { L, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import type { Box } from '../pixel/draw';
import type { Animal } from './animals';
import type { World } from './runtime';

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

/** A little pixel whip for the cursor (handle bottom-left, lash curling up-right). */
function whipCursor(): string {
  if (cursorUrl) return cursorUrl;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x * 2, y * 2, 2, 2);
  };
  // Handle.
  for (let i = 0; i < 5; i++) {
    px(1 + i, 14 - i, '#3a2a35');
    px(2 + i, 14 - i, '#7a4a2c');
  }
  // Lash.
  const lash: [number, number][] = [[7, 9], [8, 8], [9, 7], [10, 6], [11, 5], [12, 4], [13, 4], [14, 3], [14, 2], [13, 1], [12, 1]];
  for (const [x, y] of lash) px(x, y, '#5a3825');
  cursorUrl = `url(${c.toDataURL()}) 24 2, crosshair`;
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
    this.on = on;
    this.canvas.style.cursor = on ? whipCursor() : '';
    const a = this.w.actors.find((x) => x.mode === 'free');
    if (on && a && !this.sulking) {
      a.animator.play('surprise', { force: true });
      this.w.say(a, pick({ en: ['Uh oh… is that a whip? 😰', 'Put that down! 😨'], eg: ['يا نهار… ده كرباج؟ 😰', 'نزّل اللي في إيدك ده! 😨'] }, this.w.rnd));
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
    this.hits = [...this.hits.filter((t) => w.time - t < GRUDGE_WINDOW), w.time];
    if (this.hits.length >= GRUDGE_HITS) {
      this.hits = [];
      this.grudge();
      return;
    }
    w.say(a, pick({ en: ['OW! 😫', 'Hey!! That hurts!', 'Ouch ouch ouch!', 'What did I do?! 😭'], eg: ['آآآه! 😫', 'يا عم!! بيوجع!', 'آي آي آي!', 'أنا عملت إيه؟! 😭'] }, w.rnd));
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
      ctx.strokeStyle = '#5a3825';
      ctx.lineWidth = Math.max(2, s);
      ctx.lineCap = 'round';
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
