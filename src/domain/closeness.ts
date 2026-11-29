// How close you are to the couple: one ⭐ bar with levels. Talking to them, starting things
// together, games, building in the snow/sand, feeding the animals and just keeping them company
// fill it; each level unlocks something new, so there is always a next thing to look forward to.
// The whip takes points away, but never below the level you reached (nothing gets locked again).

export type XpSource = 'talk' | 'activity' | 'game' | 'build' | 'animal' | 'poke' | 'time' | 'whip';

export const GAIN: Record<XpSource, number> = {
  talk: 4,
  activity: 5,
  game: 6,
  build: 12,
  animal: 2,
  poke: 1,
  time: 3,
  whip: -8,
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
