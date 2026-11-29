import { ADOPTABLE, ANIMAL_LABEL, type PetRecord } from '../domain/pets';
import { type Bond, bondOf, can, feed as feedBond, hungry, hurt as hurtBond, play as playBond, playful } from '../domain/bond';
import { L, type Lines, pick } from '../domain/speech';
import { newId } from '../domain/models';
import type { Actor } from '../engine/actor';
import { type AnimalPose, animalBitmap, artCanvas, PROPS, type PropId, type Species } from '../pixel/animals';
import type { Box } from '../pixel/draw';
import type { HitRect } from '../platform/bridge';
import { drawBubble, layoutBubble } from './bubbles';
import type { World } from './runtime';

/**
 * Animals on the desktop. Now and then a visitor wanders in — a dog, a cat, a few pigeons, a
 * penguin in winter, a squirrel in autumn — looks around, and leaves. They pet it and feed it;
 * the dog grows to trust whoever is kind to it and starts to follow them, and then they ask you
 * whether it can stay (an adopted pet stays for good, with the name you give it).
 *
 * The dog can be told to go and bite the other one (it grabs the hem; then there's a slipper).
 * Dogs chase cats. Pigeons fly off when someone comes close. Positions are CSS px.
 */

type Mode = 'enter' | 'idle' | 'walk' | 'sit' | 'sleep' | 'follow' | 'chase' | 'leave' | 'fly' | 'eat' | 'act' | 'slide' | 'fetch' | 'hop' | 'bomb';

export interface Animal {
  id: string;
  species: Species;
  x: number;
  y: number;
  facing: 1 | -1;
  mode: Mode;
  tx: number;
  /** Seconds left in this mode. */
  t: number;
  /** Seconds left on the desktop (visitors). */
  life: number;
  trust: Map<string, number>;
  pet: PetRecord | null;
  bubble: { text: string; ttl: number } | null;
  /** Chasing someone (bite) or something (a cat). */
  chase: { actor?: Actor; animal?: Animal; then: () => void } | null;
  /** Flying: height above the ground (pigeons). */
  fly: number;
  anim: number;
  askedToStay: boolean;
  /** Group id for a flock of pigeons. */
  flock?: string;
  /** Show your trust bar over it until this world time. */
  barUntil: number;
  /** Fetch: where it brings the toy back to. */
  home?: number;
  /** What to do on arriving (calls, fetch, specials). */
  arrive?: () => void;
}

interface Prop {
  id: PropId;
  x: number;
  y: number;
  ttl: number;
}

const SPEED: Record<Species, { walk: number; run: number }> = {
  dog: { walk: 26, run: 78 },
  cat: { walk: 20, run: 70 },
  pigeon: { walk: 9, run: 90 },
  penguin: { walk: 11, run: 85 },
  squirrel: { walk: 30, run: 70 },
};

const SOUND: Record<Species, Lines> = {
  dog: { en: ['Woof!', 'Woof woof! 🐶', 'Arf!'], eg: ['هو هو!', 'هوو هوو! 🐶', 'عو!'] },
  cat: { en: ['Meow', 'Mrrp?', 'Purrr 😺'], eg: ['مياو', 'مررر؟', 'خرررر 😺'] },
  pigeon: { en: ['Coo coo', 'Coo?'], eg: ['كوو كوو', 'كوو؟'] },
  penguin: { en: ['Honk!', 'Wak wak'], eg: ['واك!', 'واك واك'] },
  squirrel: { en: ['Squeak!', 'Chk chk'], eg: ['سكويك!', 'تشك تشك'] },
};

const MAX_VISITORS = 3;

export class Animals {
  readonly list: Animal[] = [];
  private props: Prop[] = [];
  private visitAt = 50;
  private nudgeAt = 30;
  /** Set by the world's wiring: ask you if a visitor may stay (yes → its name, or null). */
  askToStay: (animal: Animal, by: Actor) => Promise<string | null> = async () => null;
  private adoptBusy = false;

  constructor(private readonly w: World) {}

  private get s(): number {
    return this.w.scale;
  }

  private get ground(): number {
    return this.w.bounds.bottom;
  }

  get active(): boolean {
    return this.list.some((a) => ['enter', 'walk', 'follow', 'chase', 'leave', 'fly', 'slide', 'fetch', 'hop', 'bomb'].includes(a.mode) || a.bubble !== null || a.barUntil > this.w.time) || this.props.length > 0;
  }

  get any(): boolean {
    return this.list.length > 0;
  }

  /** Brings adopted pets in (and lets go of pets no longer in the settings). */
  sync(pets: PetRecord[]): void {
    for (const pet of pets) {
      if (this.list.some((a) => a.pet?.id === pet.id)) continue;
      const a = this.spawn(pet.species, false);
      a.pet = pet;
      a.life = Infinity;
      a.mode = 'idle';
      a.x = this.w.bounds.left + (this.w.bounds.right - this.w.bounds.left) * (0.3 + this.w.rnd() * 0.4);
      if (pet.ownerId) a.trust.set(pet.ownerId, 10);
    }
    for (const a of [...this.list]) if (a.pet && !pets.some((p) => p.id === a.pet!.id)) this.leave(a);
  }

  hitTest(x: number, y: number): Animal | null {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i]!;
      const b = this.box(a);
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return a;
    }
    return null;
  }

  label(a: Animal): string {
    if (a.pet) return a.pet.name;
    const l = ANIMAL_LABEL[a.species];
    return `${l.emoji} ${L(`The ${l.en}`, l.eg)}`;
  }

  dogFor(actor: Actor): Animal | undefined {
    return this.list.find((a) => a.species === 'dog' && a.mode !== 'leave' && (a.pet !== null || (a.trust.get(actor.id) ?? 0) >= 1));
  }

  anyDog(): Animal | undefined {
    return this.list.find((a) => a.species === 'dog' && a.mode !== 'leave');
  }

  // ── Visitors ───────────────────────────────────────────────────────────
  private spawn(species: Species, fromSide = true): Animal {
    const { left, right } = this.w.bounds;
    const side = this.w.rnd() < 0.5 ? -1 : 1;
    const x = fromSide ? (side < 0 ? left - this.s * 20 : right + this.s * 20) : (left + right) / 2;
    const a: Animal = {
      id: newId(), species, x, y: this.ground, facing: side < 0 ? 1 : -1, mode: fromSide ? 'enter' : 'idle',
      tx: left + (right - left) * (0.2 + this.w.rnd() * 0.6), t: 0, life: 90 + this.w.rnd() * 120, trust: new Map(),
      pet: null, bubble: null, chase: null, fly: 0, anim: this.w.rnd() * 10, askedToStay: false, barUntil: 0,
    };
    this.list.push(a);
    return a;
  }

  private visit(): void {
    const w = this.w;
    this.visitAt = w.time + 150 + w.rnd() * 210;
    if (!w.settings.animalsOn) return;
    if (this.list.filter((a) => !a.pet).length >= MAX_VISITORS) return;
    const season = w.season;
    const pool: Species[] = ['dog', 'dog', 'cat', 'cat', 'pigeon'];
    if (season === 'winter') pool.push('penguin', 'penguin');
    if (season === 'autumn') pool.push('squirrel', 'squirrel');
    if (season === 'spring' || season === 'summer') pool.push('pigeon');
    const species = pool[Math.floor(w.rnd() * pool.length)]!;
    if (species !== 'pigeon' && this.list.some((a) => a.species === species && !a.pet)) return;
    if (species === 'pigeon') {
      const flock = newId();
      const n = 2 + Math.floor(w.rnd() * 3);
      for (let i = 0; i < n; i++) {
        const p = this.spawn('pigeon');
        p.flock = flock;
        p.mode = 'fly';
        p.fly = (40 + w.rnd() * 30) * this.s;
        p.tx = this.w.bounds.left + (this.w.bounds.right - this.w.bounds.left) * (0.15 + w.rnd() * 0.7);
      }
    } else this.spawn(species);
    // Someone notices.
    const free = w.actors.filter((x) => x.mode === 'free');
    const who = free[Math.floor(w.rnd() * free.length)];
    const l = ANIMAL_LABEL[species];
    if (who) window.setTimeout(() => w.say(who, L(`Look, a ${l.en}! ${l.emoji}`, `بص، ${l.eg}! ${l.emoji}`)), 2500);
  }

  /** Starts a visit now (menu / settings). */
  callOne(species: Species): void {
    if (species === 'pigeon') {
      const flock = newId();
      for (let i = 0; i < 3; i++) {
        const p = this.spawn('pigeon');
        p.flock = flock;
        p.mode = 'fly';
        p.fly = (40 + this.w.rnd() * 30) * this.s;
      }
    } else this.spawn(species);
    this.w.kick();
  }

  // ── The world tick ─────────────────────────────────────────────────────
  update(dt: number): boolean {
    const w = this.w;
    if (w.time >= this.visitAt && !w.game) this.visit();
    let changed = false;
    for (const p of this.props) p.ttl -= dt;
    this.props = this.props.filter((p) => p.ttl > 0);
    for (const a of [...this.list]) {
      a.anim += dt;
      if (a.bubble) {
        a.bubble.ttl -= dt;
        if (a.bubble.ttl <= 0) a.bubble = null;
        changed = true;
      }
      if (!a.pet && a.mode !== 'leave' && a.mode !== 'chase') {
        a.life -= dt;
        if (a.life <= 0 && !this.following(a)) this.leave(a);
      }
      if (this.step(a, dt)) changed = true;
    }
    if (w.time >= this.nudgeAt && !w.game) this.nudge();
    return changed || this.props.length > 0;
  }

  private following(a: Animal): Actor | null {
    let best: Actor | null = null;
    let top = 2.5;
    for (const x of this.w.actors) {
      const t = a.trust.get(x.id) ?? 0;
      if (t >= top) {
        top = t;
        best = x;
      }
    }
    if (a.pet?.ownerId) best = this.w.actors.find((x) => x.id === a.pet!.ownerId) ?? best;
    return a.species === 'dog' || a.species === 'cat' ? best : null;
  }

  /** Moves toward tx at a speed; returns true when it got there. */
  private moveTo(a: Animal, dt: number, speed: number): boolean {
    const dx = a.tx - a.x;
    const stepPx = speed * (this.s / 3) * dt;
    if (Math.abs(dx) <= stepPx) {
      a.x = a.tx;
      return true;
    }
    a.facing = dx > 0 ? 1 : -1;
    a.x += Math.sign(dx) * stepPx;
    return false;
  }

  private step(a: Animal, dt: number): boolean {
    const w = this.w;
    const sp = SPEED[a.species];
    const { left, right } = w.bounds;
    a.y = this.ground;
    a.t -= dt;
    switch (a.mode) {
      case 'enter':
      case 'walk':
        if (this.moveTo(a, dt, a.arrive ? sp.run : sp.walk)) {
          const fn = a.arrive;
          a.arrive = undefined;
          this.rest(a, fn ? 'sit' : 'idle');
          fn?.();
        }
        return true;
      case 'fetch':
        if (this.moveTo(a, dt, sp.run)) {
          const fn = a.arrive;
          a.arrive = undefined;
          fn?.();
        }
        return true;
      case 'hop': {
        const k = Math.max(0, a.t);
        a.fly = Math.abs(Math.sin(k * Math.PI * 2.5)) * this.s * 6;
        if (a.t <= 0) {
          a.fly = 0;
          this.rest(a, 'sit');
        }
        return true;
      }
      case 'bomb': {
        // A pigeon flying over someone's head.
        a.fly = Math.max(a.fly, this.s * 50);
        if (this.moveTo(a, dt, sp.run * 0.7)) {
          const fn = a.arrive;
          a.arrive = undefined;
          fn?.();
        }
        return true;
      }
      case 'idle':
      case 'sit':
      case 'sleep':
      case 'eat':
      case 'act': {
        if (a.t > 0) return a.mode === 'act' || a.mode === 'eat';
        // What next.
        const owner = this.following(a);
        if (owner && Math.abs(owner.x - a.x) > this.s * 34) {
          a.mode = 'follow';
          return true;
        }
        if (a.species === 'pigeon') {
          a.mode = w.rnd() < 0.6 ? 'act' : 'walk';
          a.t = 1 + w.rnd() * 2;
          a.tx = Math.max(left, Math.min(right, a.x + (w.rnd() - 0.5) * this.s * 30));
          return true;
        }
        if (a.species === 'penguin' && w.season === 'winter' && w.weather.snowDepth > 1 && w.rnd() < 0.3) {
          a.mode = 'slide';
          a.tx = Math.max(left, Math.min(right, a.x + (w.rnd() < 0.5 ? -1 : 1) * this.s * (60 + w.rnd() * 60)));
          if (w.rnd() < 0.5) this.say(a);
          return true;
        }
        const r = w.rnd();
        if (r < 0.45) {
          a.mode = 'walk';
          a.tx = Math.max(left, Math.min(right, (owner?.x ?? a.x) + (w.rnd() - 0.5) * this.s * 120));
        } else if (r < 0.75) {
          a.mode = 'sit';
          a.t = 3 + w.rnd() * 5;
        } else if (r < 0.88 && a.species !== 'squirrel') {
          a.mode = 'sleep';
          a.t = 8 + w.rnd() * 10;
        } else {
          a.mode = 'act';
          a.t = 1.2;
          this.say(a);
        }
        return true;
      }
      case 'follow': {
        const owner = this.following(a);
        if (!owner) {
          this.rest(a);
          return true;
        }
        a.tx = owner.x - owner.facing * this.s * 16;
        if (this.moveTo(a, dt, Math.abs(owner.x - a.x) > this.s * 60 ? sp.run : sp.walk)) {
          a.facing = owner.x > a.x ? 1 : -1;
          this.rest(a, 'sit');
        }
        return true;
      }
      case 'slide':
        if (this.moveTo(a, dt, sp.run)) {
          const fn = a.arrive;
          a.arrive = undefined;
          this.rest(a);
          fn?.();
        }
        return true;
      case 'chase': {
        const c = a.chase;
        const target = c?.actor ? c.actor.x : c?.animal?.x;
        if (!c || target === undefined || (c.animal && !this.list.includes(c.animal))) {
          a.chase = null;
          this.rest(a);
          return true;
        }
        a.tx = target;
        if (this.moveTo(a, dt, sp.run) || Math.abs(target - a.x) < this.s * 8) {
          a.chase = null;
          c.then();
        }
        return true;
      }
      case 'leave': {
        if (this.moveTo(a, dt, a.species === 'pigeon' ? sp.run : sp.walk * 1.4)) this.remove(a);
        if (a.species === 'pigeon') a.fly += 40 * (this.s / 3) * dt;
        return true;
      }
      case 'fly': {
        // Pigeons fly in and land.
        a.fly = Math.max(0, a.fly - 30 * (this.s / 3) * dt);
        this.moveTo(a, dt, sp.run * 0.6);
        if (a.fly <= 0) this.rest(a);
        return true;
      }
    }
  }

  private rest(a: Animal, mode: Mode = 'idle'): void {
    a.mode = mode;
    a.t = mode === 'idle' ? 1 + this.w.rnd() * 3 : 3 + this.w.rnd() * 4;
  }

  private leave(a: Animal): void {
    const { left, right } = this.w.bounds;
    a.mode = 'leave';
    a.tx = a.x < (left + right) / 2 ? left - this.s * 40 : right + this.s * 40;
    a.chase = null;
  }

  private remove(a: Animal): void {
    const i = this.list.indexOf(a);
    if (i >= 0) this.list.splice(i, 1);
  }

  say(a: Animal, text?: string): void {
    a.bubble = { text: text ?? pick(SOUND[a.species], this.w.rnd), ttl: 1.8 };
    this.w.kick();
  }

  // ── Things that happen between them ────────────────────────────────────
  /** Every half-minute or so: pigeons scatter, dogs chase cats, someone pets or feeds a visitor. */
  private nudge(): void {
    const w = this.w;
    this.nudgeAt = w.time + 20 + w.rnd() * 25;
    // Pigeons don't like company.
    for (const p of this.list.filter((x) => x.species === 'pigeon' && x.mode !== 'leave' && x.mode !== 'fly')) {
      const near = w.actors.some((x) => Math.abs(x.x - p.x) < this.s * 22 && !x.arrived) || this.list.some((o) => o.species !== 'pigeon' && o.mode !== 'sleep' && Math.abs(o.x - p.x) < this.s * 22);
      if (near) this.scatter(p);
    }
    // Dog sees cat.
    const dog = this.list.find((x) => x.species === 'dog' && x.mode !== 'leave' && x.mode !== 'chase');
    const cat = this.list.find((x) => x.species === 'cat' && x.mode !== 'leave');
    if (dog && cat && w.rnd() < 0.5) {
      this.say(dog, L('WOOF WOOF!', 'هو هو هو!'));
      dog.mode = 'chase';
      dog.chase = {
        animal: cat,
        then: () => {
          this.say(cat, L('HSSS! 🙀', 'ففففف! 🙀'));
          if (cat.pet) {
            cat.mode = 'act';
            cat.t = 1.5;
          } else this.leave(cat);
          this.rest(dog, 'sit');
          w.kick();
        },
      };
      cat.mode = 'act';
      cat.t = 0.8;
      this.say(cat, L('Mrrrow?!', 'مياو؟!'));
      return;
    }
    // Someone free, near a visitor, makes friends with it.
    const free = w.actors.filter((x) => x.mode === 'free' && x.arrived);
    const candidates = this.list.filter((x) => (x.species === 'dog' || x.species === 'cat') && x.mode !== 'leave' && x.mode !== 'chase');
    const a = candidates[Math.floor(w.rnd() * candidates.length)];
    const who = free.sort((p, q) => Math.abs(p.x - (a?.x ?? 0)) - Math.abs(q.x - (a?.x ?? 0)))[0];
    if (a && who && w.rnd() < 0.75) {
      if (w.rnd() < 0.5) this.pet(a, who);
      else this.feed(a, who);
    }
  }

  private scatter(p: Animal): void {
    const flock = p.flock ? this.list.filter((x) => x.flock === p.flock) : [p];
    for (const f of flock) {
      f.mode = 'leave';
      f.fly = Math.max(f.fly, this.s * 2);
      const { left, right } = this.w.bounds;
      f.tx = this.w.rnd() < 0.5 ? left - this.s * 60 : right + this.s * 60;
    }
    this.say(p, L('Coo!! 🕊️', 'كوو!! 🕊️'));
  }

  /** Walks over to the animal, then `fn`. */
  private goTo(who: Actor, a: Animal, fn: () => void): void {
    const w = this.w;
    const side = who.x < a.x ? -1 : 1;
    const tx = a.x + side * this.s * 14;
    who.walkTo(tx, who.y);
    who.nextThinkAt = w.time + 20;
    if (a.mode !== 'follow') this.rest(a, 'sit');
    a.t = 12;
    const ms = (Math.abs(tx - who.x) / (who.speed * (this.s / 3))) * 1000 + 300;
    window.setTimeout(() => {
      if (!this.list.includes(a) || who.mode !== 'free') return;
      who.faceTowards({ x: a.x } as Actor);
      a.facing = who.x > a.x ? 1 : -1;
      fn();
      w.kick();
    }, ms);
  }

  pet(a: Animal, who: Actor): void {
    const w = this.w;
    this.goTo(who, a, () => {
      who.animator.play('happy', { force: true });
      w.effect('heart', a.x, a.y - this.s * 14, 1.2);
      this.say(a, a.species === 'cat' ? L('Purrrr 😽', 'خرررر 😽') : L('*wags tail* 🐶', '*بيهز ديله* 🐶'));
      w.say(who, pick({ en: ['Good boy! 🐾', 'Who’s a good one?', 'So soft!'], eg: ['شاطر! 🐾', 'مين الحلو ده؟', 'ناعم أوي!'] }, w.rnd));
      this.befriend(a, who, 1);
    });
  }

  feed(a: Animal, who: Actor): void {
    const w = this.w;
    this.goTo(who, a, () => {
      who.animator.play('cheer', { force: true });
      this.props.push({ id: a.species === 'cat' ? 'fish' : 'bone', x: a.x + a.facing * this.s * 8, y: a.y, ttl: 3 });
      a.mode = 'eat';
      a.t = 3;
      w.say(who, a.species === 'cat' ? L('Fish for you 🐟', 'سمكة ليكي 🐟') : L('Here, a bone! 🦴', 'خد عضمة! 🦴'));
      window.setTimeout(() => this.list.includes(a) && this.say(a), 1500);
      this.befriend(a, who, 1.5);
    });
  }

  private befriend(a: Animal, who: Actor, amount: number): void {
    const t = (a.trust.get(who.id) ?? 0) + amount;
    a.trust.set(who.id, t);
    a.life += 40;
    if (t >= 3 && !a.pet) a.mode = 'follow';
    void ADOPTABLE;
  }

  /** Asks you; yes → named and kept. */
  async adopt(a: Animal, by: Actor): Promise<void> {
    if (this.adoptBusy || a.pet || !this.list.includes(a)) return;
    this.adoptBusy = true;
    try {
      const name = await this.askToStay(a, by);
      if (!name || !this.list.includes(a)) {
        if (this.list.includes(a)) this.w.say(by, L('Okay… bye bye little one 👋', 'ماشي… باي باي يا صغنن 👋'));
        return;
      }
      const pet: PetRecord = { id: newId(), species: a.species, name, ownerId: by.id, adoptedAt: Date.now() };
      a.pet = pet;
      a.life = Infinity;
      a.trust.set(by.id, 10);
      await this.w.patchSettings({ pets: [...(this.w.settings.pets ?? []), pet] });
      this.w.effect('hearts', a.x, a.y - this.s * 16, 2);
      by.animator.play('cheer', { force: true });
      this.w.say(by, L(`${name} is ours now! ❤️`, `${name} بقى بتاعنا! ❤️`));
      this.say(a);
    } finally {
      this.adoptBusy = false;
      this.w.kick();
    }
  }

  async release(a: Animal): Promise<void> {
    if (!a.pet) return;
    const id = a.pet.id;
    a.pet = null;
    a.life = 10;
    await this.w.patchSettings({ pets: (this.w.settings.pets ?? []).filter((p) => p.id !== id) });
    this.leave(a);
  }

  async rename(a: Animal, name: string): Promise<void> {
    if (!a.pet) return;
    a.pet = { ...a.pet, name };
    await this.w.patchSettings({ pets: (this.w.settings.pets ?? []).map((p) => (p.id === a.pet!.id ? a.pet! : p)) });
    this.say(a);
  }

  /** The dog goes after the partner and grabs the hem. Then the partner gets their own back. */
  sicDog(owner: Actor | null, victim: Actor, which?: Animal): void {
    const w = this.w;
    const dog = which ?? (owner ? this.dogFor(owner) : undefined) ?? this.anyDog();
    if (!dog || victim.mode === 'dragged') return;
    w.runner?.finish();
    w.runner = null;
    const vName = victim.character.nickname || victim.character.name;
    const oName = owner ? owner.character.nickname || owner.character.name : '';
    victim.mode = 'activity';
    if (owner) {
      owner.mode = 'activity';
      owner.target = null;
      owner.faceTowards(victim);
      owner.animator.play('wave', { force: true });
      w.say(owner, L(`Get ${vName}! 😈🐶`, `هاته يا ${dog.pet?.name ?? 'كلب'}! 😈🐶`));
    }
    this.say(dog, L('WOOF!', 'هو هو!'));
    const { left, right } = w.bounds;
    window.setTimeout(() => {
      // Run for it.
      const away = victim.x < (left + right) / 2 ? right - this.s * 20 : left + this.s * 20;
      victim.walkTo(away, victim.y, { run: true, then: 'surprise' });
      victim.animator.play('flee', { force: true, then: 'flee' });
      w.say(victim, L('Noooo! Call it off! 😱', 'لااا! امسك كلبك! 😱'));
      dog.mode = 'chase';
      dog.chase = {
        actor: victim,
        then: () => {
          // Got the hem.
          dog.mode = 'act';
          dog.t = 1.6;
          dog.facing = victim.x > dog.x ? 1 : -1;
          victim.target = null;
          victim.animator.play('hurt', { force: true, then: 'hurt' });
          w.effect('dust', victim.x, victim.y - this.s * 6, 0.6);
          this.say(dog, L('Grrrr 🐶', 'غرررر 🐶'));
          w.say(victim, L('Ow! Let go of my clothes! 😭', 'آآآه! سيب هدومي! 😭'));
          w.shake(1.5, 0.3);
          w.kick();
          if (!owner) {
            // You sent it: the slipper goes at the dog, which runs off yelping.
            window.setTimeout(() => {
              victim.faceTowards({ x: dog.x } as Actor);
              victim.animator.play('throw', { force: true, then: 'idle' });
              w.toss({ item: 'slipper', from: { x: victim.x, y: victim.y - this.s * 30 }, to: { x: dog.x, y: dog.y - this.s * 8 }, seconds: 0.5, arc: 12, land: 'drop', floor: dog.y });
              w.say(victim, L('Shoo! Go away! 😤', 'امشي يلا! 😤'));
              window.setTimeout(() => {
                this.say(dog, L('Yelp! 🐶', 'عاااو! 🐶'));
                dog.mode = 'walk';
                dog.tx = Math.max(left, Math.min(right, dog.x + (dog.x < victim.x ? -1 : 1) * this.s * 60));
                if (victim.mode === 'activity') victim.mode = 'free';
                victim.nextThinkAt = w.time + 4;
                w.mood(victim, 'fought');
                w.kick();
              }, 520);
              w.kick();
            }, 1500);
            return;
          }
          window.setTimeout(() => {
            // Revenge: a slipper at the one who did it.
            this.rest(dog, 'sit');
            dog.tx = owner.x;
            victim.faceTowards(owner);
            victim.animator.play('stomp', { force: true });
            w.say(victim, L(`Oh, ${oName}, you'll see! 😤`, `ماشي يا ${oName}! 😤`));
            window.setTimeout(() => {
              victim.animator.play('throw', { force: true, then: 'idle' });
              w.toss({
                item: 'slipper', from: { x: victim.x, y: victim.y - this.s * 30 }, to: { x: owner.x, y: owner.y - this.s * 26 },
                seconds: 0.6, arc: 14, land: 'drop', floor: owner.y,
              });
              window.setTimeout(() => {
                owner.animator.play('hurt', { force: true, then: 'idle' });
                w.effect('pow', owner.x, owner.y - this.s * 26, 0.1);
                w.say(owner, L('Ow! Worth it 😂', 'آي! بس تستاهل 😂'));
                w.mood(victim, 'fought');
                window.setTimeout(() => {
                  for (const x of [owner, victim]) if (x.mode === 'activity') x.mode = 'free';
                  owner.nextThinkAt = w.time + 4;
                  victim.nextThinkAt = w.time + 4;
                  if (dog.pet || (dog.trust.get(owner.id) ?? 0) >= 3) dog.mode = 'follow';
                  w.kick();
                }, 1400);
                w.kick();
              }, 620);
              w.kick();
            }, 1100);
            w.kick();
          }, 1700);
        },
      };
      w.kick();
    }, 900);
    w.kick();
  }

  // ── You and the animal: the trust bar ──────────────────────────────────
  bond(s: Species): Bond {
    return bondOf(this.w.settings.bonds, s);
  }

  private setBond(s: Species, b: Bond): void {
    void this.w.patchSettings({ bonds: { ...(this.w.settings.bonds ?? {}), [s]: b } });
  }

  /** A new level reached: a little celebration. */
  private levelUp(a: Animal, before: Bond, after: Bond): void {
    const w = this.w;
    a.barUntil = w.time + 5;
    if (after.trust > before.trust) w.closeness.gain('animal');
    const unlocked = (['play', 'call', 'trick', 'special'] as const).find((k) => !can(before, k) && can(after, k));
    if (!unlocked) return;
    w.effect('sparkle', a.x, a.y - this.s * 16, 1.2);
    const label = {
      play: L('It wants to play now! 🎾', 'بقى عايز يلعب! 🎾'),
      call: L('It comes when you call it now! 📣', 'بقى ييجي لما تناديه! 📣'),
      trick: L('It learned a trick! ✨', 'اتعلم حركة! ✨'),
      special: L('It trusts you completely ❤️ — it listens to you now', 'بقى بيثق فيك خالص ❤️ — بيسمع كلامك'),
    }[unlocked];
    const near = w.actors.filter((x) => x.mode === 'free').sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x))[0];
    if (near) w.say(near, label);
    else this.say(a, label);
  }

  /** You feed it (a bone, a fish, seeds…). */
  youFeed(a: Animal): void {
    const w = this.w;
    const before = this.bond(a.species);
    if (!hungry(before)) {
      this.say(a, L('*not hungry* 😌', '*شبعان* 😌'));
      a.barUntil = w.time + 3;
      return;
    }
    const food: PropId = a.species === 'dog' ? 'bone' : a.species === 'pigeon' ? 'seeds' : a.species === 'squirrel' ? 'nut' : 'fish';
    this.props.push({ id: food, x: a.x + a.facing * this.s * 8, y: a.y, ttl: 2.5 });
    a.mode = 'eat';
    a.t = 2.5;
    a.life += 60;
    const after = feedBond(before);
    this.setBond(a.species, after);
    window.setTimeout(() => this.list.includes(a) && this.say(a, L('*yum* 😋', '*ممم* 😋')), 1200);
    this.levelUp(a, before, after);
    w.kick();
  }

  /** You play with it: fetch for dogs, yarn for cats, seeds for pigeons… */
  youPlay(a: Animal): void {
    const w = this.w;
    const before = this.bond(a.species);
    if (!can(before, 'play')) return;
    if (!playful(before)) {
      this.say(a, L('*tired* 😮‍💨', '*تعبان* 😮‍💨'));
      a.barUntil = w.time + 3;
      return;
    }
    const after = playBond(before);
    this.setBond(a.species, after);
    a.life += 60;
    if (a.species === 'dog' || a.species === 'cat') {
      const { left, right } = w.bounds;
      const dir = a.x < (left + right) / 2 ? 1 : -1;
      const land = Math.max(left, Math.min(right, a.x + dir * this.s * (60 + w.rnd() * 40)));
      const toy = w.props.add(a.species === 'dog' ? 'ball' : 'yarn', a.x, a.y - this.s * 30, 8, {
        vx: (land - a.x) / 0.9 / (this.s / 3), vy: -60, gravity: 140, floor: a.y,
      });
      a.home = a.x;
      this.say(a, a.species === 'dog' ? L('WOOF! 🎾', 'هو! 🎾') : L('Mrrp! 🧶', 'مررر! 🧶'));
      window.setTimeout(() => {
        if (!this.list.includes(a)) return;
        a.mode = 'fetch';
        a.tx = land;
        a.arrive = () => {
          // Got it: back with the toy.
          toy.hold = undefined;
          toy.ttl = 30;
          a.mode = 'fetch';
          a.tx = a.home ?? a.x;
          const carry = toy;
          const follow = window.setInterval(() => {
            carry.x = a.x + a.facing * this.s * 7;
            carry.y = a.y - this.s * 3;
            carry.vx = 0;
            carry.vy = 0;
            carry.gravity = 0;
          }, 30);
          a.arrive = () => {
            window.clearInterval(follow);
            w.props.remove(carry);
            this.rest(a, 'sit');
            this.say(a);
            w.effect('heart', a.x, a.y - this.s * 14, 1);
            this.levelUp(a, before, after);
          };
        };
        w.kick();
      }, 700);
    } else {
      a.mode = a.species === 'penguin' ? 'slide' : 'act';
      a.t = 3;
      if (a.species === 'penguin') {
        const { left, right } = w.bounds;
        a.tx = Math.max(left, Math.min(right, a.x + (w.rnd() < 0.5 ? -1 : 1) * this.s * 70));
      }
      this.say(a);
      window.setTimeout(() => this.levelUp(a, before, after), 1500);
    }
    w.kick();
  }

  /** Come here (to where you right-clicked). */
  call(a: Animal, x: number): void {
    if (!can(this.bond(a.species), 'call')) return;
    const { left, right } = this.w.bounds;
    if (a.species === 'pigeon' && a.fly > 0) a.fly = 0;
    a.mode = 'walk';
    a.tx = Math.max(left, Math.min(right, x));
    a.arrive = () => {
      this.say(a);
      this.w.effect('heart', a.x, a.y - this.s * 14, 0.8);
    };
    a.life += 60;
    a.barUntil = this.w.time + 3;
    this.w.kick();
  }

  /** A trick: a little hop dance. */
  trick(a: Animal): void {
    if (!can(this.bond(a.species), 'trick')) return;
    a.mode = 'hop';
    a.t = 1.6;
    this.w.effect('sparkle', a.x, a.y - this.s * 14, 1.2);
    this.say(a);
    this.w.kick();
  }

  /** Its special move on one of the couple. */
  special(a: Animal, victim: Actor): void {
    const w = this.w;
    if (!can(this.bond(a.species), 'special') || victim.mode === 'dragged') return;
    if (a.species === 'dog') return this.sicDog(null, victim, a);
    const other = w.actors.find((x) => x !== victim && x.mode === 'free');
    const laugh = () => other && window.setTimeout(() => w.say(other, L('Hahahaha 😂', 'هههههههه 😂')), 800);
    const ouch = (line: string, clip: 'hurt' | 'surprise' | 'dizzy' = 'hurt') => {
      victim.target = null;
      victim.animator.play(clip, { force: true, then: 'idle' });
      w.say(victim, line);
      victim.nextThinkAt = w.time + 4;
      laugh();
      w.kick();
    };
    switch (a.species) {
      case 'cat':
        a.mode = 'chase';
        a.chase = {
          actor: victim,
          then: () => {
            a.mode = 'act';
            a.t = 1.2;
            this.say(a, L('HSSS! 😾', 'فففف! 😾'));
            w.effect('anger', victim.x, victim.y - this.s * 20, 0.6);
            ouch(L('Ow! It scratched me! 😾', 'آي! خربشتني! 😾'));
          },
        };
        break;
      case 'pigeon':
        a.mode = 'bomb';
        a.tx = victim.x;
        a.arrive = () => {
          w.effect('cream', victim.x, victim.y - this.s * 36, 0.1);
          ouch(L('What is… EW! 🤢', 'إيه ده؟!… يععع! 🤢'), 'surprise');
          this.say(a, L('Coo 😇', 'كوو 😇'));
          this.scatter(a);
        };
        break;
      case 'penguin': {
        // Belly-slides straight through them: they go flat, see stars, and get up cross.
        const dir = victim.x > a.x ? 1 : -1;
        const { left, right } = w.bounds;
        a.mode = 'slide';
        a.tx = victim.x;
        this.say(a, L('Wheeee! 🐧', 'وييييي! 🐧'));
        a.arrive = () => {
          victim.mode = 'activity';
          victim.target = null;
          victim.animator.play('knocked', { force: true, then: 'knocked' });
          w.effect('dizzy', victim.x, victim.y - this.s * 10, 2.6);
          w.effect('dust', victim.x, victim.y - this.s * 4, 0.4);
          w.shake(1.5, 0.25);
          w.say(victim, L('Whoa— 😵', 'واااه— 😵'));
          laugh();
          // Keeps sliding a bit further.
          a.mode = 'slide';
          a.tx = Math.max(left, Math.min(right, victim.x + dir * this.s * 50));
          window.setTimeout(() => {
            if (victim.mode !== 'activity') return;
            victim.animator.play('stomp', { force: true, then: 'idle' });
            w.say(victim, L('That penguin! 😤🐧', 'البطريق ده! 😤🐧'));
            victim.mode = 'free';
            victim.nextThinkAt = w.time + 4;
            w.kick();
          }, 2600);
          w.kick();
        };
        break;
      }
      case 'squirrel':
        a.facing = victim.x > a.x ? 1 : -1;
        a.mode = 'act';
        a.t = 1;
        w.toss({ item: 'acorn', from: { x: a.x, y: a.y - this.s * 8 }, to: { x: victim.x, y: victim.y - this.s * 30 }, seconds: 0.6, arc: 14, land: 'drop', floor: victim.y });
        window.setTimeout(() => {
          w.effect('pow', victim.x, victim.y - this.s * 30, 0.1);
          ouch(L('Ow! An acorn?! 🌰', 'آي! بندقة؟! 🌰'), 'dizzy');
          w.effect('dizzy', victim.x, victim.y - this.s * 30, 2);
        }, 620);
        break;
    }
    w.kick();
  }

  /** You keep it: a name, and it stays for good. */
  keep(a: Animal, by: Actor): void {
    if (!can(this.bond(a.species), 'keep')) return;
    void this.adopt(a, by);
  }

  /** A click on an animal. */
  click(a: Animal): void {
    if (a.species === 'pigeon') return this.scatter(a);
    if (a.mode === 'sleep') {
      this.rest(a, 'sit');
      this.say(a, a.species === 'cat' ? L('Mrrp… 😾', 'مررر… 😾') : undefined);
      return;
    }
    a.mode = 'act';
    a.t = 1;
    this.say(a);
  }

  /** Hit by the whip (world/whip.ts). */
  whipped(a: Animal): void {
    const w = this.w;
    this.setBond(a.species, hurtBond(this.bond(a.species)));
    a.barUntil = w.time + 4;
    w.effect('star', a.x, a.y - this.s * 10, 0.4);
    if (a.species === 'pigeon') return this.scatter(a);
    if (a.species === 'dog') {
      a.mode = 'act';
      a.t = 2.5;
      this.say(a, L('Yelp! WOOF WOOF! 😠', 'عاااو! هو هو هو! 😠'));
      for (const k of a.trust.keys()) a.trust.set(k, Math.max(0, (a.trust.get(k) ?? 0) - 0.5));
      return;
    }
    if (a.species === 'cat') {
      this.say(a, L('HSSSS! 🙀', 'فففففف! 🙀'));
      if (!a.pet) this.leave(a);
      else {
        a.mode = 'act';
        a.t = 1.5;
      }
      return;
    }
    this.say(a);
    if (!a.pet) this.leave(a);
  }

  clear(): void {
    for (const a of [...this.list]) if (!a.pet) this.remove(a);
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  private pose(a: Animal): AnimalPose {
    switch (a.mode) {
      case 'enter':
      case 'walk':
      case 'follow':
      case 'chase':
      case 'leave':
      case 'fetch':
      case 'bomb':
        return Math.floor(a.anim * (a.mode === 'chase' ? 12 : 7)) % 2 === 0 ? 'walk1' : 'walk2';
      case 'slide':
        return 'act';
      case 'sleep':
        return 'sleep';
      case 'eat':
      case 'act':
        return a.species === 'pigeon' ? (Math.floor(a.anim * 4) % 2 === 0 ? 'act' : 'sit') : Math.floor(a.anim * 5) % 2 === 0 ? 'act' : 'sit';
      default:
        return 'sit';
    }
  }

  private flying(a: Animal): boolean {
    return a.species === 'pigeon' && a.fly > 0 && a.mode !== 'hop';
  }

  private size(a: Animal): number {
    // Pigeons and squirrels are small; the rest draw at the characters' pixel size.
    return a.species === 'pigeon' ? Math.max(2, this.s - 1) : this.s;
  }

  private box(a: Animal): Box {
    const flying = this.flying(a);
    const bmp = animalBitmap(a.species, this.pose(a), flying);
    const ps = this.size(a);
    const w = Math.max(...bmp.rows.map((r) => r.length)) * ps;
    const h = bmp.rows.length * ps;
    return { x: a.x - w / 2, y: a.y - h - a.fly, w, h };
  }

  /** Your trust bar over its head: a heart and a pink bar (gold when full). */
  private drawBar(ctx: CanvasRenderingContext2D, a: Animal, cx: number, bottom: number): Box {
    const s = Math.max(2, this.s - 1);
    const trust = this.bond(a.species).trust;
    const w = 18 * s;
    const h = 3 * s;
    const x = Math.round(cx - w / 2 + 2 * s);
    const y = Math.round(bottom - h);
    ctx.fillStyle = '#3a2a35';
    ctx.fillRect(x - s, y - s, w + 2 * s, h + 2 * s);
    ctx.fillStyle = '#fbe1e3';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = trust >= 100 ? '#f2c94c' : '#e8707f';
    ctx.fillRect(x, y, Math.round((w * trust) / 100), h);
    // Level marks.
    ctx.fillStyle = '#3a2a35';
    for (const at of [20, 40, 65]) ctx.fillRect(x + Math.round((w * at) / 100), y, Math.max(1, s / 2), h);
    const heart = artCanvas('heart-mini', { rows: ['.oo.oo.', 'oRRoRRo', 'oRRRRRo', '.oRRRo.', '..oRo..', '...o...'], palette: { o: '#3a2a35', R: '#e8707f' } });
    ctx.drawImage(heart, x - 6 * s, y - s, heart.width * s, heart.height * s);
    return { x: x - 7 * s, y: y - 2 * s, w: w + 9 * s, h: h + 8 * s };
  }

  /** Shows the bar (while its menu is open, and for a moment after). */
  showBar(a: Animal, seconds = 6): void {
    a.barUntil = this.w.time + seconds;
    this.w.kick();
  }

  draw(ctx: CanvasRenderingContext2D, view: { w: number; h: number }): { boxes: Box[]; hits: HitRect[] } {
    const boxes: Box[] = [];
    const hits: HitRect[] = [];
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const p of this.props) {
      const img = artCanvas(p.id, PROPS[p.id]);
      const w = img.width * this.s;
      const h = img.height * this.s;
      ctx.globalAlpha = Math.min(1, p.ttl / 0.5);
      ctx.drawImage(img, Math.round(p.x - w / 2), Math.round(p.y - h), w, h);
      boxes.push({ x: p.x - w / 2 - 2, y: p.y - h - 2, w: w + 4, h: h + 4 });
    }
    ctx.globalAlpha = 1;
    for (const a of [...this.list].sort((p, q) => p.y - q.y)) {
      const flying = this.flying(a);
      const pose = this.pose(a);
      const img = artCanvas(`${a.species}:${pose}:${flying ? 1 : 0}`, animalBitmap(a.species, pose, flying));
      const ps = this.size(a);
      const w = img.width * ps;
      const h = img.height * ps;
      const x = Math.round(a.x - w / 2);
      const y = Math.round(a.y - h - a.fly);
      if (a.facing === -1) {
        ctx.save();
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, w, h);
        ctx.restore();
      } else ctx.drawImage(img, x, y, w, h);
      const b = { x, y, w, h };
      boxes.push({ x: x - 2, y: y - 2, w: w + 4, h: h + 4 });
      if (a.mode !== 'leave') hits.push(b);
      if (a.barUntil > this.w.time) boxes.push(this.drawBar(ctx, a, x + w / 2, y - this.s * 4));
    }
    ctx.restore();
    for (const a of this.list) {
      if (!a.bubble) continue;
      const b = this.box(a);
      const layout = layoutBubble(ctx, a.bubble.text, a.x, b.y, a.y, Math.max(2, this.s - 1), view);
      boxes.push(drawBubble(ctx, layout, Math.min(1, a.bubble.ttl / 0.4)));
    }
    return { boxes, hits };
  }
}
