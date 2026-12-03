import { type Appearance, BASE_APPEARANCE, CLOTH_COLORS, HAIR_COLORS, type HairStyle, SKIN_TONES } from '../domain/appearance';
import { L, pick } from '../domain/speech';
import { marryOff } from '../domain/story';
import { weddingLook } from '../domain/wardrobe';
import type { Actor } from '../engine/actor';
import { Animator } from '../engine/animator';
import { artCanvas, PROPS } from '../pixel/animals';
import { type Box, drawCharacter } from '../pixel/draw';
import type { HitRect } from '../platform/bridge';
import type { Baby } from './baby';
import { drawBubble, layoutBubble } from './bubbles';
import type { World } from './runtime';
import type { StoryDirector } from './story';

/**
 * Suitors. A grown-up daughter gets visits: a young man walks in with flowers, asks for her hand,
 * her dad asks what he does for a living — and you decide. Say no and he leaves (he'll bring his
 * mother next time); say yes and there's a wedding on the spot, then the two of them walk off the
 * screen together and she never comes back. A grown-up son brings a bride home the same way.
 * Crack the whip at a suitor and he runs for his life.
 */

const SUITOR_NAMES: [string, string][] = [['Karim', 'كريم'], ['Omar', 'عمر'], ['Hassan', 'حسن'], ['Mostafa', 'مصطفى'], ['Ziad', 'زياد'], ['Tarek', 'طارق']];
const BRIDE_NAMES: [string, string][] = [['Salma', 'سلمى'], ['Hana', 'هنا'], ['Malak', 'ملك'], ['Jana', 'جنى'], ['Laila', 'ليلى'], ['Dina', 'دينا']];
const JOBS: [string, string][] = [
  ['an engineer 👷', 'مهندس 👷'],
  ['a doctor 🩺', 'دكتور 🩺'],
  ['a TikToker 📱', 'تيك توكر 📱'],
  ['a programmer 💻', 'مبرمج 💻'],
  ['between jobs… but I love her 🥺', 'لسه بدوّر على شغل… بس بحبها 🥺'],
  ['the owner of a koshary shop 🍝', 'صاحب محل كشري 🍝'],
];

/** Seconds between suitors who come by themselves. */
const VISIT_GAP: [number, number] = [900, 1800];

interface Visit {
  kid: Baby;
  name: string;
  look: Appearance;
  x: number;
  y: number;
  target: number | null;
  run: boolean;
  facing: 1 | -1;
  animator: Animator;
  bubble: { text: string; ttl: number } | null;
  flowers: boolean;
  dressed: boolean;
  /** Set when the visit ends early (a whip, a reset): pending steps do nothing. */
  over: boolean;
  onArrive: (() => void) | null;
  /** Off the screen: the visit is over. */
  leaving: boolean;
}

export class Suitors {
  private v: Visit | null = null;
  private nextAt = 600;

  constructor(
    private readonly w: World,
    private readonly story: StoryDirector,
  ) {}

  get busy(): boolean {
    return this.v !== null;
  }

  /** Walking in or out (keeps the frame rate up). */
  get active(): boolean {
    return !!this.v && (this.v.target !== null || !!this.v.bubble);
  }

  /** Who the visit is for (the menu greys things out for them). */
  get forKid(): Baby | null {
    return this.v?.kid ?? null;
  }

  /** Grown-up children who could get married. */
  candidates(): Baby[] {
    return this.story.kidsHome.filter((k) => k.age === 'adult' && !k.held);
  }

  /** Every so often a suitor comes for a grown-up daughter by himself. */
  maybeVisit(): void {
    const w = this.w;
    if (this.v || !this.story.story.suitorsOn || w.time < this.nextAt) return;
    const girl = this.candidates().find((k) => k.girl);
    this.nextAt = w.time + VISIT_GAP[0] + w.rnd() * (VISIT_GAP[1] - VISIT_GAP[0]);
    if (girl) this.come(girl);
  }

  /** A suitor comes for this child now (from the menu). False when they can't right now. */
  come(kid: Baby): boolean {
    const w = this.w;
    const r = this.story.roles();
    if (this.v || !r || kid.age !== 'adult' || !kid.where() || kid.held) return false;
    if (w.runner || w.game || !w.actors.every((a) => a.mode === 'free')) return false;
    const girl = kid.girl;
    const names = girl ? SUITOR_NAMES : BRIDE_NAMES;
    const [en, eg] = names[Math.floor(w.rnd() * names.length)]!;
    for (const a of w.actors) a.mode = 'activity';
    kid.held = true;
    const { left, right } = w.bounds;
    // In from the nearer side of the screen.
    const fromLeft = kid.x < (left + right) / 2;
    const x = fromLeft ? left - w.px(30) : right + w.px(30);
    const meetAt = kid.x + (fromLeft ? -1 : 1) * w.px(16);
    this.v = {
      kid, name: L(en, eg), look: this.makeLook(girl), x, y: kid.y, target: meetAt, run: false, facing: fromLeft ? 1 : -1,
      animator: new Animator(), bubble: null, flowers: girl, dressed: false, over: false, onArrive: () => this.arrived(), leaving: false,
    };
    this.v.animator.play('walk', { force: true });
    // The parents come over to stand by their child, and everyone turns to see who's at the door.
    const r2 = this.story.roles();
    if (r2) {
      const behind = fromLeft ? 1 : -1;
      const spots: [Actor, number][] = [[r2.bride, kid.x + behind * w.px(16)], [r2.groom, kid.x + behind * w.px(32)]];
      for (const [a, sx] of spots) if (Math.abs(a.x - sx) > w.px(6)) a.walkTo(sx, a.y, { then: 'idle' });
    }
    window.setTimeout(() => {
      for (const a of w.actors) a.faceTowards({ x: this.v?.x ?? x } as Actor);
      w.kick();
    }, 1800);
    kid.facing = fromLeft ? -1 : 1;
    kid.say(girl ? L('Oh! Someone’s here… 🙈', 'يا خبر! في حد جاي… 🙈') : L('Mum, dad… I brought someone 🥰', 'ماما، بابا… جايبلكم حد 🥰'));
    w.kick();
    return true;
  }

  private makeLook(groom: boolean): Appearance {
    const rnd = this.w.rnd;
    const of = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    const base: Appearance = {
      ...BASE_APPEARANCE,
      skin: of(SKIN_TONES),
      hairColor: of(HAIR_COLORS.slice(0, 6)),
      detail: 'none',
      shoes: 'sneakers',
      shoeColor: '#2f2b3a',
    };
    if (groom) {
      return {
        ...base,
        hairStyle: of<HairStyle>(['short', 'side-part', 'buzz', 'messy', 'curly']),
        hairLength: 'short',
        height: of(['medium', 'tall'] as const),
        bodyShape: of(['slim', 'regular'] as const),
        eyebrows: 'thick',
        top: of(['shirt', 'jacket'] as const),
        topColor: of(CLOTH_COLORS),
        innerColor: '#f6f1e9',
        bottom: 'pants',
        bottomColor: '#2f2b3a',
        glasses: rnd() < 0.3 ? 'square' : 'none',
        hat: 'none',
        jewelry: 'none',
      };
    }
    return {
      ...base,
      hairStyle: of<HairStyle>(['long', 'bob', 'ponytail', 'bun', 'curly']),
      hairLength: 'long',
      height: 'medium',
      bodyShape: 'slim',
      top: 'dress',
      topColor: of(CLOTH_COLORS),
      bottom: 'none',
      jewelry: 'earrings',
      hat: 'none',
      glasses: 'none',
      shoes: 'slippers',
      shoeColor: '#f6f1e9',
    };
  }

  private say(text: string): void {
    if (this.v) this.v.bubble = { text, ttl: 3 };
    this.w.kick();
  }

  /** A step that only runs while this visit is still on. */
  private later(v: Visit, ms: number, fn: () => void): void {
    window.setTimeout(() => {
      if (v.over || this.v !== v) return;
      fn();
      this.w.renderer.dirty = true;
      this.w.kick();
    }, ms);
  }

  private arrived(): void {
    const v = this.v!;
    const w = this.w;
    const r = this.story.roles();
    if (!r) return this.end();
    const kid = v.kid;
    const girl = kid.girl;
    const asked = girl ? r.groom : r.bride;
    v.facing = asked.x < v.x ? -1 : 1;
    if (girl) {
      this.say(L(`Good evening, uncle 🙏 I’ve come to ask for ${kid.name}’s hand 💐`, `مساء الخير يا عمي 🙏 جاي أطلب إيد ${kid.name} 💐`));
      kid.animator.play('blush', { force: true });
      kid.say(L('🙈', '🙈'));
    } else {
      kid.say(L(`This is ${v.name}… I want to marry her 💍`, `دي ${v.name}… عايز أتجوزها 💍`));
      this.later(v, 1200, () => this.say(L('Nice to meet you, auntie 🥰', 'تشرفت بحضرتك يا طنط 🥰')));
    }
    this.later(v, 3200, () => {
      if (girl) {
        asked.animator.play('think', { force: true });
        this.w.say(asked, L('And what do you do for a living, son? 💼', 'وبتشتغل إيه يا ابني؟ 💼'));
      } else {
        asked.animator.play('think', { force: true });
        this.w.say(asked, L('So… can you cook, dear? 🍲', 'بتعرفي تطبخي يا حبيبتي؟ 🍲'));
      }
    });
    this.later(v, 5600, () => {
      if (girl) {
        const job = pick({ en: JOBS.map((j) => j[0]), eg: JOBS.map((j) => j[1]) }, w.rnd);
        this.say(L(`I’m ${job}`, `أنا ${job}`));
        if (/TikTok|تيك/.test(job)) this.later(v, 1400, () => {
          asked.animator.play('pout', { force: true });
          w.say(asked, L('…a what? 😐', '…إيه؟ 😐'));
        });
      } else {
        this.say(pick({ en: ['Better than him 😏', 'I’m learning! 🥹'], eg: ['أحسن منه 😏', 'بتعلم! 🥹'] }, w.rnd));
      }
    });
    this.later(v, 8000, () => void this.decide(asked));
  }

  /** You decide (in the asked parent's bubble). */
  private async decide(asked: Actor): Promise<void> {
    const v = this.v;
    if (!v) return;
    const kid = v.kid;
    const girl = kid.girl;
    const answer = await this.story.askChoice(
      asked,
      girl ? L(`${v.name} wants to marry ${kid.name}. What do you say?`, `${v.name} عايز يتجوز ${kid.name}. قولت إيه؟`) : L(`${kid.name} wants to marry ${v.name}. Your blessing?`, `${kid.name} عايز يتجوز ${v.name}. موافقين؟`),
      [
        { label: L('Yes, congratulations 💍', 'موافقين، مبروك 💍'), value: 'yes' },
        { label: L('No ✋', 'لأ ✋'), value: 'no' },
        { label: girl ? L('Ask her 👀', 'اسألها هي 👀') : L('Ask him 👀', 'اسأله هو 👀'), value: 'ask' },
      ],
    );
    if (v.over || this.v !== v) return;
    if (answer === 'ask') {
      asked.faceTowards({ x: kid.x } as Actor);
      this.w.say(asked, girl ? L(`What do you think, ${kid.name}? 👀`, `رأيك إيه يا ${kid.name}؟ 👀`) : L(`Are you sure, ${kid.name}? 👀`, `متأكد يا ${kid.name}؟ 👀`));
      const yes = this.w.rnd() < 0.7;
      this.later(v, 1800, () => {
        kid.animator.play(yes ? 'blush' : 'pout', { force: true });
        kid.say(yes ? L('…yes 🙈', '…موافقة 🙈') : girl ? L('Dad, NO 😳', 'يا بابا لأ 😳') : L('Actually… not yet 😅', 'بصراحة… لسه 😅'));
      });
      this.later(v, 3600, () => (yes ? this.wedding() : this.refuse(asked)));
      return;
    }
    if (answer === 'yes') this.wedding();
    else this.refuse(asked);
  }

  private refuse(asked: Actor): void {
    const v = this.v!;
    const w = this.w;
    const kid = v.kid;
    w.say(asked, kid.girl ? L('Sorry son, she’s not ready ✋', 'معلش يا ابني، لسه بدري عليها ✋') : L('Not yet, my dear ✋', 'لسه بدري يا حبيبتي ✋'));
    asked.animator.play('angry', { force: true, then: 'idle' });
    this.later(v, 2000, () => {
      v.animator.play('sadIdle', { force: true });
      this.say(kid.girl ? L('I’ll come back with my mother 😢', 'هرجع تاني ومعايا ماما 😢') : L('Okay… 🥺', 'ماشي… 🥺'));
    });
    this.later(v, 3800, () => {
      kid.animator.play(w.rnd() < 0.5 ? 'sadIdle' : 'happy', { force: true });
      kid.say(pick({ en: ['😮‍💨 Thank you…', 'You never like anyone 😤'], eg: ['😮‍💨 الحمد لله…', 'إنتو مفيش حد عاجبكم 😤'] }, w.rnd));
      this.walkOff(v, false);
    });
  }

  /** A wedding on the spot — then they walk off together, for good. */
  private wedding(): void {
    const v = this.v!;
    const w = this.w;
    const kid = v.kid;
    const r = this.story.roles();
    if (!r) return this.end();
    const mum = r.bride;
    const dad = r.groom;
    // Into the wedding clothes.
    for (const at of [{ x: kid.x }, { x: v.x }]) w.effect('swirl', at.x, kid.y - w.px(20), 0.9);
    this.later(v, 450, () => {
      kid.dressed = 'wedding';
      v.look = weddingLook(v.look);
      v.dressed = true;
      v.flowers = false;
      w.effect('sparkle', (kid.x + v.x) / 2, kid.y - w.px(36), 1.2);
    });
    this.later(v, 900, () => {
      mum.animator.play('cheer', { force: true });
      w.say(mum, L('Lolololeeey! 🎉', 'لولولولولي! 🎉'));
      w.effect('note', mum.x, mum.y - w.px(36), 6);
      for (const [i, x] of [kid.x - w.px(26), (kid.x + v.x) / 2, v.x + w.px(26)].entries()) {
        window.setTimeout(() => w.props.add('lantern', x, kid.y - w.px(34), 9), i * 250);
      }
    });
    this.later(v, 2600, () => {
      w.props.add('cake', (kid.x + v.x) / 2, kid.y, 7, { size: 1.1 });
      kid.animator.play('happy', { force: true });
      v.animator.play('happy', { force: true });
      w.effect('love', (kid.x + v.x) / 2, kid.y - w.px(40), 3);
      w.screen('love', 4);
      dad.animator.play('cheer', { force: true });
    });
    this.later(v, 4600, () => {
      dad.animator.play('sadIdle', { force: true });
      w.say(dad, kid.girl ? L('My little girl… 😭', 'بنوتي الصغيرة… 😭') : L('My little boy… 😭', 'ابني الصغير… 😭'));
    });
    this.later(v, 6600, () => {
      kid.facing = mum.x < kid.x ? -1 : 1;
      kid.say(L('Bye mum, bye dad… I love you ❤️', 'باي يا ماما، باي يا بابا… بحبكم ❤️'));
      for (const p of [mum, dad]) {
        p.faceTowards({ x: kid.x } as Actor);
        p.animator.play('wave', { force: true, then: 'sadIdle' });
      }
    });
    this.later(v, 9000, () => {
      // Off they go, side by side — and she's gone for good.
      const edge = kid.edgeNear(kid.x);
      kid.leave(() => this.married(v), { line: null, toX: edge });
      v.target = edge + Math.sign(edge - kid.x) * w.px(14);
      v.run = false;
      v.animator.play('walk', { force: true });
      v.leaving = true;
      v.onArrive = null;
    });
  }

  private married(v: Visit): void {
    const w = this.w;
    const kid = v.kid;
    const name = kid.name;
    void this.story.save(marryOff(this.story.story, kid.id, v.name));
    this.end();
    const r = this.story.roles();
    if (!r) return;
    window.setTimeout(() => {
      r.bride.animator.play('sadIdle', { force: true });
      w.say(r.bride, kid.girl ? L(`The house is so empty without ${name} 🥹`, `البيت فاضي من غير ${name} 🥹`) : L(`${name} has his own family now 🥹`, `${name} بقى عنده بيت 🥹`));
      w.kick();
    }, 2000);
  }

  private walkOff(v: Visit, run: boolean): void {
    const w = this.w;
    const { left, right } = w.bounds;
    v.target = v.x < (left + right) / 2 ? left - w.px(40) : right + w.px(40);
    v.run = run;
    v.leaving = true;
    v.onArrive = null;
    v.animator.play(run ? 'run' : 'walk', { force: true });
    this.release(v);
    w.kick();
  }

  /** The parents and the child go back to normal (the suitor may still be walking out). */
  private release(v: Visit): void {
    v.kid.held = false;
    v.kid.dressed = null;
    for (const a of this.w.actors) if (a.mode === 'activity') a.mode = 'free';
  }

  /** The visit is over; a suitor still walking out is drawn until he's off the screen. */
  private end(): void {
    const v = this.v;
    if (!v) return;
    v.over = true;
    this.release(v);
    if (!(v.leaving && v.target !== null)) this.v = null;
    this.nextAt = Math.max(this.nextAt, this.w.time + VISIT_GAP[0]);
    this.w.renderer.dirty = true;
    this.w.kick();
  }

  cancel(): void {
    const v = this.v;
    if (!v) return;
    v.leaving = false;
    this.end();
    this.v = null;
  }

  hitTest(x: number, y: number): boolean {
    const v = this.v;
    if (!v) return false;
    const s = this.w.scale;
    return Math.abs(x - v.x) < 7 * s && y > v.y - 30 * s && y < v.y + 2;
  }

  /** A click: a shy hello. */
  click(): void {
    if (!this.v) return;
    this.v.animator.play('blush', { force: true, then: 'idle' });
    this.say(pick({ en: ['😳 Good evening…', 'H-hi 😅'], eg: ['😳 مساء الخير…', 'أ-أهلاً 😅'] }, this.w.rnd));
  }

  /** The whip: he runs for his life, and the visit is over. */
  whipped(): void {
    const v = this.v;
    if (!v || v.leaving) return;
    const w = this.w;
    const kid = v.kid;
    w.effect('star', v.x, v.y - w.px(32), 0.6);
    v.animator.play('hurt', { force: true });
    this.say(kid.girl ? L('AAAH! 😱 Keep your daughter!!', 'آآآه! 😱 خلّوا بنتكم عندكم!!') : L('AAAH! 😱 I’m going back to my mum!!', 'آآآه! 😱 أنا مروّحة لماما!!'));
    v.over = true;
    window.setTimeout(() => {
      this.walkOff(v, true);
      kid.animator.play(w.rnd() < 0.5 ? 'pout' : 'happy', { force: true });
      kid.say(w.rnd() < 0.5 ? (kid.girl ? L('DAD!! He was the one 😭', 'يا بابا!! ده كان نصيبي 😭') : L('MUM!! 😭', 'يا ماما!! 😭')) : L('😮‍💨 Thank you…', '😮‍💨 الحمد لله…'));
      w.kick();
    }, 500);
  }

  update(dt: number): boolean {
    const v = this.v;
    if (!v) return false;
    const w = this.w;
    let changed = false;
    if (v.bubble) {
      v.bubble.ttl -= dt;
      if (v.bubble.ttl <= 0) v.bubble = null;
      changed = true;
    }
    if (v.target !== null) {
      const dx = v.target - v.x;
      const step = (v.leaving && !v.run ? 30 : 40) * (v.run ? 2.4 : 1) * (w.scale / 3) * dt;
      if (Math.abs(dx) <= step) {
        v.x = v.target;
        v.target = null;
        if (v.leaving) {
          if (!v.over) this.end();
          if (this.v === v) this.v = null;
          return true;
        }
        v.animator.play('idle', { force: true });
        const go = v.onArrive;
        v.onArrive = null;
        go?.();
      } else {
        v.facing = dx > 0 ? 1 : -1;
        v.x += Math.sign(dx) * step;
      }
      changed = true;
    }
    if (v.animator.update(dt)) changed = true;
    return changed;
  }

  draw(ctx: CanvasRenderingContext2D, view: { w: number; h: number }): { boxes: Box[]; hits: HitRect[] } {
    const boxes: Box[] = [];
    const hits: HitRect[] = [];
    const v = this.v;
    if (!v) return { boxes, hits };
    const s = this.w.scale;
    const box = drawCharacter(ctx, v.look, v.animator.frame(), v.x, v.y, s, v.facing);
    boxes.push({ x: box.x - 2, y: box.y - 2, w: box.w + 4, h: box.h + 4 });
    hits.push({ x: v.x - 7 * s, y: v.y - 30 * s, w: 14 * s, h: 30 * s });
    if (v.flowers) {
      const img = artCanvas('flowers', PROPS.flowers);
      const ps = Math.max(2, s - 1);
      const fx = Math.round(v.x + v.facing * 7 * s - (img.width * ps) / 2);
      const fy = Math.round(v.y - 17 * s - img.height * ps);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, fx, fy, img.width * ps, img.height * ps);
      ctx.restore();
      boxes.push({ x: fx - 2, y: fy - 2, w: img.width * ps + 4, h: img.height * ps + 4 });
    }
    if (v.bubble) {
      const layout = layoutBubble(ctx, v.bubble.text, v.x, v.y - 36 * s, v.y, s, view);
      boxes.push(drawBubble(ctx, layout, Math.min(1, v.bubble.ttl / 0.4)));
    }
    return { boxes, hits };
  }
}
