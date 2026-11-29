import { type Appearance, BASE_APPEARANCE } from '../domain/appearance';
import type { ChildAge } from '../domain/story';
import { seasonalLook } from '../domain/wardrobe';
import { L, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import { Animator } from '../engine/animator';
import { artCanvas, babyBitmap, type BabyMood } from '../pixel/animals';
import { type Box, drawCharacter } from '../pixel/draw';
import type { HitRect } from '../platform/bridge';
import { drawBubble, layoutBubble } from './bubbles';
import type { World } from './runtime';
import type { StoryDirector } from './story';

/**
 * Their baby. First a bundle carried in one parent's arms (now and then it cries and gets rocked,
 * now and then it's handed over: "your turn"), later a toddler who toddles after them.
 */
export class Baby {
  holder: Actor | null = null;
  x = 0;
  y = 0;
  facing: 1 | -1 = 1;
  private target: number | null = null;
  readonly animator = new Animator();
  private cryAt = 120;
  private handAt = 200;
  private thinkAt = 0;
  bubble: { text: string; ttl: number } | null = null;
  /** Crying / asleep until this world time. */
  private cryUntil = 0;
  private sleepUntil = 0;
  private lookCache: { key: string; look: Appearance } | null = null;

  constructor(
    private readonly w: World,
    private readonly story: StoryDirector,
  ) {}

  get age(): 'none' | ChildAge {
    return this.story.babyAge;
  }

  get active(): boolean {
    return this.age !== 'none' && this.age !== 'infant' && this.target !== null;
  }

  /** Pixel scale per age: little ones are drawn a size smaller. */
  private scaleFor(age: ChildAge): number {
    const s = this.w.scale;
    return age === 'toddler' || age === 'child' ? Math.max(2, s - 1) : s;
  }

  private lastAge: ChildAge | 'none' | null = null;

  /** A new age: a birthday, a cake, and something to say about it. */
  private birthday(age: ChildAge): void {
    const w = this.w;
    const name = this.story.story.babyName ?? '';
    const parents = w.actors.filter((a) => a.mode === 'free');
    const x = age === 'toddler' && this.holder ? this.holder.x : this.x;
    const y = this.holder?.y ?? this.y;
    w.props.add('cake', x + w.px(14), y, 10, { size: 1.1 });
    w.effect('love', x, y - w.px(40), 2.5);
    parents.forEach((p, i) => {
      p.faceTowards({ x } as Actor);
      p.animator.play('cheer', { force: true });
      if (i === 0) w.say(p, L(`Happy birthday, ${name}! 🎂`, `كل سنة وانت طيب يا ${name}! 🎂`));
    });
    const girl = this.story.story.babyKind === 'girl';
    const line = {
      infant: '',
      toddler: L('Mama! Dada! 🧸', 'ماما! بابا! 🧸'),
      child: L('First day of school! 🎒', 'أول يوم مدرسة! 🎒'),
      teen: L("I'm not a kid anymore 😎", 'أنا كبرت خلاص 😎'),
      adult: girl ? L("I'm all grown up! 👩", 'بقيت ست كبيرة! 👩') : L("I'm a grown man now! 👨", 'بقيت راجل! 👨'),
    }[age];
    window.setTimeout(() => line && this.say(line), 1800);
    w.kick();
  }

  born(holder: Actor): void {
    this.holder = holder;
    this.cryAt = this.w.time + 150;
    this.handAt = this.w.time + 240;
  }

  clear(): void {
    this.holder = null;
    this.bubble = null;
  }

  private say(text: string): void {
    this.bubble = { text, ttl: 2.5 };
    this.w.kick();
  }

  update(dt: number): boolean {
    const w = this.w;
    const age = this.age;
    if (age === 'none') {
      this.holder = null;
      return false;
    }
    let changed = false;
    if (this.lastAge !== null && this.lastAge !== age && this.lastAge !== 'none' && age !== 'infant') this.birthday(age);
    this.lastAge = age;
    if (this.bubble) {
      this.bubble.ttl -= dt;
      if (this.bubble.ttl <= 0) this.bubble = null;
      changed = true;
    }
    const roles = this.story.roles();
    const parents = w.actors;
    if (age === 'infant') {
      if (!this.holder || !parents.includes(this.holder)) this.holder = roles?.bride ?? parents[0] ?? null;
      const h = this.holder;
      if (!h) return changed;
      if (w.time >= this.cryAt && h.mode === 'free') {
        this.cryAt = w.time + 180 + w.rnd() * 200;
        this.say(L('Waaaah 😭', 'واااااء 😭'));
        this.cryUntil = w.time + 3;
        this.sleepUntil = w.time + 18;
        h.animator.play('rock', { force: true, then: 'rock' });
        h.nextThinkAt = w.time + 8;
        window.setTimeout(() => {
          w.say(h, pick({ en: ['Shh shh, I’m here 🥹', 'Hush little one…'], eg: ['هش هش، أنا هنا 🥹', 'نام يا حبيبي نام…'] }, w.rnd));
          w.effect('zzz', h.x + h.facing * w.px(6), h.y - w.px(24), 4);
          window.setTimeout(() => h.mode === 'free' && h.animator.play('idle', { force: true }), 5000);
          w.kick();
        }, 1500);
        changed = true;
      }
      const other = parents.find((p) => p !== h);
      if (w.time >= this.handAt && other && h.mode === 'free' && other.mode === 'free' && !w.runner) {
        this.handAt = w.time + 200 + w.rnd() * 200;
        w.say(h, pick({ en: ['Your turn 😮‍💨', 'Hold the baby for a bit?'], eg: ['شيله شوية 😮‍💨', 'خد البيبي شوية؟'] }, w.rnd));
        other.walkTo(h.x + (other.x < h.x ? -1 : 1) * w.px(12), h.y, { then: 'rock' });
        other.nextThinkAt = w.time + 10;
        const ms = (Math.abs(h.x - other.x) / (other.speed * (w.scale / 3))) * 1000 + 400;
        window.setTimeout(() => {
          if (other.mode !== 'free') return;
          this.holder = other;
          w.effect('heart', other.x, other.y - w.px(34), 1);
          w.kick();
        }, ms);
      }
      return changed;
    }
    // Toddler and up: walks after a parent (a grown-up a little further off).
    const follow = this.holder && parents.includes(this.holder) ? this.holder : (roles?.bride ?? parents[0]);
    if (!follow) return changed;
    if (this.x === 0) {
      this.x = follow.x - w.px(14);
      this.y = follow.y;
    }
    this.y = follow.y;
    if (w.time >= this.thinkAt) {
      this.thinkAt = w.time + 3 + w.rnd() * 4;
      const gap = follow.x - this.x;
      const far = age === 'adult' || age === 'teen' ? 60 : 24;
      if (Math.abs(gap) > w.px(far)) this.target = follow.x - Math.sign(gap) * w.px(far * 0.6);
      else if (w.rnd() < 0.3) this.target = this.x + (w.rnd() - 0.5) * w.px(age === 'adult' ? 80 : 40);
      if (w.rnd() < 0.08) this.say(pick(CHATTER[age], w.rnd));
      if (w.rnd() < 0.1 && parents.length === 2) this.holder = parents.find((p) => p !== this.holder) ?? this.holder;
    }
    if (this.target !== null) {
      const { left, right } = w.bounds;
      this.target = Math.max(left, Math.min(right, this.target));
      const dx = this.target - this.x;
      const stepPx = (age === 'toddler' ? 16 : age === 'child' ? 24 : 28) * (w.scale / 3) * dt;
      if (this.animator.clip !== 'walk') this.animator.play('walk', { force: true, speed: 1.2 });
      if (Math.abs(dx) <= stepPx) {
        this.x = this.target;
        this.target = null;
        this.animator.play('idle', { force: true });
      } else {
        this.facing = dx > 0 ? 1 : -1;
        this.x += Math.sign(dx) * stepPx;
      }
      changed = true;
    }
    if (this.animator.update(dt)) changed = true;
    return changed;
  }

  /** The child, looking like the two of them, at their age (and dressed for the season once grown up). */
  private look(age: ChildAge): Appearance {
    const r = this.story.roles();
    const kind = this.story.story.babyKind ?? 'boy';
    const mum = r?.bride.character.appearance ?? BASE_APPEARANCE;
    const dad = r?.groom.character.appearance ?? BASE_APPEARANCE;
    const season = r?.groom.wearing ?? null;
    const key = `${kind}|${age}|${season}|${mum.skin}|${dad.hairColor}|${mum.hairColor}`;
    if (this.lookCache?.key === key) return this.lookCache.look;
    const girl = kind === 'girl';
    const base: Appearance = {
      ...BASE_APPEARANCE,
      skin: mum.skin,
      eyeColor: dad.eyeColor,
      eyeShape: mum.eyeShape,
      hairColor: girl ? mum.hairColor : dad.hairColor,
      detail: 'blush',
      shoes: 'sneakers',
      shoeColor: '#f6f1e9',
    };
    const byAge: Record<ChildAge, Partial<Appearance>> = {
      infant: {},
      toddler: girl
        ? { hairStyle: 'twin-tails', hairLength: 'short', height: 'short', bodyShape: 'slim', top: 'dress', topColor: '#f4a8c0', bottom: 'none', mouth: 'cat', eyeSize: 2 }
        : { hairStyle: 'messy', hairLength: 'short', height: 'short', bodyShape: 'slim', top: 'tee', topColor: '#9fd0d8', bottom: 'shorts', bottomColor: '#f2c58c', mouth: 'cat', eyeSize: 2 },
      child: girl
        ? { hairStyle: 'ponytail', hairLength: 'medium', height: 'medium', bodyShape: 'slim', top: 'dress', topColor: '#a7b8e8', bottom: 'none', hat: 'bow', hatColor: '#e8707f', eyeSize: 2 }
        : { hairStyle: 'short', hairLength: 'short', height: 'medium', bodyShape: 'slim', top: 'shirt', topColor: '#f6f1e9', bottom: 'shorts', bottomColor: '#5a6a8a', eyeSize: 2 },
      teen: girl
        ? { hairStyle: 'long', hairLength: 'long', height: 'short', bodyShape: 'slim', top: 'tee', topColor: '#c9b3e0', bottom: 'skirt', bottomColor: '#2f2b3a', jewelry: 'earrings' }
        : { hairStyle: 'messy', hairLength: 'medium', height: 'short', bodyShape: 'slim', top: 'hoodie', topColor: '#6d8a6f', bottom: 'pants', bottomColor: '#3a3f55', hat: 'cap', hatColor: '#2f2b3a' },
      adult: girl
        ? { hairStyle: mum.hairStyle, hairLength: 'long', height: 'medium', bodyShape: 'regular', top: 'dress', topColor: '#9fd0d8', bottom: 'none', jewelry: 'necklace' }
        : { hairStyle: 'side-part', hairLength: 'short', height: 'tall', bodyShape: 'regular', top: 'shirt', topColor: '#a7b8e8', bottom: 'pants', bottomColor: '#3a3f55', eyebrows: 'thick' },
    };
    let look: Appearance = { ...base, ...byAge[age] };
    // Grown up: seasonal clothes like their parents.
    if (age === 'adult' || age === 'teen') look = seasonalLook(look, season);
    this.lookCache = { key, look };
    return look;
  }

  private bundleAt(): { x: number; y: number } | null {
    const h = this.holder;
    if (!h || h.hidden) return null;
    const f = h.animator.frame();
    if (f.lie) return { x: h.x, y: h.y - 4 * this.w.scale };
    return { x: h.x + h.facing * 3 * this.w.scale, y: h.y - (f.lift ?? 0) * this.w.scale - 12 * this.w.scale };
  }

  draw(ctx: CanvasRenderingContext2D, view: { w: number; h: number }): { boxes: Box[]; hits: HitRect[] } {
    const boxes: Box[] = [];
    const hits: HitRect[] = [];
    const s = this.w.scale;
    let head: { x: number; top: number; feet: number } | null = null;
    if (this.age === 'infant') {
      const at = this.bundleAt();
      if (!at) return { boxes, hits };
      const r = this.story.roles();
      const mum = r?.bride.character.appearance;
      const dad = r?.groom.character.appearance;
      const kind = this.story.story.babyKind ?? 'boy';
      const mood: BabyMood = this.w.time < this.cryUntil ? 'cry' : this.w.time < this.sleepUntil ? 'sleep' : 'calm';
      const skin = mum?.skin ?? '#f5c9a6';
      const hair = (kind === 'girl' ? mum?.hairColor : dad?.hairColor) ?? '#5a3825';
      const img = artCanvas(`baby|${kind}|${mood}|${skin}|${hair}`, babyBitmap(kind, mood, skin, hair));
      const ps = Math.max(2, s - 1);
      const w = img.width * ps;
      const h = img.height * ps;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, Math.round(at.x - w / 2), Math.round(at.y - h), w, h);
      ctx.restore();
      const b = { x: at.x - w / 2, y: at.y - h, w, h };
      boxes.push({ x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 });
      hits.push(b);
      head = { x: at.x, top: b.y, feet: at.y };
    } else if (this.age !== 'none') {
      const ps = this.scaleFor(this.age);
      const box = drawCharacter(ctx, this.look(this.age), this.animator.frame(), this.x, this.y, ps, this.facing);
      boxes.push({ x: box.x - 2, y: box.y - 2, w: box.w + 4, h: box.h + 4 });
      const hit = { x: this.x - 7 * ps, y: this.y - 28 * ps, w: 14 * ps, h: 28 * ps };
      hits.push(hit);
      head = { x: this.x, top: this.y - 30 * ps, feet: this.y };
    }
    if (this.bubble && head) {
      const layout = layoutBubble(ctx, this.bubble.text, head.x, head.top, head.feet, Math.max(2, s - 1), view);
      boxes.push(drawBubble(ctx, layout, Math.min(1, this.bubble.ttl / 0.4)));
    }
    return { boxes, hits };
  }

  hitTest(x: number, y: number): boolean {
    const s = this.w.scale;
    if (this.age === 'infant') {
      const at = this.bundleAt();
      return !!at && Math.abs(x - at.x) < 6 * s && y > at.y - 10 * s && y < at.y + 2;
    }
    if (this.age !== 'none') {
      const ps = this.scaleFor(this.age);
      return Math.abs(x - this.x) < 7 * ps && y > this.y - 28 * ps && y < this.y + 2;
    }
    return false;
  }

  click(): void {
    const w = this.w;
    const at = this.age === 'infant' ? this.bundleAt() : { x: this.x, y: this.y - 20 * w.scale };
    if (at) w.effect('heart', at.x, at.y - 8 * w.scale, 1);
    this.say(pick({ en: ['Hehe 👶', 'Goo goo!', '😊'], eg: ['هيهي 👶', 'جوو جوو!', '😊'] }, w.rnd));
    if (this.age !== 'infant' && this.age !== 'none') this.animator.play(this.age === 'adult' ? 'wave' : 'jump', { force: true });
  }
}

const CHATTER: Record<ChildAge, { en: string[]; eg: string[] }> = {
  infant: { en: ['Goo goo'], eg: ['جوو جوو'] },
  toddler: { en: ['Mama! 👶', 'Dada!', 'Hehe 👶'], eg: ['ماما! 👶', 'بابا!', 'هيهي 👶'] },
  child: { en: ['Can I play outside? ⚽', 'I got a star at school ⭐', 'Why is the sky blue?'], eg: ['ممكن ألعب برة؟ ⚽', 'خدت نجمة في المدرسة ⭐', 'هي السما زرقا ليه؟'] },
  teen: { en: ['Ugh, mum 🙄', 'Can I have money? 💸', 'You don’t understand 😤'], eg: ['يوه يا ماما 🙄', 'ممكن فلوس؟ 💸', 'إنتو مش فاهمين 😤'] },
  adult: { en: ['Love you both ❤️', 'Coffee, dad? ☕', 'I’ll visit Friday 🏠'], eg: ['بحبكم إنتو الاتنين ❤️', 'قهوة يا بابا؟ ☕', 'هعدي عليكم الجمعة 🏠'] },
};
