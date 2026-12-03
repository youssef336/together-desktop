import { LEVEL_OF } from '../domain/closeness';
import { can, FEED_GAIN, FOOD_LABEL, PLAY_GAIN, PLAY_LABEL, SPECIAL, UNLOCK, waitFor } from '../domain/bond';
import { isNaughty, type MischiefPace, type MischiefPrefs, mischiefOf, PACE_LABEL } from '../domain/mischief';
import { OCCASION_LABEL, OCCASIONS } from '../domain/occasions';
import { ADOPTABLE, ANIMAL_LABEL } from '../domain/pets';
import {
  CYCLE_CHOICES, cycleLabel, fixSeason, SEASON_LABEL, SEASONS, type SeasonPrefs, seasonPrefsOf, startCycle, WEATHER_LABEL, WEATHER_LEVELS,
} from '../domain/season';
import { SPEECH_LABEL, SPEECH_LANGS } from '../domain/speech';
import { isNameLocked } from '../domain/templates';
import type { Actor } from '../engine/actor';
import { SPECIES } from '../pixel/animals';
import { openMain, world as native } from '../platform/bridge';
import type { Animal } from './animals';
import type { ContextMenu } from './menu';
import type { Kit } from './menu-kit';

/** "⚙️ More": everything that isn't playing with them, grouped — Them · World · App. */
export function morePage(m: ContextMenu, k: Kit, actor: Actor): void {
  const w = m.w;
  k.header('More', { back: m.backFn, sub: m.name(actor) });

  k.section('Them');
  k.row('😈', 'Mischief', () => m.go((kk) => mischiefPage(m, kk, actor)), { nav: true, locked: m.lock('mischief') });
  if (!isNameLocked(actor.character)) k.row('✏️', 'Rename…', () => void m.talk?.rename(actor));
  k.row('🎨', 'Edit character…', () => void openMain(`editor:${actor.id}`));
  k.row('💑', 'Change couple…', () => void openMain('couple'));
  if (w.couple) {
    const side = w.couple.characterAId === actor.id ? 'a' : 'b';
    if (w.actors.length === 2) {
      const partner = w.actors.find((a) => a !== actor)!;
      k.row('👋', `Send ${m.name(partner)} away`, () => void w.setShow(side));
    } else k.row('♥', 'Bring my partner back', () => void w.setShow('both'));
  }

  k.section('World');
  k.row('🐾', 'Animals', () => m.go((kk) => animalsPage(m, kk, actor)), { nav: true });
  k.row('🌦', `Season · ${SEASON_LABEL[w.season]}`, () => m.go((kk) => seasonPage(m, kk)), { nav: true });
  k.row('🗣', `They speak · ${SPEECH_LABEL[w.settings.speech ?? 'eg']}`, () => m.go((kk) => speechPage(m, kk)), { nav: true });

  k.section('App');
  k.row('📌', 'Lock positions', () => void w.patchSettings({ locked: !w.settings.locked }), { checked: w.settings.locked });
  k.row('🙈', 'Hide characters', () => void native.hide());
  k.row('⚙️', 'Settings…', () => void openMain('settings'));
}

function mischiefPage(m: ContextMenu, k: Kit, actor: Actor): void {
  const w = m.w;
  const prefs = mischiefOf(w.settings, actor.id);
  const set = (patch: Partial<MischiefPrefs>) =>
    void w.patchSettings({ mischief: { ...w.settings.mischief, [actor.id]: { ...prefs, ...patch } } }).then(() => {
      w.syncCursorFeed();
      m.refresh();
    });
  k.header('😈 Mischief', { back: m.backFn, sub: m.name(actor) });
  k.row('🖱', 'Grab my mouse and run', () => set({ grab: !prefs.grab }), { checked: prefs.grab, stay: true });
  k.row('🗂', 'Close my browser tab', () => set({ tab: !prefs.tab }), { checked: prefs.tab, stay: true });
  k.section('How often');
  for (const pace of Object.keys(PACE_LABEL) as MischiefPace[]) k.row('·', PACE_LABEL[pace], () => set({ pace }), { checked: prefs.pace === pace, stay: true });
  if (isNaughty(prefs)) {
    k.divider();
    k.row('😈', 'Do it now!', () => void w.mischief.start(actor));
  }
}

function animalsPage(m: ContextMenu, k: Kit, actor: Actor): void {
  const w = m.w;
  k.header('🐾 Animals', { back: m.backFn });
  const partner = w.actors.find((a) => a !== actor);
  const dog = w.animals.dogFor(actor) ?? w.animals.anyDog();
  const pets = w.animals.list.filter((x) => x.species === 'dog' || x.species === 'cat');
  if ((dog && partner) || pets.length) {
    k.section('Here now');
    if (dog && partner) {
      const ok = can(w.animals.bond('dog'), 'special');
      k.row('🐶', `Make ${w.animals.label(dog)} bite ${m.name(partner)} 😈`, () => w.animals.sicDog(actor, partner), { locked: ok ? undefined : 'trust 100%' });
    }
    for (const a of pets) k.row('🐾', `Pet ${w.animals.label(a)}`, () => w.animals.pet(a, actor));
  }
  k.section('Call one');
  k.tiles(
    SPECIES.map((sp) => {
      const l = ANIMAL_LABEL[sp];
      return { emoji: l.emoji, label: `${l.en} · ${Math.round(w.animals.bond(sp).trust)}%`, title: `Call a ${l.en} (trust ${Math.round(w.animals.bond(sp).trust)}%)`, fn: () => w.animals.callOne(sp) };
    }),
    true,
  );
  k.row('🚪', 'Animals visit now and then', () => void w.patchSettings({ animalsOn: !w.settings.animalsOn }).then(() => m.refresh()), { checked: w.settings.animalsOn, stay: true });
}

function seasonPage(m: ContextMenu, k: Kit): void {
  const w = m.w;
  const p = seasonPrefsOf(w.settings.season);
  const set = (next: SeasonPrefs) => void w.patchSettings({ season: next }).then(() => m.refresh());
  k.header(`🌦 ${SEASON_LABEL[w.season]}`, { back: m.backFn });
  k.section('Season');
  k.row('📅', 'Real calendar', () => set({ ...p, mode: 'calendar' }), { checked: p.mode === 'calendar', stay: true });
  k.row('🔄', `Change by itself · every ${cycleLabel(p.cycleMinutes)}`, () => set(startCycle(p, p.cycleMinutes)), { checked: p.mode === 'cycle', stay: true });
  if (p.mode === 'cycle') {
    k.choice('Every', CYCLE_CHOICES.map((c) => ({ text: cycleLabel(c), on: p.cycleMinutes === c, fn: () => set(startCycle(p, c)) })));
  }
  k.choice('Always', SEASONS.map((s) => ({ text: SEASON_LABEL[s], on: p.mode === 'fixed' && p.fixed === s, fn: () => set(fixSeason(p, s)) })));
  k.section('Weather');
  k.choice('', WEATHER_LEVELS.map((lv) => ({ text: WEATHER_LABEL[lv], on: p.weather === lv, fn: () => set({ ...p, weather: lv }) })));
  k.row('👕', 'Seasonal clothes', () => set({ ...p, outfits: !p.outfits }), { checked: p.outfits, stay: true });
  k.section('Celebrate now');
  k.tiles(
    OCCASIONS.map((o) => {
      const [emoji, ...rest] = OCCASION_LABEL[o].split(' ');
      return { emoji: emoji ?? '🎉', label: rest.join(' ') || OCCASION_LABEL[o], fn: () => w.occasions.previewNow(o), on: w.occasions.current === o };
    }),
    true,
  );
  if (w.weather.snowDepth > 0.3 || w.weather.leafDepth > 0.3 || w.toys.any) {
    k.row('🧹', 'Sweep the ground', () => {
      w.weather.clearAll();
      w.toys.clear();
      w.renderer.dirty = true;
      w.kick();
    });
  }
}

function speechPage(m: ContextMenu, k: Kit): void {
  const w = m.w;
  k.header('🗣 They speak', { back: m.backFn });
  for (const lang of SPEECH_LANGS) {
    k.row('·', SPEECH_LABEL[lang], () => void w.patchSettings({ speech: lang }).then(() => m.refresh()), { checked: (w.settings.speech ?? 'eg') === lang, stay: true });
  }
}

/** Right-click on an animal: your trust bar and what it unlocks. */
export function animalMenu(m: ContextMenu, k: Kit, a: Animal, x: number): void {
  const w = m.w;
  const bond = w.animals.bond(a.species);
  const lock = (need: number) => (bond.trust < need ? `${need}%` : undefined);
  k.header(w.animals.label(a), { badge: `❤️ ${Math.round(bond.trust)}%` });
  k.bar(bond.trust / 100, { tone: 'rose', full: bond.trust >= 100 });
  k.hint(bond.trust < 100 ? 'Feed it, then play with it, to fill the bar.' : 'It trusts you completely ❤️');
  const now = Date.now();
  const feedWait = waitFor(bond, 'feed', now);
  const playWait = waitFor(bond, 'play', now);
  const [fe, ...fl] = FOOD_LABEL[a.species].split(' ');
  const [pe, ...pl] = PLAY_LABEL[a.species].split(' ');
  k.tiles(
    [
      { emoji: fe ?? '🍖', label: `${fl.join(' ')} ${feedWait ? `· ${feedWait}s` : `+${FEED_GAIN}`}`, fn: () => w.animals.youFeed(a) },
      { emoji: pe ?? '🎾', label: `${pl.join(' ')} ${playWait && can(bond, 'play') ? `· ${playWait}s` : `+${PLAY_GAIN}`}`, fn: () => w.animals.youPlay(a), locked: lock(UNLOCK.play) },
      { emoji: '📣', label: 'Come here', fn: () => w.animals.call(a, x), locked: lock(UNLOCK.call) },
      { emoji: '✨', label: 'Do a trick', fn: () => w.animals.trick(a), locked: lock(UNLOCK.trick) },
    ],
    true,
  );
  const sp = SPECIAL[a.species];
  k.section(`${sp.emoji} ${sp.en}…`);
  for (const v of w.actors) k.row(sp.emoji, `${sp.en} ${m.name(v)}`, () => w.animals.special(a, v), { locked: lock(UNLOCK.special) });
  const near = [...w.actors].sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x));
  const owner = w.actors.find((p) => p.id === a.pet?.ownerId) ?? near[0];
  k.divider();
  if (!a.pet && ADOPTABLE.includes(a.species) && owner) k.row('❤️', 'Keep it (give it a name)', () => w.animals.keep(a, owner), { locked: lock(UNLOCK.keep) });
  if (a.pet && owner) {
    k.row('✏️', 'Rename…', () => void m.talk?.renameAnimal(a, owner));
    k.row('👋', 'Let it go', () => void w.animals.release(a));
  }
  k.row('🪢', w.whip.on ? 'Put the whip away' : 'Whip', () => w.whip.toggle(), { locked: w.closeness.unlocked('whip') ? undefined : `Lv ${LEVEL_OF.whip}` });
}
