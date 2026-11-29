import { addXp, allowed, COOLDOWN_MS, type Feature, FEATURE_LABEL, GAIN, LEVEL_OF, newlyUnlocked, PRESENCE_S, unlocked, type XpSource } from '../domain/closeness';
import { L } from '../domain/speech';
import type { Actor } from '../engine/actor';
import type { World } from './runtime';

/**
 * The ⭐ bar with the couple (domain/closeness.ts) at runtime: hands out XP, guards locked
 * features, and throws a small party when a level opens something new.
 */
export class Closeness {
  private lastAt: Partial<Record<XpSource, number>> = {};
  private presence = 0;
  /** XP written but maybe not saved yet (settings writes are async). */
  private pending: number | null = null;

  constructor(private readonly w: World) {}

  get xp(): number {
    return this.pending ?? this.w.settings?.closeness ?? 0;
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

  /** "🔒 Lv 4" for a menu item. */
  lockLabel(f: Feature): string {
    return `🔒 Lv ${LEVEL_OF[f]}`;
  }

  gain(src: XpSource, by?: Actor | null): void {
    const now = Date.now();
    const cd = COOLDOWN_MS[src];
    if (cd && now - (this.lastAt[src] ?? 0) < cd) return;
    this.lastAt[src] = now;
    const before = this.xp;
    const after = addXp(before, GAIN[src]);
    if (after === before) return;
    this.pending = after;
    void this.w.patchSettings({ closeness: after }).then(() => {
      if (this.pending === after) this.pending = null;
    });
    const opened = newlyUnlocked(before, after);
    if (opened.length) this.celebrate(opened, by ?? null);
  }

  /** Keeping them company counts too. */
  update(dt: number): void {
    this.presence += dt;
    if (this.presence >= PRESENCE_S) {
      this.presence = 0;
      this.gain('time');
    }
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
