import { L, pick } from '../domain/speech';
import type { ChildAge } from '../domain/story';
import type { Actor } from '../engine/actor';
import { AIR_S, type Baby } from './baby';
import type { World } from './runtime';
import type { StoryDirector } from './story';

/**
 * Playing with their child, something different at every age: feeding and lullabies for the
 * baby, a ball and "up in the air" for the toddler, races and homework for the schoolkid,
 * pocket money and video games for the teenager, coffee and "when are you getting married?"
 * for the grown-up. The parent you right-clicked is the one who plays.
 */

export interface ChildPlay {
  id: string;
  label: string;
}

const PLAYS: Record<ChildAge, ChildPlay[]> = {
  infant: [
    { id: 'feed', label: '🍼  Feed the baby' },
    { id: 'lullaby', label: '🎶  Sing a lullaby' },
    { id: 'peekaboo', label: '🙈  Peekaboo' },
    { id: 'take', label: '🤲  Hold the baby' },
  ],
  toddler: [
    { id: 'ball', label: '⚽  Play ball' },
    { id: 'toss', label: '🚀  Up in the air!' },
    { id: 'tickle', label: '🤭  Tickle' },
    { id: 'hide', label: '🙈  Hide and seek' },
  ],
  child: [
    { id: 'race', label: '🏃  Race' },
    { id: 'homework', label: '📚  Help with homework' },
    { id: 'ball', label: '⚽  Play ball' },
    { id: 'highfive', label: '✋  High five' },
  ],
  teen: [
    { id: 'money', label: '💸  Pocket money' },
    { id: 'games', label: '🎮  Play video games' },
    { id: 'lecture', label: '🗣  A talk about grades' },
    { id: 'drive', label: '🚗  Driving lesson' },
    { id: 'highfive', label: '✋  High five' },
  ],
  adult: [
    { id: 'coffee', label: '☕  Coffee together' },
    { id: 'hug', label: '🤗  A big hug' },
    { id: 'walk', label: '🚶  A walk together' },
    { id: 'cook', label: '🍲  Cook together' },
    { id: 'selfie', label: '📸  Family selfie' },
    { id: 'marry', label: '💍  "When are you getting married?"' },
  ],
};

export function childPlays(age: ChildAge): ChildPlay[] {
  return PLAYS[age];
}

export class ChildPlayer {
  constructor(
    private readonly w: World,
    private readonly story: StoryDirector,
  ) {}

  /** Busy parents, a busy child and a child that's out can't play. */
  canPlay(parent: Actor, kid: Baby): boolean {
    return parent.mode === 'free' && !this.w.game && !!kid.where() && !kid.held && !this.busy.has(kid);
  }

  /** Children in the middle of something with a parent. */
  private readonly busy = new Set<Baby>();

  play(id: string, parent: Actor, kid: Baby): void {
    const age = kid.age;
    if (age === 'none' || !this.canPlay(parent, kid)) return;
    const w = this.w;
    this.busy.add(kid);
    if (age === 'infant') return this.infant(id, parent, kid);
    parent.mode = 'activity';
    const at = kid.where()!;
    // Walk over to the child first (the child turns to face them).
    const side = parent.x < at.x ? -1 : 1;
    const tx = at.x + side * w.px(age === 'adult' || age === 'teen' ? 16 : 13);
    parent.walkTo(tx, parent.y);
    const ms = (Math.abs(tx - parent.x) / (parent.speed * (w.scale / 3))) * 1000 + 300;
    kid.goTo(at.x, 8);
    this.later(ms, () => {
      parent.faceTowards({ x: kid.x } as Actor);
      kid.facing = parent.x < kid.x ? -1 : 1;
      this.withChild(id, parent, age, kid);
    });
    w.kick();
  }

  // ── The baby (in someone's arms) ─────────────────────────────────────
  private infant(id: string, parent: Actor, b: Baby): void {
    const w = this.w;
    if (b.holder !== parent && !b.handTo(parent)) {
      // Lives with the other parent: they do it.
      parent = b.holder ?? parent;
    }
    const at = () => b.bundleAt() ?? { x: parent.x, y: parent.y - w.px(14) };
    parent.mode = 'activity';
    const done = (ms: number) => this.later(ms, () => this.free(parent, b));
    switch (id) {
      case 'feed': {
        parent.animator.play('rock', { force: true, then: 'rock' });
        const bottle = w.props.add('bottle', 0, 0, 5, { hold: { actor: parent, dx: 7, dy: 20 } });
        w.say(parent, L('Here you go, little one 🍼', 'يلا يا حبيبي 🍼'));
        this.later(1500, () => b.say(L('Gulp gulp gulp 🍼', 'جلب جلب جلب 🍼')));
        this.later(4200, () => {
          w.props.remove(bottle);
          b.say(L('*burp* 😌', '*تكريعة* 😌'));
          w.effect('hearts', at().x, at().y - w.px(10), 1.5);
          w.closeness.gain('activity', parent);
        });
        b.soothe(0);
        return done(5200);
      }
      case 'lullaby': {
        parent.animator.play('rock', { force: true, then: 'rock' });
        w.say(parent, L('Hush little baby, don’t you cry 🎶', 'نام نام يا حبيبي نام 🎶'));
        w.effect('note', parent.x, parent.y - w.px(34), 5);
        this.later(2600, () => {
          b.soothe(30);
          w.effect('zzz', at().x, at().y - w.px(6), 6);
          w.say(parent, L('…asleep 🥹', '…نام 🥹'));
        });
        return done(5000);
      }
      case 'peekaboo': {
        parent.animator.play('blush', { force: true });
        const dad = parent === this.story.roles()?.groom;
        w.say(parent, dad ? L('Where’s dada…? 🙈', 'فين بابا…؟ 🙈') : L('Where’s mama…? 🙈', 'فين ماما…؟ 🙈'));
        this.later(1800, () => {
          parent.animator.play('surprise', { force: true });
          w.say(parent, L('PEEKABOO! 😮', 'بخخخ! 😮'));
        });
        this.later(2400, () => {
          b.say(L('Hihihihi 😆', 'هيهيهيهي 😆'));
          w.effect('hearts', at().x, at().y - w.px(10), 1.5);
          b.soothe(0);
        });
        return done(4000);
      }
      case 'take':
      default: {
        parent.animator.play('rock', { force: true, then: 'rock' });
        w.effect('heart', parent.x, parent.y - w.px(34), 1);
        w.say(parent, pick({ en: ['Come here, little one 🥹', 'Smell that baby smell 🥹'], eg: ['تعالى يا صغنن 🥹', 'ريحة البيبي دي 🥹'] }, w.rnd));
        return done(2500);
      }
    }
  }

  // ── Toddler and up ───────────────────────────────────────────────────
  private withChild(id: string, p: Actor, age: ChildAge, b: Baby): void {
    const w = this.w;
    const n = b.name;
    const girl = b.girl;
    const dad = p === this.story.roles()?.groom;
    const mid = () => ({ x: (p.x + b.x) / 2, y: p.y });
    switch (id) {
      case 'ball': {
        w.say(p, L('Catch! ⚽', 'خد! ⚽'));
        let from: 'p' | 'b' = 'p';
        for (let i = 0; i < 4; i++) {
          this.later(i * 1100, () => {
            const a = from === 'p' ? p.x : b.x;
            const z = from === 'p' ? b.x : p.x;
            const vx = ((z - a) / 1.0) / (w.scale / 3);
            w.props.add('ball', a, p.y - w.px(12), 1.05, { vx, vy: -70, gravity: 140 });
            if (from === 'p') b.animator.play('jump', { force: true });
            else p.animator.play('catch', { force: true });
            from = from === 'p' ? 'b' : 'p';
          });
        }
        this.later(4600, () => {
          b.say(age === 'toddler' ? L('Again! Again! ⚽', 'تاني! تاني! ⚽') : L('Goal!! 🥅', 'جووول!! 🥅'));
          b.animator.play('jump', { force: true });
          this.free(p, b);
        });
        return;
      }
      case 'toss': {
        p.animator.play('cheer', { force: true });
        w.say(p, L('Up you go! 🚀', 'طيارة! 🚀'));
        for (let i = 0; i < 3; i++) this.later(400 + i * (AIR_S * 1000 + 150), () => (b.airAt = w.time));
        this.later(1200, () => b.say(L('Wheeee! 😆', 'هييييه! 😆')));
        this.later(4000, () => {
          w.effect('hearts', b.x, b.y - w.px(30), 1.5);
          b.say(L('Again! 🙌', 'تاني! 🙌'));
          this.free(p, b);
        });
        return;
      }
      case 'tickle': {
        p.animator.play('happy', { force: true });
        w.say(p, L('Tickle tickle tickle! 🤭', 'زغزغة زغزغة! 🤭'));
        for (let i = 0; i < 3; i++) this.later(300 + i * 500, () => b.animator.play('jump', { force: true }));
        this.later(900, () => b.say(L('Hahaha stop! 😆', 'هههههه كفاية! 😆')));
        this.later(2600, () => {
          w.effect('hearts', mid().x, b.y - w.px(30), 1.5);
          this.free(p, b);
        });
        return;
      }
      case 'hide': {
        p.animator.play('think', { force: true });
        w.say(p, L('1… 2… 3… 🙈', 'واحد… اتنين… تلاتة… 🙈'));
        const { left, right } = w.bounds;
        const spot = left + w.rnd() * (right - left);
        b.say(L('Hehe 🤫', 'هيهي 🤫'));
        b.goTo(spot, 12);
        this.later(1600, () => (b.hideUntil = w.time + 6));
        this.later(3800, () => w.say(p, L(`Where’s ${n}…? 👀`, `${n} راح فين…؟ 👀`)));
        this.later(7800, () => {
          b.animator.play('jump', { force: true });
          b.say(L('BOO! 😆', 'بخ! 😆'));
          p.faceTowards({ x: b.x } as Actor);
          p.animator.play('surprise', { force: true, then: 'happy' });
          w.effect('sparkle', b.x, b.y - w.px(24), 1);
          this.free(p, b);
        });
        return;
      }
      case 'race': {
        const { left, right } = w.bounds;
        const goal = b.x < (left + right) / 2 ? right - w.px(20) : left + w.px(20);
        w.say(p, L('Ready… set… GO! 🏁', 'استعد… جاهز… انطلق! 🏁'));
        this.later(900, () => {
          p.walkTo(goal + (goal > b.x ? -1 : 1) * w.px(6), p.y, { run: true, then: 'pout' });
          b.goTo(goal, 10);
        });
        const childWins = w.rnd() < 0.7;
        this.later(900 + (Math.abs(goal - b.x) / (24 * (w.scale / 3))) * 1000 + 400, () => {
          if (childWins) {
            b.animator.play('jump', { force: true });
            b.say(L('I won!! 🏆', 'أنا كسبت!! 🏆'));
            w.say(p, L('You’re too fast for me 😮‍💨', 'إنت أسرع مني 😮‍💨'));
          } else {
            p.animator.play('cheer', { force: true });
            w.say(p, L('Still got it 😎', 'لسه فيا حيل 😎'));
            b.say(L('Not fair! 😤', 'مش عدل! 😤'));
          }
          this.free(p, b);
        });
        return;
      }
      case 'homework': {
        const book = w.props.add('book', b.x + b.facing * w.px(6), b.y - w.px(10), 8);
        p.animator.play('think', { force: true });
        b.say(L('What’s 7 × 8? 🤔', '٧ في ٨ بكام؟ 🤔'));
        this.later(2200, () => w.say(p, L('Umm… 54? 😅', 'اممم… ٥٤؟ 😅')));
        this.later(4400, () => b.say(L('It’s 56! I was testing you 😏', '٥٦! كنت باختبرك 😏')));
        this.later(6600, () => {
          w.props.remove(book);
          w.effect('star', b.x, b.y - w.px(28), 1.2);
          w.say(p, L('That’s my smart one ⭐', 'شاطر يا حبيبي ⭐'));
          this.free(p, b);
        });
        return;
      }
      case 'highfive': {
        p.animator.play('jump', { force: true });
        b.animator.play('jump', { force: true });
        w.say(p, L('High five! ✋', 'كفك! ✋'));
        this.later(350, () => w.effect('sparkle', mid().x, p.y - w.px(30), 0.8));
        this.later(1200, () => {
          b.say(age === 'teen' ? L('Ok that was kinda cool 😎', 'طيب دي كانت حلوة 😎') : L('Yeah! ✋', 'يس! ✋'));
          this.free(p, b);
        });
        return;
      }
      case 'money': {
        const amount = pick({ en: ['20', '50', '100'], eg: ['٢٠', '٥٠', '١٠٠'] }, w.rnd);
        w.say(p, L(`Here, ${amount} pounds 💸`, `خد ${amount} جنيه 💸`));
        for (let i = 0; i < 3; i++) this.later(i * 180, () => w.props.add('coin', p.x, p.y - w.px(20), 1.2, { vx: (b.x - p.x) / 0.9 / (w.scale / 3), vy: -50, gravity: 110 }));
        this.later(1600, () => {
          const happy = amount !== '20' && amount !== '٢٠';
          b.say(happy ? (dad ? L('Best dad ever ❤️', 'أحسن أب في الدنيا ❤️') : L('Best mum ever ❤️', 'أحسن أم في الدنيا ❤️')) : L(`${amount}?! That’s nothing 🙄`, `${amount}؟! دي ما تجيبش حاجة 🙄`));
          b.animator.play(happy ? 'jump' : 'pout', { force: true });
          this.free(p, b);
        });
        return;
      }
      case 'games': {
        const pad = w.props.add('gamepad', b.x + b.facing * w.px(5), b.y - w.px(14), 6, { size: 0.8 });
        const pad2 = w.props.add('gamepad', p.x + p.facing * w.px(5), p.y - w.px(14), 6, { size: 0.8 });
        b.say(L('1v1 me 😎', 'تعالى وان في وان 😎'));
        this.later(2400, () => {
          const teenWins = w.rnd() < 0.75;
          b.say(teenWins ? L('GG, noob 😎', 'جي جي يا نوب 😎') : L('Lag!! That doesn’t count 😤', 'النت فصل!! مش محسوبة 😤'));
          if (teenWins) p.animator.play('pout', { force: true });
          else p.animator.play('cheer', { force: true });
        });
        this.later(5000, () => {
          w.props.remove(pad);
          w.props.remove(pad2);
          w.say(p, L('Rematch. Tomorrow. 😤', 'ماتش تاني. بكرة. 😤'));
          this.free(p, b);
        });
        return;
      }
      case 'lecture': {
        p.animator.play('angry', { force: true });
        w.say(p, L('About your grades… 😤', 'بخصوص درجاتك… 😤'));
        this.later(2000, () => {
          b.animator.play('pout', { force: true });
          b.say(L('Ugh, here we go 🙄', 'يوه بقى 🙄'));
        });
        this.later(4200, () => w.say(p, L('When I was your age… 👴', 'أنا وأنا قدك… 👴')));
        this.later(6200, () => {
          b.say(L('Can I go now? 😑', 'ممكن أمشي بقى؟ 😑'));
          this.free(p, b);
        });
        return;
      }
      case 'coffee': {
        p.animator.play('drink', { force: true, then: 'drink' });
        b.animator.play('drink', { force: true });
        w.effect('steam', mid().x, p.y - w.px(30), 4);
        b.say(dad ? L('How’s work, dad? ☕', 'الشغل عامل إيه يا بابا؟ ☕') : L('Just like old times, mum ☕', 'زي زمان يا ماما ☕'));
        this.later(3200, () => w.say(p, girl ? L('I’m so proud of you ❤️', dad ? 'أنا فخور بيكي ❤️' : 'أنا فخورة بيكي ❤️') : L('I’m so proud of you ❤️', dad ? 'أنا فخور بيك ❤️' : 'أنا فخورة بيك ❤️')));
        this.later(5200, () => {
          p.animator.play('idle', { force: true });
          b.animator.play('idle', { force: true });
          this.free(p, b);
        });
        return;
      }
      case 'hug': {
        p.animator.play('hug', { force: true, then: 'hug' });
        b.animator.play('hug', { force: true });
        w.effect('hearts', mid().x, p.y - w.px(36), 2.5);
        b.say(L('Love you ❤️', 'بحبك ❤️'));
        this.later(3000, () => {
          p.animator.play('idle', { force: true });
          b.animator.play('idle', { force: true });
          this.free(p, b);
        });
        return;
      }
      case 'marry': {
        w.say(p, girl ? L('So… when are you getting married? 💍', 'إمتى نفرح بيكي؟ 💍') : L('So… when are you getting married? 💍', 'إمتى نفرح بيك؟ 💍'));
        this.later(2200, () => {
          b.animator.play('pout', { force: true });
          b.say(L('Not this again 🙄', dad ? 'يا بابا بقى 🙄' : 'يا ماما بقى 🙄'));
        });
        this.later(4400, () => w.say(p, L('I just want grandchildren 🥺', 'نفسي أشيل عيالك 🥺')));
        const someone = w.rnd() < 0.4;
        if (someone) this.later(6400, () => b.say(girl ? L('Actually… someone wants to come over 🙈', 'بصراحة… في حد عايز ييجي يتقدم 🙈') : L('Actually… I met someone 🙈', 'بصراحة… في واحدة في بالي 🙈')));
        this.later(someone ? 8600 : 6400, () => {
          this.free(p, b);
          if (someone) this.story.suitors.come(b);
        });
        return;
      }
      case 'drive': {
        const { left, right } = w.bounds;
        const goal = b.x < (left + right) / 2 ? right - w.px(30) : left + w.px(30);
        b.say(L('Can I drive? Pleeease 🚗', 'ممكن أسوق؟ بليييز 🚗'));
        this.later(1800, () => {
          w.say(p, L('Slowly! SLOWLY! 😰', 'براحة! براحة! 😰'));
          p.walkTo(goal + (goal > b.x ? -1 : 1) * w.px(10), p.y, { run: true, then: 'dizzy' });
          b.goTo(goal, 10);
          w.effect('sweat', p.x + w.px(8), p.y - w.px(34), 2);
        });
        this.later(1800 + (Math.abs(goal - b.x) / (28 * (w.scale / 3))) * 1000 + 500, () => {
          b.animator.play('cheer', { force: true });
          b.say(L('I’m a natural 😎', 'أنا سواق بالفطرة 😎'));
          w.say(p, L('My heart… 🫠', 'قلبي… 🫠'));
          this.free(p, b);
        });
        return;
      }
      case 'walk': {
        const { left, right } = w.bounds;
        const goal = b.x < (left + right) / 2 ? right - w.px(60) : left + w.px(60);
        b.say(girl ? L('Walk with me, like old times? 🚶‍♀️', 'نتمشى سوا زي زمان؟ 🚶‍♀️') : L('Walk with me, like old times? 🚶', 'نتمشى سوا زي زمان؟ 🚶'));
        this.later(1200, () => {
          p.walkTo(goal + (goal > b.x ? -1 : 1) * w.px(12), p.y, { then: 'happy' });
          b.goTo(goal, 14);
        });
        this.later(2600, () => w.say(p, L('You were this small… 🤏🥹', 'كنت قد كده… 🤏🥹')));
        this.later(5200, () => {
          w.effect('hearts', mid().x, p.y - w.px(36), 2);
          b.say(L('And you still worry like I am 😄', 'ولسه بتقلقوا عليا كإني صغير 😄'));
          this.free(p, b);
        });
        return;
      }
      case 'selfie': {
        b.animator.play('cheer', { force: true });
        p.animator.play('happy', { force: true });
        b.say(L('Family selfie! Say cheese 📸', 'سيلفي! قول تشيز 📸'));
        this.later(1500, () => {
          w.flash();
          w.effect('sparkle', mid().x, p.y - w.px(34), 1);
          w.say(p, dad ? L('Wait, is my chin okay? 😅', 'استنى، دقني باينة كويس؟ 😅') : L('Send it to me! 💕', 'ابعتهالي! 💕'));
        });
        this.later(3600, () => {
          b.say(L('Posted ❤️ 128 likes already', 'نزلتها ❤️ ١٢٨ لايك'));
          this.free(p, b);
        });
        return;
      }
      case 'cook': {
        p.animator.play('think', { force: true });
        b.say(L('Teach me your molokhia? 🍲', 'علّمني الملوخية بتاعتك؟ 🍲'));
        w.effect('steam', mid().x, p.y - w.px(26), 5);
        this.later(2400, () => w.say(p, L('The secret is the little gasp 😌', 'السر في الشهقة 😌')));
        this.later(4400, () => {
          b.animator.play('happy', { force: true });
          b.say(L('Tastes like home 🥹', 'طعمها زي البيت 🥹'));
          w.effect('hearts', mid().x, p.y - w.px(36), 1.5);
          this.free(p, b);
        });
        return;
      }
      default:
        this.free(p, b);
    }
  }

  private free(p: Actor, b: Baby): void {
    this.busy.delete(b);
    if (p.mode === 'activity') p.mode = 'free';
    if (p.animator.clip === 'rock' && !this.story.kids.some((k) => k.holder === p && k.age === 'infant')) p.animator.play('idle', { force: true });
    this.w.kick();
  }

  private later(ms: number, fn: () => void): void {
    window.setTimeout(() => {
      fn();
      this.w.renderer.dirty = true;
      this.w.kick();
    }, ms);
  }
}
