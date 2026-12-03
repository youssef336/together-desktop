import type { ActivityId } from '../domain/personality';
import { type Feature, FEATURE_LABEL, LEVEL_OF, MAX_LEVEL, progress, QUEST, type QuestId } from '../domain/closeness';
import { AGE_LABEL, canSplit, childGrowth, childNextAge, type Custody } from '../domain/story';
import { LEAF_JUMP, SNOWBALL_FIGHT } from '../engine/seasonal';
import { ACTIVITIES } from '../engine/activities';
import type { Actor } from '../engine/actor';
import type { ClipId } from '../engine/clips';
import { world as native } from '../platform/bridge';
import type { Animal } from './animals';
import { awayLabel, type Baby } from './baby';
import { childPlays } from './child-play';
import type { GameController } from './games/controller';
import { GAMES } from './games/registry';
import { GAME_IDS } from './games/types';
import type { Interactions } from './interact';
import { Kit, type Tile } from './menu-kit';
import { animalMenu, morePage } from './menu-more';
import { makeScrollable, menuFrame, overflows } from './menu-scroll';
import type { World } from './runtime';

const APART: ActivityId[] = ['talk', 'coffee', 'walk', 'play'];
const QUICK: ActivityId[] = ['hug', 'coffee', 'talk', 'dance'];
const TOGETHER: ActivityId[] = ['hug', 'dance', 'walk', 'coffee', 'play', 'sit', 'sleep'];
/** Short names for the tiles (the full name is the tooltip). */
const SHORT: Partial<Record<ActivityId, string>> = {
  talk: 'Talk', hug: 'Hug', dance: 'Dance', walk: 'Walk', coffee: 'Coffee', play: 'R·P·S', sit: 'Sit', sleep: 'Nap',
};
const MOVES: { clip: ClipId; emoji: string; label: string }[] = [
  { clip: 'wave', emoji: '👋', label: 'Wave' },
  { clip: 'jump', emoji: '🦘', label: 'Jump' },
  { clip: 'cheer', emoji: '🎉', label: 'Cheer' },
  { clip: 'think', emoji: '👀', label: 'Look around' },
  { clip: 'sit', emoji: '🪑', label: 'Sit' },
];
const QUEST_EMOJI: Record<QuestId, string> = { talk: '💬', activity: '💞', game: '🎮', build: '⛄', animal: '🐾', poke: '👆', star: '⭐' };

type Page = (k: Kit) => void;

/** "🍼  Feed the baby" → ['🍼', 'Feed the baby']. */
export function splitLabel(label: string): [string, string] {
  const m = /^(\S+)\s+(.*)$/.exec(label);
  return m ? [m[1]!, m[2]!] : ['•', label];
}

export function kidEmoji(kid: Baby): string {
  const g = kid.girl;
  switch (kid.age) {
    case 'infant':
      return '👶';
    case 'toddler':
      return '🧒';
    case 'child':
      return g ? '👧' : '👦';
    case 'teen':
      return g ? '👱‍♀️' : '👱';
    case 'adult':
      return g ? '👩' : '👨';
    default:
      return '🧒';
  }
}

/**
 * The right-click / double-click menu, drawn as DOM inside the world window. Its rectangle is
 * added to the hitboxes so clicks on it are not passed through to the desktop. Pages: the main
 * one (their bar, today's quests, what to do together, the family), and inner pages with a back
 * arrow (games, a child, more…) — so nothing is ever one long list.
 */
export class ContextMenu {
  private el: HTMLDivElement;
  private games: GameController | null = null;
  talk: Interactions | null = null;
  private stack: Page[] = [];
  private anchor = { x: 0, y: 0 };
  /** Who plays with the kids from a child's menu (null = whoever is free and nearest). */
  private player: 'mum' | 'dad' | null = null;

  attach(games: GameController, talk: Interactions): void {
    this.games = games;
    this.talk = talk;
  }

  constructor(readonly w: World) {
    this.el = document.createElement('div');
    this.el.className = 'td-menu';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    makeScrollable(this.el);
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.el.hidden) return;
      if (this.stack.length > 1) this.back();
      else this.close();
    });
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  // ── Navigation ─────────────────────────────────────────────────────────
  private show(x: number, y: number, page: Page): void {
    this.onClose?.();
    this.onClose = null;
    this.anchor = { x, y };
    this.stack = [page];
    this.render();
  }

  /** Opens an inner page (it gets a back arrow). */
  go(page: Page): void {
    this.stack.push(page);
    this.render();
  }

  back(): void {
    if (this.stack.length > 1) this.stack.pop();
    this.render();
  }

  /** Redraws the page on top (after a toggle that keeps the menu open). */
  refresh(): void {
    if (!this.el.hidden) this.render();
  }

  private render(): void {
    const page = this.stack[this.stack.length - 1];
    if (!page) return;
    this.el.replaceChildren();
    page(new Kit(this.el, () => this.close()));
    this.el.hidden = false;
    this.el.scrollTop = 0;
    this.reposition(this.anchor.x, this.anchor.y);
  }

  /** The back arrow for inner pages. */
  get backFn(): (() => void) | undefined {
    return this.stack.length > 1 ? () => this.back() : undefined;
  }

  /** A locked feature: the level it opens at (undefined = open). */
  lock(feature: string): string | undefined {
    return this.w.closeness.allowed(feature) ? undefined : `Lv ${LEVEL_OF[feature as Feature]}`;
  }

  name(a: Actor): string {
    return a.character.nickname || a.character.name;
  }

  // ── A character ────────────────────────────────────────────────────────
  open(actor: Actor, x: number, y: number, kind: 'quick' | 'full'): void {
    this.show(x, y, (k) => this.mainPage(k, actor, kind));
  }

  private mainPage(k: Kit, actor: Actor, kind: 'quick' | 'full'): void {
    const w = this.w;
    const couple = w.actors.length === 2;
    const apart = w.story.apart;
    const p = progress(w.closeness.xp);
    const max = p.level >= MAX_LEVEL;
    k.header(this.name(actor), { badge: `⭐ Lv ${p.level}`, back: this.backFn });
    const bar = k.bar(p.fill, { full: max });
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
    k.hint(max ? 'Everything is open ❤️' : `${p.xpIntoLevel}/${p.xpForLevel} · next: ${p.next.map((f) => FEATURE_LABEL[f].en).join(', ')}`);
    const d = w.closeness.daily;
    if (d.quests.length && kind === 'full') {
      const chips = d.quests.map((q) => {
        const done = d.done.includes(q);
        return { text: `${QUEST_EMOJI[q]} ${done ? '✓' : `${d.counts[q] ?? 0}/${QUEST[q].target}`}`, title: QUEST[q].en, done };
      });
      if (d.streak > 1) chips.unshift({ text: `🔥 ${d.streak}`, title: `${d.streak} days in a row`, done: false });
      k.chips(chips);
    }

    k.big([
      { emoji: '💬', label: 'Talk to me', fn: () => void this.talk?.ask(actor) },
      { emoji: '🪢', label: w.whip.on ? 'Put away' : 'Whip', fn: () => w.whip.toggle(), on: w.whip.on, locked: this.lock('whip'), title: w.whip.on ? 'Put the whip away (Esc)' : 'Whip' },
      { emoji: '🎮', label: 'Play', fn: () => this.go((kk) => this.gamesPage(kk, actor)), nav: true, title: 'Play with me' },
    ]);

    if (couple) {
      k.section(apart ? '💔 Divorced — talks and coffees help' : 'Together');
      const ids = apart ? APART : kind === 'quick' ? QUICK : TOGETHER;
      const tiles: Tile[] = ids.map((id) => {
        const def = ACTIVITIES[id];
        return { emoji: def.emoji, label: SHORT[id] ?? def.label, title: def.label, fn: () => w.startActivity(id, actor.id), locked: this.lock(id) };
      });
      if (kind === 'full' && !apart) {
        tiles.push({ emoji: '😤', label: 'Fight', title: 'Pick a fight (then make up)', fn: () => w.startActivity('fight', actor.id), locked: this.lock('fight') });
        const fun = w.season === 'winter' ? SNOWBALL_FIGHT : w.season === 'autumn' ? LEAF_JUMP : null;
        if (fun) tiles.push({ emoji: fun.emoji, label: fun === SNOWBALL_FIGHT ? 'Snowballs' : 'Leaves', title: fun.label, fn: () => w.startActivity(fun.id, actor.id), locked: this.lock('season-fun') });
      }
      k.tiles(tiles);
    }

    if (kind === 'quick') {
      k.row('☰', 'All options', () => this.go((kk) => this.mainPage(kk, actor, 'full')), { nav: true });
      return;
    }

    if (couple) this.familySection(k, actor);

    k.icons('Moves', MOVES.map((m) => ({ emoji: m.emoji, title: m.label, fn: () => actor.animator.play(m.clip, { force: true }) })));
    k.divider();
    k.row('⚙️', 'More', () => this.go((kk) => morePage(this, kk, actor)), { nav: true });
    k.row(w.settings.paused ? '▶️' : '⏸', w.settings.paused ? 'Resume' : 'Pause', () => void w.patchSettings({ paused: !w.settings.paused }));
    k.footer('Bello Together ♥');
  }

  /** Their story and their children. */
  private familySection(k: Kit, actor: Actor): void {
    const w = this.w;
    const st = w.story.story;
    const steps: Record<string, [string, string] | null> = {
      dating: ['💍', 'Propose now'], engaged: ['👰', 'The wedding, now'], married: ['🤰', 'Good news…'], expecting: ['👶', 'The baby is coming'], divorced: ['💞', 'Get back together'], parents: null,
    };
    const next = steps[st.stage] ?? null;
    const kids = w.story.kids;
    if (!next && !kids.length && !canSplit(st)) return;
    k.section(kids.length > 1 ? `Family · ${kids.length} kids` : 'Family');
    if (next) k.row(next[0], next[1], () => w.story.playNext(), { locked: this.lock('story-now') });
    for (const kid of kids) {
      const age = kid.age === 'none' ? 'infant' : kid.age;
      const note = kid.child?.away ? 'away' : AGE_LABEL[age].replace(/^\S+\s+/, '');
      k.row(kidEmoji(kid), `${kid.name}  ·  ${note}`, () => this.go((kk) => this.childPage(kk, kid)), { nav: true });
    }
    if (w.story.canHaveAnother && !w.story.apart) k.row('🤰', 'Another baby…', () => w.story.playNext(), { locked: this.lock('story-now') });
    if (canSplit(st)) {
      const engaged = st.stage === 'engaged';
      k.row('💔', engaged ? 'Call off the engagement' : 'Get divorced', () => this.go((kk) => this.splitPage(kk, actor, engaged)), { nav: true, locked: this.lock('story-now') });
    }
  }

  private splitPage(k: Kit, actor: Actor, engaged: boolean): void {
    const w = this.w;
    const n = w.story.kids.length;
    k.header(engaged ? 'Call it off?' : 'Divorce?', { back: this.backFn });
    k.hint(
      engaged
        ? 'The ring goes back and they start over from dating.'
        : `They'll live apart${n ? ` and you'll choose who ${w.story.childrenName} live${n > 1 ? '' : 's'} with` : ''}. Talks and coffees can bring them back together.`,
    );
    k.confirm({ label: engaged ? '💔 Call it off' : '💔 Divorce', fn: () => w.story.splitUp(actor) }, { label: 'Cancel', fn: () => this.back() });
  }

  private gamesPage(k: Kit, actor: Actor): void {
    const w = this.w;
    k.header('Play with me', { back: this.backFn });
    k.tiles(
      GAME_IDS.map((id) => {
        const g = GAMES[id];
        const best = w.settings.highScores[id];
        return { emoji: g.emoji, label: g.title, title: best ? `${g.title} — best ${best}` : g.title, fn: () => this.games?.start(id, actor.id), locked: this.lock(id) };
      }),
      true,
    );
  }

  // ── A child ────────────────────────────────────────────────────────────
  /** A click on one of the children: their own menu. */
  openChild(kid: Baby, x: number, y: number): void {
    this.show(x, y, (k) => this.childPage(k, kid));
  }

  private childPage(k: Kit, kid: Baby): void {
    const w = this.w;
    const st = w.story.story;
    const c = kid.child;
    if (!c || kid.age === 'none') {
      k.header('…', { back: this.backFn });
      k.hint('Not here anymore.');
      return;
    }
    const age = kid.age;
    const next = childNextAge(st, c);
    k.header(kid.name, { back: this.backFn, badge: AGE_LABEL[age].replace(/^\S+\s+/, ''), sub: kidEmoji(kid) });
    k.bar(childGrowth(st, c), { tone: 'mint', full: !next });
    k.hint(next ? `${Math.round(childGrowth(st, c) * 100)}% to ${AGE_LABEL[next].replace(/^\S+\s+/, '')}` : 'All grown up ❤️');

    const away = c.away;
    const suitorHere = w.story.suitors.forKid === kid;
    if (!away && !suitorHere) {
      const r = w.story.roles();
      const parent = this.playerFor(kid);
      if (r && w.actors.length === 2) {
        k.choice('With', [
          { text: '👩 Mum', on: parent === r.bride, fn: () => ((this.player = 'mum'), this.refresh()) },
          { text: '👨 Dad', on: parent === r.groom, fn: () => ((this.player = 'dad'), this.refresh()) },
        ]);
      }
      const busy = !parent || !w.story.kidPlay.canPlay(parent, kid);
      k.tiles(
        childPlays(age).map((p) => {
          const [emoji, label] = splitLabel(p.label);
          return { emoji, label: label.replace(/"/g, ''), title: label, fn: () => parent && w.story.kidPlay.play(p.id, parent, kid), locked: busy ? 'busy' : undefined };
        }),
        true,
      );
      k.row('🤗', `Cuddle ${kid.name}`, () => kid.click());
      if (next) k.row('🎂', `Grow up now → ${AGE_LABEL[next]}`, () => w.story.growChild(kid));
    }
    if (suitorHere) k.hint(kid.girl ? '💐 Someone came to ask for her hand…' : '💍 Meeting the family…');

    if (age === 'adult' && !away && !suitorHere) {
      k.section(kid.girl ? 'Suitors' : 'Marriage');
      const can = w.story.suitors.candidates().includes(kid) && !w.story.suitors.busy;
      k.row(kid.girl ? '💐' : '💍', kid.girl ? 'Let a suitor come now' : 'He brings someone home', () => w.story.suitors.come(kid), { locked: can ? undefined : 'busy' });
      if (kid.girl) {
        k.row('🚪', 'Suitors come by themselves', () => void w.story.save({ suitorsOn: !st.suitorsOn }).then(() => this.refresh()), { checked: st.suitorsOn, stay: true });
      }
    }

    k.section('More');
    const [ae, al] = splitLabel(awayLabel(age, away, kid.name));
    k.row(ae, al, () => (away ? w.story.bringChildHome(kid) : w.story.sendChildAway(kid)));
    if (!away) k.row('🪢', w.whip.on ? 'Put the whip away' : 'Whip', () => w.whip.toggle(), { locked: this.lock('whip') });
    if (st.stage === 'divorced') {
      const opts: [Custody, string, string][] = [['mum', '👩', 'Lives with mum'], ['dad', '👨', 'Lives with dad'], ['both', '🔁', 'A week each']];
      k.section(w.story.kids.length > 1 ? 'The kids live with' : 'Lives with');
      for (const [cu, emoji, label] of opts) k.row(emoji, label, () => w.story.setCustody(cu), { checked: st.custody === cu });
    }
    k.row('✨', kid.girl ? 'Make her vanish…' : 'Make him vanish…', () => this.go((kk) => this.vanishPage(kk, kid)), { nav: true, danger: true });
  }

  private vanishPage(k: Kit, kid: Baby): void {
    const they = kid.girl ? 'she' : 'he';
    k.header(`${kid.name}?`, { back: this.backFn });
    k.hint(`${kid.name} disappears in a puff of sparkles — as if ${they} never came. No goodbye, no memory, and it can't be undone.`);
    k.confirm({ label: '✨ Vanish', fn: () => this.w.story.eraseChild(kid) }, { label: 'Cancel', fn: () => this.back() });
  }

  /** The parent who plays with a child: the one you picked, else the free one nearest them. */
  private playerFor(kid: Baby): Actor | null {
    const w = this.w;
    const r = w.story.roles();
    if (r && this.player) return this.player === 'mum' ? r.bride : r.groom;
    const x = kid.where()?.x ?? 0;
    const free = w.actors.filter((a) => a.mode === 'free');
    const pool = free.length ? free : w.actors;
    return [...pool].sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0] ?? null;
  }

  // ── An animal ──────────────────────────────────────────────────────────
  /** Right-click on an animal: your trust bar and what it unlocks. */
  openAnimal(a: Animal, x: number, y: number): void {
    this.w.animals.showBar(a, 9999);
    this.show(x, y, (k) => animalMenu(this, k, a, x));
    this.onClose = () => this.w.animals.showBar(a, 3);
  }

  // ── Placement ──────────────────────────────────────────────────────────
  private reposition(x: number, y: number): void {
    const w = this.w;
    const el = this.el;
    el.style.maxHeight = `${menuFrame(window.innerHeight, 0, y).maxHeight}px`;
    // offsetWidth / offsetHeight, not getBoundingClientRect: the pop-in animation starts at
    // scale(0.6), and a scaled measure put the menu 40% too low — off the bottom of the screen.
    const r = { width: el.offsetWidth, height: el.offsetHeight };
    const left = Math.max(8, Math.min(x + 8, window.innerWidth - r.width - 8));
    const { top } = menuFrame(window.innerHeight, r.height, y);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    w.renderer.extraHit.set('menu', [{ x: left - 4, y: top - 4, w: r.width + 8, h: r.height + 8 }]);
    // While the menu is open, a click anywhere else closes it — so capture the whole window.
    void native.setCapture(true);
    // A page taller than the screen scrolls; the wheel only reaches a focused window.
    if (overflows(el)) void native.focus();
    w.renderer.dirty = true;
    w.kick();
  }

  onClose: (() => void) | null = null;

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.stack = [];
    this.onClose?.();
    this.onClose = null;
    this.w.renderer.extraHit.delete('menu');
    void native.setCapture(false);
    this.w.renderer.dirty = true;
    this.w.kick();
  }
}
