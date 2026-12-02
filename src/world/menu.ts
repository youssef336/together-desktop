import type { ActivityId } from '../domain/personality';
import { isNaughty, type MischiefPace, type MischiefPrefs, mischiefOf, PACE_LABEL } from '../domain/mischief';
import { SPEECH_LABEL, SPEECH_LANGS } from '../domain/speech';
import {
  CYCLE_CHOICES, cycleLabel, fixSeason, SEASON_LABEL, SEASONS, type SeasonPrefs, seasonPrefsOf, startCycle, WEATHER_LABEL, WEATHER_LEVELS,
} from '../domain/season';
import { LEAF_JUMP, SNOWBALL_FIGHT } from '../engine/seasonal';
import { isNameLocked } from '../domain/templates';
import { ACTIVITIES } from '../engine/activities';
import type { Actor } from '../engine/actor';
import type { ClipId } from '../engine/clips';
import { openMain, world as native } from '../platform/bridge';
import type { GameController } from './games/controller';
import { GAMES } from './games/registry';
import { GAME_IDS } from './games/types';
import type { Interactions } from './interact';
import type { World } from './runtime';
import type { Animal } from './animals';
import { ADOPTABLE } from '../domain/pets';
import { can, FEED_GAIN, FOOD_LABEL, PLAY_GAIN, PLAY_LABEL, SPECIAL, UNLOCK, waitFor } from '../domain/bond';
import { SPECIES } from '../pixel/animals';
import { ANIMAL_LABEL } from '../domain/pets';
import { OCCASION_LABEL, OCCASIONS } from '../domain/occasions';
import { type Feature, FEATURE_LABEL, LEVEL_OF, MAX_LEVEL, progress, QUEST } from '../domain/closeness';
import { AGE_LABEL, babyAge, canSplit, type Custody, growth, nextAge } from '../domain/story';
import { awayLabel } from './baby';
import { childPlays } from './child-play';

const APART_MENU: ActivityId[] = ['talk', 'coffee', 'walk', 'play'];

const QUICK: ActivityId[] = ['hug', 'coffee', 'talk', 'dance'];
const FULL: ActivityId[] = ['talk', 'hug', 'dance', 'walk', 'coffee', 'play', 'sit', 'sleep'];
const SOLO: { clip: ClipId; label: string }[] = [
  { clip: 'wave', label: 'Wave' },
  { clip: 'jump', label: 'Jump' },
  { clip: 'cheer', label: 'Cheer' },
  { clip: 'think', label: 'Look around' },
  { clip: 'sit', label: 'Sit' },
];

/**
 * The right-click / double-click menu, drawn as DOM inside the world window. Its rectangle is
 * added to the hitboxes so clicks on it are not passed through to the desktop.
 */
export class ContextMenu {
  private el: HTMLDivElement;
  private games: GameController | null = null;
  private talk: Interactions | null = null;

  attach(games: GameController, talk: Interactions): void {
    this.games = games;
    this.talk = talk;
  }

  constructor(private readonly w: World) {
    this.el = document.createElement('div');
    this.el.className = 'td-menu';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(actor: Actor, x: number, y: number, kind: 'quick' | 'full'): void {
    const w = this.w;
    const el = this.el;
    el.replaceChildren();
    const name = document.createElement('div');
    name.className = 'td-menu-title';
    name.textContent = actor.character.nickname || actor.character.name;
    el.appendChild(name);

    const item = (label: string, fn: () => void, opts: { checked?: boolean } = {}) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = (opts.checked ? '✓ ' : '') + label;
      b.addEventListener('click', () => {
        this.close();
        fn();
      });
      el.appendChild(b);
    };
    const sep = () => el.appendChild(Object.assign(document.createElement('hr'), {}));
    /** An item that stays 🔒 (greyed, with the level it opens at) until the ⭐ bar gets there. */
    const gated = (feature: string, label: string, fn: () => void, opts: { checked?: boolean } = {}) => {
      if (w.closeness.allowed(feature)) return item(label, fn, opts);
      const f = feature as Feature;
      const b = document.createElement('button');
      b.type = 'button';
      b.disabled = true;
      b.textContent = `🔒 ${label.replace(/^\S+\s+/, '')}  (Lv ${LEVEL_OF[f]})`;
      el.appendChild(b);
    };
    // Your ⭐ bar with them, right under their name.
    {
      const p = progress(w.closeness.xp);
      const bar = document.createElement('div');
      bar.className = 'td-trust td-star';
      const fill = document.createElement('span');
      fill.style.width = `${p.fill * 100}%`;
      if (p.level >= MAX_LEVEL) fill.className = 'full';
      bar.appendChild(fill);
      const hint = document.createElement('div');
      hint.className = 'td-menu-hint';
      hint.textContent = p.level >= MAX_LEVEL
        ? `⭐ Lv ${p.level} — everything is open ❤️`
        : `⭐ Lv ${p.level}  ·  ${p.xpIntoLevel}/${p.xpForLevel}  ·  next: ${p.next.map((f) => FEATURE_LABEL[f].en).join(', ')}`;
      el.append(bar, hint);
      // 🐞 Developer glitch: three quick clicks on the bar = next level.
      let taps: number[] = [];
      bar.style.cursor = 'pointer';
      bar.addEventListener('click', () => {
        const now = performance.now();
        taps = [...taps.filter((t) => now - t < 800), now];
        if (taps.length >= 3) {
          taps = [];
          this.close();
          w.closeness.cheat();
        }
      });
      const d = w.closeness.daily;
      if (d.quests.length) {
        const qs = document.createElement('div');
        qs.className = 'td-menu-hint';
        qs.textContent = `📋 Today${d.streak > 1 ? ` (🔥${d.streak} days)` : ''}: ` + d.quests
          .map((q) => `${d.done.includes(q) ? '✅' : '▫️'} ${QUEST[q].en} ${d.done.includes(q) ? '' : `${d.counts[q] ?? 0}/${QUEST[q].target}`}`)
          .join(' · ');
        el.append(qs);
      }
    }

    const couple = w.actors.length === 2;
    const sub = (label: string, build: () => void) => item(`${label} ▸`, () => {
      this.open(actor, x, y, 'full');
      el.replaceChildren(name);
      build();
      this.reposition(x, y);
    });
    item('💬  Talk to me', () => void this.talk?.ask(actor));
    gated('whip', w.whip.on ? '🪢  Put the whip away (Esc)' : '🪢  Whip', () => w.whip.toggle());
    sub('🎮  Play with me', () => {
      for (const id of GAME_IDS) {
        const g = GAMES[id];
        const best = w.settings.highScores[id];
        gated(id, `${g.emoji}  ${g.title}${best ? `  (best ${best})` : ''}`, () => this.games?.start(id, actor.id));
      }
    });
    sep();
    const apart = w.story.apart;
    if (couple && apart) {
      const hint = document.createElement('div');
      hint.className = 'td-menu-hint';
      hint.textContent = '💔 Divorced — every talk or coffee brings them a little closer again.';
      el.appendChild(hint);
    }
    for (const id of apart ? APART_MENU : kind === 'quick' ? QUICK : FULL) {
      if (!couple) break;
      const def = ACTIVITIES[id];
      gated(id, `${def.emoji}  ${def.label}`, () => w.startActivity(id, actor.id));
    }
    // A fight always ends in making up (engine/fight.ts).
    if (kind === 'full' && couple) gated('fight', '😤  Pick a fight (then make up)', () => w.startActivity('fight', actor.id));
    if (kind === 'full' && couple) {
      const st = w.story.story;
      const next = { dating: '💍  Propose now', engaged: '👰  The wedding, now', married: '🤰  Good news…', expecting: '👶  The baby is coming', divorced: '💞  Get back together', parents: null }[st.stage];
      if (next) gated('story-now', next, () => w.story.playNext());
      if (canSplit(st)) {
        const engaged = st.stage === 'engaged';
        const label = engaged ? '💔  Call off the engagement' : '💔  Get divorced';
        if (!w.closeness.allowed('story-now')) gated('story-now', label, () => {});
        else sub(label, () => {
          const hint = document.createElement('div');
          hint.className = 'td-menu-hint';
          hint.textContent = engaged
            ? 'Sure? The ring goes back and they start over from dating.'
            : `Sure? They'll live apart${babyAge(st) !== 'none' ? ` and you'll choose who ${w.story.childName} lives with` : ''}. Talks and coffees can bring them back together.`;
          el.appendChild(hint);
          item(engaged ? '💔  Yes, call it off' : '💔  Yes, divorce', () => w.story.splitUp(actor));
          item('Cancel', () => {});
        });
      }
    }
    if (kind === 'full') this.childMenu(actor, sub, item, sep);
    if (couple && !apart && w.season === 'winter') gated('season-fun', `${SNOWBALL_FIGHT.emoji}  ${SNOWBALL_FIGHT.label}`, () => w.startActivity(SNOWBALL_FIGHT.id, actor.id));
    if (couple && !apart && w.season === 'autumn') gated('season-fun', `${LEAF_JUMP.emoji}  ${LEAF_JUMP.label}`, () => w.startActivity(LEAF_JUMP.id, actor.id));
    if (kind === 'full') {
      sep();
      for (const s of SOLO) item(s.label, () => actor.animator.play(s.clip, { force: true }));
      sep();
      if (!w.closeness.allowed('mischief')) gated('mischief', '😈  Mischief', () => {});
      else sub('😈  Mischief', () => {
        const prefs = mischiefOf(w.settings, actor.id);
        const set = (patch: Partial<MischiefPrefs>) => this.setMischief(actor, { ...prefs, ...patch });
        item('Grab my mouse and run', () => set({ grab: !prefs.grab }), { checked: prefs.grab });
        item('Close my browser tab', () => set({ tab: !prefs.tab }), { checked: prefs.tab });
        sep();
        for (const pace of Object.keys(PACE_LABEL) as MischiefPace[]) {
          item(PACE_LABEL[pace], () => set({ pace }), { checked: prefs.pace === pace });
        }
        if (isNaughty(prefs)) {
          sep();
          item('Do it now! 😈', () => void w.mischief.start(actor));
        }
      });
      if (!isNameLocked(actor.character)) item('✏️  Rename…', () => void this.talk?.rename(actor));
      item('Edit character…', () => void openMain(`editor:${actor.id}`));
      item('Change couple…', () => void openMain('couple'));
      item('Settings…', () => void openMain('settings'));
      sep();
      sub('🐾  Animals', () => {
        const partner = w.actors.find((a) => a !== actor);
        const dog = w.animals.dogFor(actor) ?? w.animals.anyDog();
        if (dog && partner) {
          const pn = partner.character.nickname || partner.character.name;
          const ok = can(w.animals.bond('dog'), 'special');
          item(ok ? `🐶  Make ${w.animals.label(dog)} bite ${pn} 😈` : `🔒  Make the dog bite ${pn} (dog trust 100%)`, () => ok && w.animals.sicDog(actor, partner));
        }
        for (const a of w.animals.list.filter((x) => x.species === 'dog' || x.species === 'cat')) {
          item(`🐾  Pet ${w.animals.label(a)}`, () => w.animals.pet(a, actor));
        }
        sep();
        for (const sp of SPECIES) {
          const l = ANIMAL_LABEL[sp];
          item(`${l.emoji}  Call a ${l.en}  (❤️ ${Math.round(w.animals.bond(sp).trust)}%)`, () => w.animals.callOne(sp));
        }
        sep();
        item('Animals visit now and then', () => void w.patchSettings({ animalsOn: !w.settings.animalsOn }), { checked: w.settings.animalsOn });
      });
      sub(`🌦  Season: ${SEASON_LABEL[w.season]}`, () => {
        const p = seasonPrefsOf(w.settings.season);
        const set = (next: SeasonPrefs) => void w.patchSettings({ season: next });
        item('📅  Real calendar', () => set({ ...p, mode: 'calendar' }), { checked: p.mode === 'calendar' });
        item(`🔄  Change by itself (every ${cycleLabel(p.cycleMinutes)})`, () => set(startCycle(p, p.cycleMinutes)), { checked: p.mode === 'cycle' });
        if (p.mode === 'cycle') {
          for (const m of CYCLE_CHOICES) item(`      every ${cycleLabel(m)}`, () => set(startCycle(p, m)), { checked: p.cycleMinutes === m });
        }
        sep();
        for (const season of SEASONS) {
          item(`Always ${SEASON_LABEL[season]}`, () => set(fixSeason(p, season)), { checked: p.mode === 'fixed' && p.fixed === season });
        }
        sep();
        for (const lv of WEATHER_LEVELS) item(`Weather: ${WEATHER_LABEL[lv]}`, () => set({ ...p, weather: lv }), { checked: p.weather === lv });
        item('👕  Seasonal clothes', () => set({ ...p, outfits: !p.outfits }), { checked: p.outfits });
        sep();
        for (const o of OCCASIONS) item(`Celebrate now: ${OCCASION_LABEL[o]}`, () => w.occasions.previewNow(o), { checked: w.occasions.current === o });
        if (w.weather.snowDepth > 0.3 || w.weather.leafDepth > 0.3 || w.toys.any) {
          item('🧹  Sweep the ground', () => {
            w.weather.clearAll();
            w.toys.clear();
            w.renderer.dirty = true;
            w.kick();
          });
        }
      });
      sub(`🗣  They speak: ${SPEECH_LABEL[w.settings.speech ?? 'eg']}`, () => {
        for (const lang of SPEECH_LANGS) {
          item(SPEECH_LABEL[lang], () => void w.patchSettings({ speech: lang }), { checked: (w.settings.speech ?? 'eg') === lang });
        }
      });
      item('Lock positions', () => void w.patchSettings({ locked: !w.settings.locked }), { checked: w.settings.locked });
      item(w.settings.paused ? 'Resume' : 'Pause', () => void w.patchSettings({ paused: !w.settings.paused }));
      if (w.couple) {
        const side = w.couple.characterAId === actor.id ? 'a' : 'b';
        if (couple) {
          const partner = w.actors.find((a) => a !== actor)!;
          item(`Send ${partner.character.nickname || partner.character.name} away`, () => void w.setShow(side));
          item('Only show the other one', () => void w.setShow(side === 'a' ? 'b' : 'a'));
        } else {
          item('Bring my partner back ♥', () => void w.setShow('both'));
        }
      }
      item('Hide characters', () => void native.hide());
    } else {
      sep();
      item('More…', () => this.open(actor, x, y, 'full'));
    }

    const credit = document.createElement('div');
    credit.className = 'td-menu-credit';
    credit.textContent = 'Bello Together ♥';
    el.appendChild(credit);
    el.hidden = false;
    el.scrollTop = 0;
    this.reposition(x, y);
  }

  /** Their child: grow up now, send away / bring home, who they live with. */
  private childMenu(
    actor: Actor,
    sub: (label: string, build: () => void) => void,
    item: (label: string, fn: () => void, opts?: { checked?: boolean }) => void,
    sep: () => void,
  ): void {
    const w = this.w;
    const st = w.story.story;
    const age = babyAge(st);
    if (age === 'none') return;
    const n = w.story.childName;
    sub(`${AGE_LABEL[age].split(' ')[0]}  ${n}${st.childAway ? '  (away)' : ''}`, () => {
      const next = nextAge(st);
      const hint = document.createElement('div');
      hint.className = 'td-menu-hint';
      hint.textContent = next
        ? `${AGE_LABEL[age]} · ${Math.round(growth(st) * 100)}% to ${AGE_LABEL[next]}`
        : `${AGE_LABEL[age]} — all grown up ❤️`;
      this.el.appendChild(hint);
      if (!st.childAway) {
        const busy = !w.story.kidPlay.canPlay(actor);
        for (const p of childPlays(age)) {
          if (busy) {
            const b = document.createElement('button');
            b.type = 'button';
            b.disabled = true;
            b.textContent = `${p.label}  (busy)`;
            this.el.appendChild(b);
          } else item(p.label, () => w.story.kidPlay.play(p.id, actor));
        }
        item(`🤗  Cuddle ${n}`, () => w.story.baby.click());
        sep();
        if (next) item(`🎂  Grow up now → ${AGE_LABEL[next]}`, () => w.story.growChild());
      }
      item(awayLabel(age, st.childAway, n), () => (st.childAway ? w.story.bringChildHome() : w.story.sendChildAway()));
      if (st.stage === 'divorced') {
        sep();
        const opts: [Custody, string][] = [['mum', `Lives with mum 👩`], ['dad', `Lives with dad 👨`], ['both', 'A week each 🔁']];
        for (const [c, label] of opts) item(label, () => w.story.setCustody(c), { checked: st.custody === c });
      }
    });
  }

  /** Right-click on an animal: your trust bar and what it unlocks. */
  openAnimal(a: Animal, x: number, y: number): void {
    const w = this.w;
    const el = this.el;
    el.replaceChildren();
    const bond = w.animals.bond(a.species);
    const title = document.createElement('div');
    title.className = 'td-menu-title';
    title.textContent = `${w.animals.label(a)}  ·  ❤️ ${Math.round(bond.trust)}%`;
    el.appendChild(title);
    const bar = document.createElement('div');
    bar.className = 'td-trust';
    const fill = document.createElement('span');
    fill.style.width = `${bond.trust}%`;
    if (bond.trust >= 100) fill.className = 'full';
    bar.appendChild(fill);
    el.appendChild(bar);
    const hint = document.createElement('div');
    hint.className = 'td-menu-hint';
    hint.textContent = bond.trust < 100 ? 'Feed it, then play with it, to fill the bar.' : 'It trusts you completely ❤️';
    el.appendChild(hint);
    const item = (label: string, fn: () => void, lock?: { need: number }) => {
      const b = document.createElement('button');
      b.type = 'button';
      const locked = !!lock && bond.trust < lock.need;
      b.textContent = locked ? `🔒 ${label}  (${lock!.need}%)` : label;
      b.disabled = locked;
      if (!locked) {
        b.addEventListener('click', () => {
          this.close();
          fn();
        });
      }
      el.appendChild(b);
    };
    const sep = () => el.appendChild(document.createElement('hr'));
    w.animals.showBar(a, 9999);
    const now = Date.now();
    const feedWait = waitFor(bond, 'feed', now);
    item(feedWait ? `${FOOD_LABEL[a.species]}  (in ${feedWait}s)` : `${FOOD_LABEL[a.species]}  +${FEED_GAIN}`, () => w.animals.youFeed(a));
    const playWait = waitFor(bond, 'play', now);
    item(playWait && can(bond, 'play') ? `${PLAY_LABEL[a.species]}  (in ${playWait}s)` : `${PLAY_LABEL[a.species]}  +${PLAY_GAIN}`, () => w.animals.youPlay(a), { need: UNLOCK.play });
    item('📣 Come here', () => w.animals.call(a, x), { need: UNLOCK.call });
    item('✨ Do a trick', () => w.animals.trick(a), { need: UNLOCK.trick });
    sep();
    const sp = SPECIAL[a.species];
    for (const v of w.actors) {
      const n = v.character.nickname || v.character.name;
      item(`${sp.emoji} ${sp.en} ${n}`, () => w.animals.special(a, v), { need: UNLOCK.special });
    }
    const near = [...w.actors].sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x));
    const owner = w.actors.find((p) => p.id === a.pet?.ownerId) ?? near[0];
    if (!a.pet && ADOPTABLE.includes(a.species) && owner) item('❤️ Keep it (give it a name)', () => w.animals.keep(a, owner), { need: UNLOCK.keep });
    if (a.pet && owner) {
      item('✏️ Rename…', () => void this.talk?.renameAnimal(a, owner));
      item('👋 Let it go', () => void w.animals.release(a));
    }
    sep();
    if (w.closeness.unlocked('whip')) item(w.whip.on ? '🪢 Put the whip away' : '🪢 Whip', () => w.whip.toggle());
    else {
      const b = document.createElement('button');
      b.type = 'button';
      b.disabled = true;
      b.textContent = `🔒 Whip  (⭐ Lv ${LEVEL_OF.whip})`;
      el.appendChild(b);
    }
    el.hidden = false;
    this.reposition(x, y);
    this.onClose = () => w.animals.showBar(a, 3);
  }

  private setMischief(actor: Actor, prefs: MischiefPrefs): void {
    const w = this.w;
    void w.patchSettings({ mischief: { ...w.settings.mischief, [actor.id]: prefs } }).then(() => w.syncCursorFeed());
  }

  private reposition(x: number, y: number): void {
    const w = this.w;
    const el = this.el;
    const r = el.getBoundingClientRect();
    const left = Math.min(x + 8, window.innerWidth - r.width - 8);
    const top = Math.max(8, Math.min(y - r.height / 2, window.innerHeight - r.height - 8));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    w.renderer.extraHit.set('menu', [{ x: left - 4, y: top - 4, w: r.width + 8, h: r.height + 8 }]);
    // While the menu is open, a click anywhere else closes it — so capture the whole window.
    void native.setCapture(true);
    w.renderer.dirty = true;
    w.kick();
  }

  private onClose: (() => void) | null = null;

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.onClose?.();
    this.onClose = null;
    this.w.renderer.extraHit.delete('menu');
    void native.setCapture(false);
    this.w.renderer.dirty = true;
    this.w.kick();
  }
}
