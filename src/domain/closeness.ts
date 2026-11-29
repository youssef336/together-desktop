// How close you are to the couple: one ⭐ bar with levels. Talking to them, starting things
// together, games, building in the snow/sand, feeding the animals and just keeping them company
// fill it; each level unlocks something new, so there is always a next thing to look forward to.
// The whip takes points away, but never below the level you reached (nothing gets locked again).

export type XpSource = 'talk' | 'activity' | 'game' | 'build' | 'animal' | 'poke' | 'time' | 'whip' | 'star' | 'gold-star';

export const GAIN: Record<XpSource, number> = {
  talk: 4,
  activity: 5,
  game: 6,
  build: 12,
  animal: 2,
  poke: 1,
  time: 3,
  whip: -8,
  star: 8,
  'gold-star': 25,
};

/** Spam guard: a source only counts again after this long (ms). */
export const COOLDOWN_MS: Record<XpSource, number> = {
  talk: 0,
  activity: 20_000,
  game: 0,
  build: 0,
  animal: 0,
  poke: 8_000,
  time: 0,
  whip: 0,
  star: 0,
  'gold-star': 0,
};

/** Keeping them company: a little XP every this many seconds they're on screen. */
export const PRESENCE_S = 600;

/** Things that start locked. Anything not listed is open from the start. */
export type Feature =
  | 'dance' | 'walk' | 'heart-pop'
  | 'build'
  | 'copy-me' | 'rps' | 'play' | 'sit' | 'sleep'
  | 'season-fun' | 'fight'
  | 'whip'
  | 'mischief'
  | 'story-now';

/** XP needed to reach each level (index 0 = level 1). */
export const LEVEL_XP = [0, 25, 60, 110, 170, 250, 340, 450] as const;
export const MAX_LEVEL = LEVEL_XP.length;

export const LEVEL_OF: Record<Feature, number> = {
  dance: 2,
  walk: 2,
  'heart-pop': 2,
  build: 3,
  'copy-me': 4,
  rps: 4,
  play: 4,
  sit: 4,
  sleep: 4,
  'season-fun': 5,
  fight: 5,
  whip: 6,
  mischief: 7,
  'story-now': 8,
};

export const FEATURE_LABEL: Record<Feature, { en: string; eg: string }> = {
  dance: { en: '💃 Dancing', eg: '💃 الرقص' },
  walk: { en: '🚶 Walks', eg: '🚶 التمشية' },
  'heart-pop': { en: '🎈 Heart Pop', eg: '🎈 لعبة القلوب' },
  build: { en: '⛄ Building (snowman, sandcastle…)', eg: '⛄ البناء (رجل تلج، قلعة رمل…)' },
  'copy-me': { en: '🪞 Copy Me', eg: '🪞 لعبة قلّدني' },
  rps: { en: '✊ Rock Paper Scissors', eg: '✊ حجرة ورقة مقص' },
  play: { en: '🎲 Playing together', eg: '🎲 اللعب سوا' },
  sit: { en: '🪑 Sitting together', eg: '🪑 القعدة سوا' },
  sleep: { en: '😴 Naps', eg: '😴 النوم' },
  'season-fun': { en: '❄️ Season fights (snowballs, leaves, balloons)', eg: '❄️ خناقات الموسم (تلج، ورق، بلالين)' },
  fight: { en: '😤 Picking a fight', eg: '😤 الخناقة' },
  whip: { en: '🪢 The whip', eg: '🪢 الكرباج' },
  mischief: { en: '😈 Mischief', eg: '😈 الشقاوة' },
  'story-now': { en: '💍 Skip ahead in their story', eg: '💍 تقديم قصتهم' },
};

export function levelOf(xp: number): number {
  let lv = 1;
  LEVEL_XP.forEach((need, i) => {
    if (xp >= need) lv = i + 1;
  });
  return lv;
}

export function unlocked(xp: number, f: Feature): boolean {
  return levelOf(xp) >= LEVEL_OF[f];
}

/** Is this id a locked-at-first feature? (activity / game ids pass through here) */
export function isFeature(id: string): id is Feature {
  return id in LEVEL_OF;
}

/** Open unless it's a feature that isn't unlocked yet. */
export function allowed(xp: number, id: string): boolean {
  return !isFeature(id) || unlocked(xp, id);
}

export interface LevelProgress {
  level: number;
  /** 0..1 through the current level (1 at max). */
  fill: number;
  xpIntoLevel: number;
  xpForLevel: number;
  /** What the next level opens (empty at max). */
  next: Feature[];
}

export function progress(xp: number): LevelProgress {
  const level = levelOf(xp);
  if (level >= MAX_LEVEL) return { level, fill: 1, xpIntoLevel: 0, xpForLevel: 0, next: [] };
  const from = LEVEL_XP[level - 1]!;
  const to = LEVEL_XP[level]!;
  return {
    level,
    fill: (xp - from) / (to - from),
    xpIntoLevel: xp - from,
    xpForLevel: to - from,
    next: unlocksAt(level + 1),
  };
}

export function unlocksAt(level: number): Feature[] {
  return (Object.keys(LEVEL_OF) as Feature[]).filter((f) => LEVEL_OF[f] === level);
}

/** Adds (or takes away) XP; losses stop at the start of the level you're on. */
export function addXp(xp: number, delta: number): number {
  const next = Math.round(xp + delta);
  if (delta >= 0) return next;
  return Math.max(LEVEL_XP[levelOf(xp) - 1]!, next);
}

/** Levels crossed going from `before` to `after` (for the "unlocked!" moment). */
export function newlyUnlocked(before: number, after: number): Feature[] {
  const a = levelOf(before);
  const b = levelOf(after);
  const out: Feature[] = [];
  for (let lv = a + 1; lv <= b; lv++) out.push(...unlocksAt(lv));
  return out;
}

// ── The fast way up: daily quests and a streak ─────────────────────────────
// Three small quests a day (+30 each, +40 more for all three) and a bonus for coming back
// day after day. Together with the ⭐ stars that float up over them, a focused day is worth
// a level or two.

export type QuestId = 'talk' | 'activity' | 'game' | 'build' | 'animal' | 'poke' | 'star';

export const QUEST: Record<QuestId, { target: number; en: string; eg: string }> = {
  talk: { target: 3, en: 'Answer 3 of their questions', eg: 'رد على 3 من أسئلتهم' },
  activity: { target: 3, en: 'Start 3 things together', eg: 'ابدأ 3 حاجات معاهم' },
  game: { target: 1, en: 'Finish a game with them', eg: 'خلّص لعبة معاهم' },
  build: { target: 1, en: 'Build something from the season pile', eg: 'ابني حاجة من كومة الموسم' },
  animal: { target: 3, en: 'Feed or play with an animal 3 times', eg: 'أكّل أو العب مع حيوان 3 مرات' },
  poke: { target: 5, en: 'Poke them 5 times', eg: 'اضغط عليهم 5 مرات' },
  star: { target: 3, en: 'Catch 3 floating stars ⭐', eg: 'امسك 3 نجوم طايرة ⭐' },
};

export const QUEST_XP = 30;
export const ALL_QUESTS_XP = 40;

export interface Daily {
  day: string;
  quests: QuestId[];
  counts: Partial<Record<QuestId, number>>;
  done: QuestId[];
  allDone: boolean;
  streak: number;
}

export const EMPTY_DAILY: Daily = { day: '', quests: [], counts: {}, done: [], allDone: false, streak: 0 };

/** Local calendar day, yyyy-mm-dd. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Today's three quests (the same all day; building only once it's open). */
export function questsFor(day: string, xp: number): QuestId[] {
  const pool = (Object.keys(QUEST) as QuestId[]).filter((q) => q !== 'build' || unlocked(xp, 'build'));
  let h = hash(day);
  const out: QuestId[] = [];
  while (out.length < 3 && pool.length) {
    out.push(pool.splice(h % pool.length, 1)[0]!);
    h = Math.floor(h / 7) + 13;
  }
  return out;
}

/** Coming back each day: 10 XP, +5 for every day in a row (up to 40). */
export function streakXp(streak: number): number {
  return 10 + 5 * Math.min(6, Math.max(0, streak - 1));
}

/** A new day: fresh quests, and the streak goes on (yesterday) or starts over. */
export function rollDay(d: Daily, now: Date, xp: number): { daily: Daily; bonus: number } {
  const day = dayKey(now);
  if (d.day === day) return { daily: d, bonus: 0 };
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const streak = d.day === dayKey(y) ? d.streak + 1 : 1;
  return { daily: { day, quests: questsFor(day, xp), counts: {}, done: [], allDone: false, streak }, bonus: streakXp(streak) };
}

/** Something counted toward a quest: returns the new state and any XP it earned. */
export function tickQuest(d: Daily, q: QuestId): { daily: Daily; reward: number; finished: QuestId | null; all: boolean } {
  if (!d.quests.includes(q) || d.done.includes(q)) return { daily: d, reward: 0, finished: null, all: false };
  const n = (d.counts[q] ?? 0) + 1;
  const counts = { ...d.counts, [q]: n };
  if (n < QUEST[q].target) return { daily: { ...d, counts }, reward: 0, finished: null, all: false };
  const done = [...d.done, q];
  const all = !d.allDone && d.quests.every((x) => done.includes(x));
  return { daily: { ...d, counts, done, allDone: d.allDone || all }, reward: QUEST_XP + (all ? ALL_QUESTS_XP : 0), finished: q, all };
}

export function questOf(src: XpSource): QuestId | null {
  if (src === 'gold-star') return 'star';
  return src in QUEST ? (src as QuestId) : null;
}
