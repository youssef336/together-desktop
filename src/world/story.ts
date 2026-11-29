import { Baby } from './baby';
import { type Appearance } from '../domain/appearance';
import { advance, babyAge, type BabyKind, bellyOf, LOVE_FOR, nextStep, type Story, storyOf, type StoryStep } from '../domain/story';
import { L, pick } from '../domain/speech';
import { lookFor, type Special, styleOf } from '../domain/wardrobe';
import type { Actor } from '../engine/actor';
import { type ActivityDef, type Ctx, effect, faceEachOther, meet, play, type Step, wait, walkTogether } from '../engine/activity';
import type { World } from './runtime';

/**
 * Their story, on the desktop. The director watches the love they build up and, when it's time,
 * plays the next scene: the proposal, the wedding, the good news, the birth (with a sebou).
 * In between: the belly grows, there are midnight cravings, and later a baby to carry and rock,
 * who grows into a toddler that follows them around.
 */
export class StoryDirector {
  story: Story = storyOf(undefined);
  private special = new Map<string, Special>();
  private checkAt = 8;
  private cravingAt = 0;
  private dirtyLove = false;
  private savedAt = 0;
  readonly baby: Baby;
  /** Set by the wiring: ask you things in a bubble. */
  askChoice: (by: Actor, text: string, options: { label: string; value: string }[]) => Promise<string | null> = async () => null;
  askText: (by: Actor, text: string, def: string) => Promise<string | null> = async () => null;

  constructor(private readonly w: World) {
    this.baby = new Baby(w, this);
  }

  sync(s: Partial<Story> | undefined): void {
    // Love may be ahead of what's stored (saved every couple of minutes).
    const next = storyOf(s);
    if (this.dirtyLove && next.stage === this.story.stage) next.love = Math.max(next.love, this.story.love);
    this.story = next;
    if (next.stageAt === 0 && next.enabled) void this.save({ stageAt: Date.now() });
  }

  private save(patch: Partial<Story>): Promise<void> {
    this.story = { ...this.story, ...patch };
    this.dirtyLove = false;
    this.savedAt = this.w.time;
    return this.w.patchSettings({ story: this.story });
  }

  // ── Roles ──────────────────────────────────────────────────────────────
  /** He proposes; she carries the baby. Trousers style → groom; dress style → bride. */
  roles(): { groom: Actor; bride: Actor } | null {
    const [a, b] = this.w.actors;
    if (!a || !b) return null;
    const sa = styleOf(a.character.appearance);
    const sb = styleOf(b.character.appearance);
    if (sa === 'dress' && sb !== 'dress') return { groom: b, bride: a };
    return { groom: a, bride: b };
  }

  private bride(): Actor | null {
    const [a, b] = this.w.actors;
    if (a && b) return this.roles()!.bride;
    // One of them alone: the one in a dress (or the second of the couple).
    return this.w.actors.find((x) => styleOf(x.character.appearance) === 'dress') ?? null;
  }

  /** Hats the wind blew away (world/seasons.ts): not worn until caught. */
  readonly hatless = new Set<string>();
  private bare = new WeakMap<Appearance, Appearance>();

  /** What an actor wears right now (season / wedding / belly). */
  look(a: Actor): Appearance {
    const belly = a === this.bride() ? bellyOf(this.story) : 0;
    const look = lookFor(a.character.appearance, a.wearing ?? null, this.special.get(a.id) ?? null, belly);
    if (!this.hatless.has(a.id)) return look;
    let bare = this.bare.get(look);
    if (!bare) {
      bare = { ...look, hat: 'none', seasonHat: undefined };
      this.bare.set(look, bare);
    }
    return bare;
  }

  name(a: Actor): string {
    return a.character.nickname || a.character.name;
  }

  // ── Love ───────────────────────────────────────────────────────────────
  onActivity(id: string): void {
    if (!this.story.enabled || this.story.stage !== 'dating') return;
    const gain = LOVE_FOR[id] ?? 1;
    this.story = { ...this.story, love: this.story.love + gain };
    this.dirtyLove = true;
    if (this.w.time - this.savedAt > 90) void this.save({});
  }

  // ── Tick ───────────────────────────────────────────────────────────────
  update(dt: number): boolean {
    const w = this.w;
    let changed = this.baby.update(dt);
    if (!this.story.enabled || w.game) return changed;
    if (w.time >= this.checkAt) {
      this.checkAt = w.time + 6;
      if (this.dirtyLove && w.time - this.savedAt > 120) void this.save({});
      const step = nextStep(this.story);
      if (step && this.canPlay()) this.play(step);
      else if (this.story.stage === 'expecting' && w.time >= this.cravingAt && this.canPlay()) this.craving();
    }
    // Belly size changes slowly; redraw now and then.
    if (this.story.stage === 'expecting' && Math.floor(w.time) % 30 === 0) changed = true;
    return changed;
  }

  private canPlay(): boolean {
    const w = this.w;
    return w.actors.length === 2 && !w.runner && !w.game && w.actors.every((a) => a.mode === 'free' && a.arrived) && !w.whip.sulking;
  }

  /** "Make it happen now" (settings) and the right-click menu. */
  playNext(): boolean {
    const step = nextStep({ ...this.story, enabled: true, forceNext: true });
    if (!step || this.w.actors.length < 2) return false;
    this.w.runner?.finish();
    this.w.runner = null;
    for (const a of this.w.actors) if (a.mode !== 'dragged') a.mode = 'free';
    this.play(step);
    return true;
  }

  private play(step: Exclude<StoryStep, null>): void {
    const r = this.roles();
    if (!r) return;
    const def = { propose: this.proposal(), wedding: this.wedding(), news: this.news(), birth: this.birth() }[step];
    this.w.startScene(def, r.groom, r.bride);
  }

  // ── Scenes ─────────────────────────────────────────────────────────────
  private say(who: 'initiator' | 'partner', en: string | (() => string), eg?: string): Step {
    return {
      name: 'say',
      update: (c) => {
        const text = typeof en === 'function' ? en() : L(en, eg ?? en);
        c.stage.say(who === 'initiator' ? c.initiator : c.partner, text);
        return true;
      },
    };
  }

  private custom(name: string, fn: (c: Ctx) => void): Step {
    return { name, update: (c) => (fn(c), true) };
  }

  private proposal(): ActivityDef {
    let yes = false;
    return {
      id: 'story', label: 'The proposal', emoji: '💍', cooldown: 0, description: 'He goes down on one knee.',
      build: () => [
        this.custom('nervous', (c) => {
          c.stage.effect('sweat', c.initiator.x + c.stage.px(8), c.initiator.y - c.stage.px(34), 1);
          c.stage.say(c.initiator, L('Okay… deep breath. You can do this 😰', 'طيب… خد نفس. إنت قدها 😰'));
        }),
        wait(2.5),
        meet(14),
        faceEachOther(),
        this.custom('kneel', (c) => {
          c.initiator.animator.play('kneel', { force: true, then: 'kneel' });
          this.w.props.add('ring', 0, 0, 9, { hold: { actor: c.initiator, dx: 9, dy: 16 } });
          c.stage.effect('sparkle', c.initiator.x + c.initiator.facing * c.stage.px(9), c.initiator.y - c.stage.px(18), 2);
          c.partner.animator.play('surprise', { force: true, then: 'blush' });
        }),
        wait(1.2),
        this.say('initiator', () => L(`${this.name(this.roles()!.bride)}… will you marry me? 💍`, `${this.name(this.roles()!.bride)}… تتجوزيني؟ 💍`)),
        wait(3),
        this.custom('answer', (c) => {
          const mood = this.w.moodOf(c.partner);
          yes = mood >= 45 || this.story.proposalTries >= 1;
          if (yes) {
            c.partner.animator.play('cheer', { force: true, then: 'happy' });
            c.stage.say(c.partner, pick({ en: ['YES!!! 😭❤️', 'Yes, yes, a thousand times yes! 💍'], eg: ['أيوه!!! 😭❤️', 'أيوه، أيوه، ألف مرة أيوه! 💍'] }, c.stage.rnd));
            c.stage.effect('love', (c.initiator.x + c.partner.x) / 2, c.partner.y - c.stage.px(40), 3);
            c.stage.screen?.('love', 5);
            void this.save({ ...advance(this.story, 'engaged') });
          } else {
            c.partner.animator.play('blush', { force: true });
            c.stage.say(c.partner, L("Let me think about it… 🙈", 'هفكّر… 🙈'));
            void this.save({ proposalTries: this.story.proposalTries + 1, love: this.story.love * 0.6, forceNext: false });
          }
        }),
        wait(2.4),
        {
          name: 'after',
          enter: (c) => {
            if (yes) {
              c.initiator.animator.play('hug', { force: true, then: 'hug' });
              c.partner.animator.play('hug', { force: true, then: 'hug' });
              c.stage.effect('hearts', (c.initiator.x + c.partner.x) / 2, c.partner.y - c.stage.px(38), 3);
            } else {
              c.initiator.animator.play('pout', { force: true });
              c.stage.say(c.initiator, L("Okay… I'll wait 🥺", 'ماشي… هستنى 🥺'));
            }
          },
          update: (_c, dt) => ((this.afterT = (this.afterT ?? 0) + dt) > 3 ? ((this.afterT = 0), true) : false),
        },
      ],
    };
  }
  private afterT = 0;

  private dressUp(special: Special): Step {
    let t = 0;
    let done = false;
    return {
      name: 'dress-up',
      enter: (c) => {
        t = 0;
        done = false;
        for (const a of [c.initiator, c.partner]) {
          a.animator.play('jump', { force: true, then: 'idle' });
          c.stage.effect('swirl', a.x, a.y - c.stage.px(20), 0.9);
        }
      },
      update: (c, dt) => {
        t += dt;
        if (!done && t > 0.45) {
          done = true;
          for (const a of [c.initiator, c.partner]) {
            if (special) this.special.set(a.id, special);
            else this.special.delete(a.id);
            c.stage.effect('sparkle', a.x, a.y - c.stage.px(36), 0.6);
          }
        }
        if (t > 0.1 && t < 0.9) for (const a of [c.initiator, c.partner]) a.facing = Math.floor(t * 10) % 2 === 0 ? 1 : -1;
        return t > 1;
      },
    };
  }

  private wedding(): ActivityDef {
    return {
      id: 'story', label: 'The wedding', emoji: '👰', cooldown: 0, description: 'A suit, a white dress, a zaffa, a cake and a first dance.',
      build: () => [
        this.dressUp('wedding'),
        this.say('partner', "It's our wedding day! 👰🤵", 'النهارده فرحنا! 👰🤵'),
        wait(1.5),
        meet(10),
        faceEachOther(),
        // The zaffa: drums and ululation while they walk.
        effect('note', 'both', 9),
        this.say('partner', 'Lolololeeey! 🎉', 'لولولولولي! 🎉'),
        walkTogether(80),
        this.say('initiator', 'Lolololeeey! 🥁', 'لولولولولي! 🥁'),
        walkTogether(60),
        faceEachOther(),
        this.custom('cake', (c) => {
          const x = (c.initiator.x + c.partner.x) / 2;
          this.w.props.add('cake', x, c.partner.y, 9, { size: 1.2 });
          c.stage.say(c.initiator, L("Let's cut the cake 🎂", 'يلا نقطع التورتة 🎂'));
        }),
        play('happy', 'happy', 3),
        this.custom('kiss', (c) => {
          c.stage.effect('love', (c.initiator.x + c.partner.x) / 2, c.partner.y - c.stage.px(40), 4);
          c.stage.screen?.('love', 6);
        }),
        play('hug', 'hug', 3.5),
        this.say('partner', 'First dance? 💃', 'أول رقصة؟ 💃'),
        play('dance', 'dance', 0.1),
        effect('note', 'both', 6),
        wait(6),
        this.custom('married', (c) => {
          c.stage.say(c.initiator, L('I love you, wife ❤️', 'بحبك يا مراتي ❤️'));
          void this.save({ ...advance(this.story, 'married') });
          // Back to everyday clothes after a while.
          window.setTimeout(() => this.changeBack(), 150_000);
        }),
        wait(2),
        this.say('partner', 'And I love you, husband ❤️', 'وأنا بحبك يا جوزي ❤️'),
        wait(2),
      ],
    };
  }

  private changeBack(): void {
    const w = this.w;
    for (const a of w.actors) {
      if (!this.special.has(a.id)) continue;
      this.special.delete(a.id);
      w.effect('swirl', a.x, a.y - w.px(20), 0.9);
    }
    w.renderer.dirty = true;
    w.kick();
  }

  private news(): ActivityDef {
    return {
      id: 'story', label: 'Good news', emoji: '🤰', cooldown: 0, description: "She has news: they're having a baby.",
      build: () => [
        // She goes to him this time.
        {
          name: 'meet',
          enter: (c) => c.partner.walkTo(c.initiator.x + (c.partner.x < c.initiator.x ? -1 : 1) * c.stage.px(13), c.initiator.y),
          update: (c) => c.partner.arrived,
        },
        faceEachOther(),
        this.say('partner', 'I have news… 🤭', 'عندي خبر حلو… 🤭'),
        wait(2.2),
        this.say('initiator', 'What? Tell me!', 'إيه؟ قولي!'),
        wait(2),
        this.say('partner', "We're having a baby! 👶", 'هنجيب بيبي! 👶'),
        wait(1.5),
        play('jump', 'happy', 1),
        this.say('initiator', 'REALLY?!! 😭❤️', 'بجد؟!! 😭❤️'),
        effect('love', 'between', 3),
        play('hug', 'hug', 3.5),
        this.custom('expecting', () => {
          void this.save({ ...advance(this.story, 'expecting') });
          this.cravingAt = this.w.time + 240;
          window.setTimeout(() => void this.askKind(), 2500);
        }),
      ],
    };
  }

  private async askKind(): Promise<void> {
    const b = this.bride();
    if (!b) return;
    const kind = await this.askChoice(b, L('A boy or a girl? 🍼', 'ولد ولا بنت؟ 🍼'), [
      { label: L('Boy 💙', 'ولد 💙'), value: 'boy' },
      { label: L('Girl 💗', 'بنت 💗'), value: 'girl' },
      { label: L('Surprise 🎁', 'مفاجأة 🎁'), value: 'surprise' },
    ]);
    if (kind === 'boy' || kind === 'girl') {
      await this.save({ babyKind: kind });
      this.w.say(b, kind === 'boy' ? L('A little boy 💙', 'ولد صغنن 💙') : L('A little girl 💗', 'بنوتة صغننة 💗'));
    }
  }

  /** Midnight cravings: she wants something, he runs off and brings it back. */
  private craving(): void {
    const w = this.w;
    this.cravingAt = w.time + 300 + w.rnd() * 300;
    const r = this.roles();
    if (!r) return;
    const { groom, bride } = r;
    const want = pick({ en: ['I want mango. Now. 🥭', 'I need mango, please 🥺🥭'], eg: ['عايزة مانجا. دلوقتي. 🥭', 'نفسي في مانجا 🥺🥭'] }, w.rnd);
    bride.animator.play('pout', { force: true });
    w.say(bride, want);
    groom.mode = 'activity';
    bride.mode = 'activity';
    window.setTimeout(() => {
      w.say(groom, L('On it! 🏃', 'حاضر حاضر! 🏃'));
      const { left, right } = w.bounds;
      const edge = groom.x < (left + right) / 2 ? left - w.px(30) : right + w.px(30);
      const back = groom.x;
      groom.walkTo(edge, groom.y, { run: true });
      const out = (Math.abs(edge - groom.x) / (groom.speed * 2.2 * (w.scale / 3))) * 1000;
      window.setTimeout(() => {
        groom.hidden = true;
        window.setTimeout(() => {
          groom.hidden = false;
          groom.walkTo(bride.x + (back < bride.x ? -1 : 1) * w.px(13), bride.y, { run: true, then: 'cheer' });
          const mango = w.props.add('mango', 0, 0, 30, { hold: { actor: groom, dx: 0, dy: 40 } });
          const ret = (Math.abs(bride.x - edge) / (groom.speed * 2.2 * (w.scale / 3))) * 1000 + 300;
          window.setTimeout(() => {
            w.props.remove(mango);
            w.props.add('mango', 0, 0, 3, { hold: { actor: bride, dx: 6, dy: 18 } });
            groom.faceTowards(bride);
            bride.animator.play('happy', { force: true });
            w.say(bride, L('Best husband ever ❤️', 'إنت أحسن جوز في الدنيا ❤️'));
            w.effect('hearts', bride.x, bride.y - w.px(38), 1.5);
            for (const a of [groom, bride]) if (a.mode === 'activity') a.mode = 'free';
            w.kick();
          }, ret);
          w.kick();
        }, 2500);
        w.kick();
      }, out + 200);
      w.kick();
    }, 1800);
  }

  private birth(): ActivityDef {
    return {
      id: 'story', label: 'The baby', emoji: '👶', cooldown: 0, description: 'A stork flies in with a bundle.',
      build: () => [
        this.custom('time', (c) => {
          c.partner.animator.play('surprise', { force: true });
          c.stage.effect('sweat', c.partner.x + c.stage.px(8), c.partner.y - c.stage.px(34), 1);
        }),
        this.say('partner', "Oh… it's time! 😮", 'آه… الوقت جه! 😮'),
        wait(1.5),
        meet(14, { run: true }),
        this.say('initiator', 'Now?! Okay okay okay! 😱', 'دلوقتي؟! طيب طيب طيب! 😱'),
        this.stork(),
        this.custom('hold', (c) => {
          c.partner.animator.play('rock', { force: true, then: 'rock' });
          c.stage.effect('sparkle', c.partner.x, c.partner.y - c.stage.px(26), 1.5);
          const kind: BabyKind = this.story.babyKind ?? (c.stage.rnd() < 0.5 ? 'boy' : 'girl');
          void this.save({ ...advance(this.story, 'parents'), babyKind: kind });
          this.baby.born(c.partner);
        }),
        this.say('partner', 'Look… so tiny 🥹', 'بص… صغنن أوي 🥹'),
        wait(2),
        play('cheer', null, 1),
        effect('love', 'between', 3),
        this.custom('name', () => window.setTimeout(() => void this.nameBaby(), 600)),
        wait(1),
      ],
    };
  }

  /** The stork flies in from the side, drops the bundle into her arms, and flies off. */
  private stork(): Step {
    let t = 0;
    let dropped = false;
    return {
      name: 'stork',
      enter: (c) => {
        t = 0;
        dropped = false;
        const s = c.stage.scale;
        const { left } = c.stage.bounds;
        const y = c.partner.y - 70 * s;
        const fly = 2.4;
        const vx = (c.partner.x - (left - 40 * s)) / fly / (s / 3);
        this.storkProp = this.w.props.add('stork', left - 40 * s, y, fly + 3, { vx, size: 1.2 });
      },
      update: (c, dt) => {
        t += dt;
        const p = this.storkProp;
        if (!dropped && p && t >= 2.4) {
          dropped = true;
          p.vy = -20;
          this.w.props.add('bundle', c.partner.x, p.y - 4 * c.stage.scale, 1.2, { vy: 40, gravity: 60, floor: c.partner.y - 14 * c.stage.scale });
          c.stage.effect('sparkle', c.partner.x, c.partner.y - c.stage.px(30), 1);
        }
        return t > 3.6;
      },
    };
  }
  private storkProp: ReturnType<World['props']['add']> | null = null;

  private async nameBaby(): Promise<void> {
    const r = this.roles();
    if (!r) return;
    const girl = this.story.babyKind === 'girl';
    const name = await this.askText(r.bride, L('What do we name the baby? 👶', 'هنسمي البيبي إيه؟ 👶'), girl ? L('Lily', 'ليلى') : L('Adam', 'آدم'));
    await this.save({ babyName: name?.trim() || (girl ? L('Lily', 'ليلى') : L('Adam', 'آدم')) });
    this.sebou();
  }

  /** The sebou: a week-old baby, candles and «اسمع كلام أمك». */
  private sebou(): void {
    const w = this.w;
    const r = this.roles();
    if (!r) return;
    const { groom, bride } = r;
    const n = this.story.babyName ?? '';
    w.say(groom, L(`Welcome, ${n}! 🕯️`, `أهلاً يا ${n}! 🕯️`));
    for (const [i, x] of [bride.x - w.px(22), (bride.x + groom.x) / 2, groom.x + w.px(22)].entries()) {
      window.setTimeout(() => w.props.add('lantern', x, bride.y - w.px(34), 12), i * 300);
    }
    window.setTimeout(() => w.say(bride, L("Listen to your mum! 🥹", 'اسمع كلام مامتك! 🥹')), 2200);
    window.setTimeout(() => w.say(groom, L('…and your dad! 😄', '…وكلام باباك كمان! 😄')), 4600);
    window.setTimeout(() => {
      w.effect('sparkle', bride.x, bride.y - w.px(30), 2);
      w.effect('zzz', bride.x + w.px(6), bride.y - w.px(24), 4);
      w.kick();
    }, 6500);
    w.kick();
  }

  /** The settings page: start over. */
  reset(): void {
    this.special.clear();
    this.baby.clear();
  }

  /** Babies, bundles and toddlers are drawn by the baby module. */
  get babyAge(): ReturnType<typeof babyAge> {
    return babyAge(this.story);
  }
}
