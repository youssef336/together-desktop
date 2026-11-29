import { currentSeason, type Season, type SeasonPrefs, seasonPrefsOf } from '../domain/season';
import { L, type Lines, pick } from '../domain/speech';
import type { Actor } from '../engine/actor';
import { BALLOON_FIGHT, LEAF_JUMP, SNOWBALL_FIGHT } from '../engine/seasonal';
import type { World } from './runtime';

/**
 * The season in the world: which one it is, their clothes, and what they say and do about it.
 *
 * A change of season (or of the clothes setting) plays a little costume change on each of them in
 * turn: they spin in a whirl of sparkles and come out dressed for the new season.
 */

interface Change {
  actor: Actor;
  /** Seconds since it started (negative = waiting its turn). */
  t: number;
  to: Season | null;
  swapped: boolean;
  wasFree: boolean;
}

const SPIN_S = 0.9;
const SWAP_AT = 0.45;

const ARRIVAL: Record<Season, Lines> = {
  winter: { en: ['Winter is here! ❄️', 'Brrr, it got cold 🥶', 'Snow! ☃️'], eg: ['الشتا جه! ❄️', 'بررر، الدنيا بردت 🥶', 'تلج! ☃️'] },
  spring: { en: ['Spring! 🌸', 'Flowers everywhere 🌷', 'Smells like spring 🌼'], eg: ['الربيع! 🌸', 'ورد في كل حتة 🌷', 'ريحة الربيع 🌼'] },
  summer: { en: ['Summer! ☀️', 'Beach time? 🏖️', "It's getting hot 😎"], eg: ['الصيف! ☀️', 'نروح البحر؟ 🏖️', 'الدنيا حرّت 😎'] },
  autumn: { en: ['Autumn 🍂', 'Look at the leaves 🍁', 'Cozy season 🧣'], eg: ['الخريف 🍂', 'بص على ورق الشجر 🍁', 'جو دافي كده 🧣'] },
};

const REMARK: Record<Season, Lines> = {
  winter: {
    en: ['Brrrr 🥶', 'My nose is frozen', 'Hot cocoa? ☕', 'Hold my hand, it’s warm'],
    eg: ['بررررر 🥶', 'مناخيري اتجمدت', 'كاكاو سخن؟ ☕', 'امسك إيدي، دافية'],
  },
  spring: {
    en: ['Achoo! 🤧', 'Look, a butterfly 🦋', 'Everything is blooming', 'Picnic soon? 🧺'],
    eg: ['هاتشووو! 🤧', 'بص، فراشة 🦋', 'كله بيورّد', 'نعمل بيكنيك؟ 🧺'],
  },
  summer: {
    en: ['So hot… 🥵', 'Ice cream? 🍦', 'I need the sea 🌊', 'Is the AC on?'],
    eg: ['حر موت… 🥵', 'آيس كريم؟ 🍦', 'عايز البحر 🌊', 'هو التكييف شغال؟'],
  },
  autumn: {
    en: ['Crunchy leaves 🍂', 'Pumpkin something? 🎃', 'Windy today 🍃', 'Perfect sweater weather'],
    eg: ['ورق بيطقطق 🍂', 'الجو بيقول بطانية 🛋️', 'في هوا النهارده 🍃', 'جو الكوفية والشاي'],
  },
};

export class Seasons {
  season: Season = 'winter';
  prefs: SeasonPrefs = seasonPrefsOf(undefined);
  private loaded = false;
  private changes: Change[] = [];
  private checkIn = 0;
  private remarkAt = 120;
  private momentAt = 150;

  constructor(private readonly w: World) {}

  /** What they wear right now for this setting. */
  private wardrobe(): Season | null {
    return this.prefs.outfits ? this.season : null;
  }

  get active(): boolean {
    return this.changes.length > 0;
  }

  /** New settings (load / change from the app or the menu). */
  sync(prefs: Partial<SeasonPrefs> | undefined): void {
    this.prefs = seasonPrefsOf(prefs);
    this.refresh(!this.loaded);
    this.loaded = true;
  }

  /** New actors (load): dress newcomers without a show. */
  dressNew(actors: Actor[]): void {
    for (const a of actors) if (a.wearing === undefined) a.wearing = this.wardrobe();
  }

  private refresh(quiet: boolean): void {
    const next = currentSeason(this.prefs);
    const seasonChanged = next !== this.season;
    this.season = next;
    const want = this.wardrobe();
    if (quiet) {
      for (const a of this.w.actors) a.wearing = want;
      return;
    }
    const needs = this.w.actors.filter((a) => a.wearing !== want && !this.changes.some((c) => c.actor === a));
    needs.forEach((a, i) => this.changes.push({ actor: a, t: -i * 0.7, to: want, swapped: false, wasFree: false }));
    if (seasonChanged) {
      this.remarkAt = this.w.time + 90;
      this.momentAt = this.w.time + 60;
    }
    this.w.kick();
  }

  update(dt: number): boolean {
    const w = this.w;
    let changed = false;
    this.checkIn -= dt;
    if (this.checkIn <= 0) {
      this.checkIn = 5;
      if (currentSeason(this.prefs) !== this.season) this.refresh(false);
    }
    for (const c of [...this.changes]) {
      const a = c.actor;
      c.t += dt;
      if (c.t < 0) continue;
      changed = true;
      if (!w.actors.includes(a)) {
        this.changes.splice(this.changes.indexOf(c), 1);
        continue;
      }
      if (c.t - dt < 0) {
        // Start: only a free one gets the full spin; someone busy just changes in a puff.
        c.wasFree = a.mode === 'free';
        if (c.wasFree) {
          a.mode = 'busy';
          a.target = null;
          a.animator.play('jump', { force: true, then: 'idle' });
        }
        w.effect('swirl', a.x, a.y - w.px(20), SPIN_S);
      }
      if (c.wasFree && a.mode === 'busy') {
        // Spin: flip left/right faster and faster.
        const flips = Math.floor((c.t / SPIN_S) ** 0.7 * 9);
        a.facing = flips % 2 === 0 ? 1 : -1;
      }
      if (!c.swapped && c.t >= SWAP_AT) {
        c.swapped = true;
        a.wearing = c.to;
        w.effect('sparkle', a.x, a.y - w.px(36), 0.5);
      }
      if (c.t >= SPIN_S) {
        this.changes.splice(this.changes.indexOf(c), 1);
        if (c.wasFree && a.mode === 'busy') {
          a.mode = 'free';
          a.animator.play('happy', { force: true });
          a.nextThinkAt = w.time + 3;
        }
        // The last one to change says something about the new season.
        if (this.changes.length === 0 && c.to) w.say(a, pick(ARRIVAL[c.to], w.rnd));
      }
    }
    if (!changed && !w.runner && !w.game) this.idle();
    return changed;
  }

  /** Remarks and seasonal moments while they are free. */
  private idle(): void {
    const w = this.w;
    const free = w.actors.filter((a) => a.mode === 'free' && a.arrived);
    if (w.time >= this.remarkAt) {
      this.remarkAt = w.time + 180 + w.rnd() * 240;
      const a = free[Math.floor(w.rnd() * free.length)];
      if (a) {
        w.say(a, pick(REMARK[this.season], w.rnd));
        if (this.season === 'summer') w.effect('sweat', a.x + w.px(8) * a.facing, a.y - w.px(34), 1);
        if (this.season === 'winter') a.animator.play('surprise', { force: true });
        if (this.season === 'spring' && w.rnd() < 0.5) a.animator.play('happy', { force: true });
        w.kick();
      }
    }
    if (w.time >= this.momentAt && w.actors.length === 2 && free.length === 2) {
      this.momentAt = w.time + 200 + w.rnd() * 200;
      if (this.season === 'summer' && w.rnd() < 0.6) return void w.startActivity(BALLOON_FIGHT.id, undefined, 'auto');
      if (this.season === 'autumn' && w.rnd() < 0.4 && this.gust()) return;
      if (this.season === 'winter' && w.weather.snowDepth > 1.2 && w.rnd() < 0.7) w.startActivity(SNOWBALL_FIGHT.id, undefined, 'auto');
      else if (this.season === 'autumn' && w.weather.leafDepth > 1 && w.rnd() < 0.7) w.startActivity(LEAF_JUMP.id, undefined, 'auto');
    }
  }

  /** Autumn wind: a hat flies off, its owner runs after it. Returns false when nobody has a hat on. */
  gust(): boolean {
    const w = this.w;
    const a = w.actors.find((x) => x.mode === 'free' && !!w.lookOf(x).seasonHat && w.lookOf(x).seasonHat !== 'veil');
    if (!a) return false;
    const { left, right } = w.bounds;
    const dir = a.x < (left + right) / 2 ? 1 : -1;
    w.story.hatless.add(a.id);
    w.effect('dust', a.x, a.y - w.px(36), 0.4);
    w.say(a, L('My hat! The wind! 🍃', 'البيريه! الهوا طيّرها! 🍃'));
    a.animator.play('surprise', { force: true });
    const land = Math.max(left + w.px(10), Math.min(right - w.px(10), a.x + dir * w.px(70 + w.rnd() * 50)));
    const flight = 2.2;
    w.props.add('hat', a.x, a.y - w.px(36), flight + 6, { vx: ((land - a.x) / flight) / (w.scale / 3), vy: -20, gravity: 26, floor: a.y });
    for (let i = 0; i < 6; i++) window.setTimeout(() => w.weather.burstLeaves(a.x + dir * w.px(i * 12), w.rnd), i * 120);
    a.mode = 'activity';
    window.setTimeout(() => {
      a.walkTo(land, a.y, { run: true, then: 'happy' });
      const ms = (Math.abs(land - a.x) / (a.speed * 2.2 * (w.scale / 3))) * 1000 + 200;
      window.setTimeout(() => {
        const hat = w.props.items.find((p) => p.id === 'hat');
        if (hat) w.props.remove(hat);
        w.story.hatless.delete(a.id);
        if (a.mode === 'activity') a.mode = 'free';
        w.say(a, L('Got it! 😮‍💨', 'مسكتها! 😮‍💨'));
        const other = w.actors.find((x) => x !== a);
        if (other && other.mode === 'free') window.setTimeout(() => w.say(other, L('Hahaha 😂', 'هههههه 😂')), 700);
        w.kick();
      }, ms);
      w.kick();
    }, 900);
    w.kick();
    return true;
  }

  /** A short line when they first see deep snow (snowman hint). */
  snowHint(): void {
    const w = this.w;
    const a = w.actors.find((x) => x.mode === 'free');
    if (a) w.say(a, L("So much snow! Let's build a snowman ⛄", 'التلج كتر! يلا نعمل رجل تلج ⛄'));
  }
}
