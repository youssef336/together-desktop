import {
  addXp, allowed, COOLDOWN_MS, type Daily, EMPTY_DAILY, type Feature, FEATURE_LABEL, GAIN, LEVEL_OF, newlyUnlocked, PRESENCE_S,
  LEVEL_XP, QUEST, questOf, rollDay, tickQuest, unlocked, type XpSource,
} from '../domain/closeness';
import { L } from '../domain/speech';
import type { Actor } from '../engine/actor';
import type { Box } from '../pixel/draw';
import type { World } from './runtime';

interface Star {
  x: number;
  y: number;
  age: number;
  gold: boolean;
}

const STAR_LIFE = 10;
const OUT = '#3a2a35';
const STAR_ROWS = ['...o...', '..oYo..', 'ooYYYoo', 'oYYWYYo', '.oYYYo.', '.oYoYo.', 'oo...oo'];

/**
 * The ⭐ bar with the couple (domain/closeness.ts) at runtime: hands out XP, counts today's
 * quests, gives the come-back-tomorrow bonus, floats catchable stars over them, guards locked
 * features, and throws a small party when a level opens something new.
 */
export class Closeness {
  private lastAt: Partial<Record<XpSource, number>> = {};
  private presence = 0;
  private dayCheck = 0;
  /** Written but maybe not saved yet (settings writes are async). */
  private pendingXp: number | null = null;
  private pendingDaily: Daily | null = null;
  star: Star | null = null;
  private starAt = 40;

  constructor(private readonly w: World) {}

  get xp(): number {
    return this.pendingXp ?? this.w.settings?.closeness ?? 0;
  }

  get daily(): Daily {
    return this.pendingDaily ?? this.w.settings?.daily ?? EMPTY_DAILY;
  }

  allowed(id: string): boolean {
    return allowed(this.xp, id);
  }

  unlocked(f: Feature): boolean {
    return unlocked(this.xp, f);
  }

  /** Open? If not, one of them says when it opens. */
  check(id: string): boolean {
    if (this.allowed(id)) return true;
    const f = id as Feature;
    const a = this.w.actors.find((x) => x.mode === 'free') ?? this.w.actors[0];
    if (a) {
      const n = FEATURE_LABEL[f];
      this.w.say(a, L(`🔒 ${n.en} opens at Lv ${LEVEL_OF[f]} — spend more time with us! ⭐`, `🔒 ${n.eg} بيتفتح في مستوى ${LEVEL_OF[f]} — اقعد معانا أكتر! ⭐`));
      this.w.kick();
    }
    return false;
  }

  gain(src: XpSource, by?: Actor | null): void {
    const now = Date.now();
    const cd = COOLDOWN_MS[src];
    if (cd && now - (this.lastAt[src] ?? 0) < cd) return;
    this.lastAt[src] = now;
    let delta = GAIN[src];
    let daily = this.daily;
    const q = questOf(src);
    let note: string | null = null;
    if (q && daily.day) {
      const r = tickQuest(daily, q);
      daily = r.daily;
      delta += r.reward;
      if (r.finished) {
        note = r.all
          ? L(`✅ All of today's quests done! +${r.reward} ⭐`, `✅ خلّصت كل مهام النهارده! +${r.reward} ⭐`)
          : L(`✅ Quest done: ${QUEST[r.finished].en} +${r.reward} ⭐`, `✅ مهمة خلصت: ${QUEST[r.finished].eg} +${r.reward} ⭐`);
      }
    }
    this.write(addXp(this.xp, delta), daily, by ?? null, note);
  }

  private write(after: number, daily: Daily, by: Actor | null, note: string | null): void {
    const before = this.xp;
    if (after === before && daily === this.daily) return;
    this.pendingXp = after;
    this.pendingDaily = daily;
    void this.w.patchSettings({ closeness: after, daily }).then(() => {
      if (this.pendingXp === after) this.pendingXp = null;
      if (this.pendingDaily === daily) this.pendingDaily = null;
    });
    const opened = newlyUnlocked(before, after);
    if (opened.length) this.celebrate(opened, by);
    else if (note) this.announce(note, by);
  }

  /** Developer glitch: straight to the next level (or a given XP). */
  cheat(toXp?: number): void {
    const p = LEVEL_XP.find((need) => need > this.xp);
    const target = toXp ?? p ?? this.xp;
    if (target === this.xp) return;
    this.write(target, this.daily, null, L('🐞 Glitch! ⭐ Lv up', '🐞 جلتش! ⭐ طلعت مستوى'));
  }

  /** A new day: fresh quests, and the streak bonus. */
  private newDay(): void {
    if (!this.w.settings) return;
    const { daily, bonus } = rollDay(this.daily, new Date(), this.xp);
    if (!bonus) return;
    const msg = daily.streak > 1
      ? L(`🌞 Day ${daily.streak} in a row! +${bonus} ⭐ — new quests are up`, `🌞 يوم ${daily.streak} ورا بعض! +${bonus} ⭐ — فيه مهام جديدة`)
      : L(`🌞 Hi! +${bonus} ⭐ for coming by — today's quests are up`, `🌞 أهلاً! +${bonus} ⭐ عشان جيت — مهام النهارده نزلت`);
    this.write(addXp(this.xp, bonus), daily, null, msg);
  }

  /** Keeping them company counts too; stars float up now and then. */
  update(dt: number): boolean {
    this.presence += dt;
    if (this.presence >= PRESENCE_S) {
      this.presence = 0;
      this.gain('time');
    }
    this.dayCheck -= dt;
    if (this.dayCheck <= 0) {
      this.dayCheck = 60;
      this.newDay();
    }
    return this.updateStar(dt);
  }

  // ── Floating stars: catch one for XP ─────────────────────────────────────
  private updateStar(dt: number): boolean {
    const w = this.w;
    if (this.star) {
      this.star.age += dt;
      if (this.star.age >= STAR_LIFE || w.game) this.star = null;
      return true;
    }
    this.starAt -= dt;
    if (this.starAt > 0 || w.game || w.settings?.hidden) return false;
    this.starAt = 70 + w.rnd() * 80;
    const a = w.actors[Math.floor(w.rnd() * w.actors.length)];
    if (!a) return false;
    const { left, right } = w.bounds;
    const x = Math.max(left + w.px(10), Math.min(right - w.px(10), a.x + (w.rnd() - 0.5) * w.px(50)));
    this.star = { x, y: a.y - w.px(58), age: 0, gold: w.rnd() < 0.15 };
    return true;
  }

  private starBox(): Box | null {
    const st = this.star;
    if (!st) return null;
    const s = Math.max(2, Math.round(this.w.scale * (st.gold ? 1.2 : 1)));
    const bob = Math.sin(st.age * 3) * 3 * this.w.scale;
    const size = STAR_ROWS.length * s;
    return { x: Math.round(st.x - size / 2), y: Math.round(st.y - size / 2 + bob - st.age * this.w.scale), w: size, h: size };
  }

  starHit(x: number, y: number): boolean {
    const b = this.starBox();
    const m = 8;
    return !!b && x >= b.x - m && x <= b.x + b.w + m && y >= b.y - m && y <= b.y + b.h + m;
  }

  catchStar(): void {
    const st = this.star;
    if (!st) return;
    const b = this.starBox()!;
    this.star = null;
    this.w.effect('sparkle', b.x + b.w / 2, b.y + b.h, 1);
    this.gain(st.gold ? 'gold-star' : 'star');
    this.w.renderer.dirty = true;
    this.w.kick();
  }

  drawStar(ctx: CanvasRenderingContext2D): Box[] {
    const st = this.star;
    const b = this.starBox();
    if (!st || !b) return [];
    const s = b.w / STAR_ROWS.length;
    const fade = Math.min(1, (STAR_LIFE - st.age) / 1.5, st.age / 0.4);
    const blink = Math.floor(st.age * 4) % 2 === 0;
    const pal: Record<string, string> = { o: OUT, Y: st.gold ? '#ffb02e' : '#f8d86a', W: blink ? '#ffffff' : '#fff3b8' };
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    STAR_ROWS.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const col = pal[ch];
        if (!col) return;
        ctx.fillStyle = col;
        ctx.fillRect(b.x + x * s, b.y + y * s, s, s);
      }),
    );
    ctx.restore();
    return [{ x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 }];
  }

  get hitBox(): Box | null {
    const b = this.starBox();
    return b && { x: b.x - 8, y: b.y - 8, w: b.w + 16, h: b.h + 16 };
  }

  private announce(text: string, by: Actor | null): void {
    const w = this.w;
    const a = by && w.actors.includes(by) ? by : w.actors.find((x) => x.mode === 'free') ?? w.actors[0];
    if (!a) return;
    window.setTimeout(() => {
      a.animator.play('happy', { force: true, then: 'idle' });
      w.effect('sparkle', a.x, a.y - w.px(34), 1);
      w.say(a, text);
      w.kick();
    }, 700);
  }

  private celebrate(opened: Feature[], by: Actor | null): void {
    const w = this.w;
    const a = by && w.actors.includes(by) ? by : w.actors.find((x) => x.mode === 'free') ?? w.actors[0];
    if (!a) return;
    const names = opened.map((f) => FEATURE_LABEL[f]);
    window.setTimeout(() => {
      a.animator.play('cheer', { force: true, then: 'idle' });
      w.effect('sparkle', a.x, a.y - w.px(34), 1.4);
      w.effect('hearts', a.x, a.y - w.px(38), 1.6);
      w.say(a, L(`⭐ We're closer now! Unlocked: ${names.map((n) => n.en).join(', ')}`, `⭐ قربنا من بعض أكتر! اتفتح: ${names.map((n) => n.eg).join('، ')}`));
      w.kick();
    }, 900);
  }
}
