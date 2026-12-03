// Their story: dating → engaged → married → expecting → parents (and, if you want, divorced → back together).
// Love points come from the time they spend together (hugs, coffee, dances, making up…).
// Enough love and he proposes; a while after the engagement comes the wedding; a while after
// the wedding, good news; the pregnancy takes its time (the belly grows); then the baby arrives.
// Pure, so the settings page, the world and the tests agree on what happens next.

export const STORY_STAGES = ['dating', 'engaged', 'married', 'expecting', 'parents', 'divorced'] as const;
export type StoryStage = (typeof STORY_STAGES)[number];

export const STORY_SPEEDS = ['slow', 'normal', 'fast'] as const;
export type StorySpeed = (typeof STORY_SPEEDS)[number];

export type BabyKind = 'boy' | 'girl';

/** One of their children. */
export interface Child {
  id: string;
  name: string | null;
  kind: BabyKind;
  /** Epoch ms they were born (their age counts from here). */
  bornAt: number;
  /** At grandma's, at camp, moved out — not on the desktop. */
  away: boolean;
}

/** A child who married and left home for good. */
export interface Married {
  name: string;
  kind: BabyKind;
  spouse: string;
  at: number;
}

/** More than this and the desktop gets crowded. */
export const MAX_CHILDREN = 6;
/** Who the child lives with after a divorce. */
export type Custody = 'mum' | 'dad' | 'both';

export interface Story {
  enabled: boolean;
  speed: StorySpeed;
  stage: StoryStage;
  /** Love points (from activities). */
  love: number;
  /** Epoch ms the current stage started. */
  stageAt: number;
  /** Times she said "let me think". */
  proposalTries: number;
  /** Their children, oldest first. */
  children: Child[];
  /** Children who married and moved away for good. */
  married: Married[];
  /** The kind of the baby on the way (asked at the good news; null = a surprise). */
  babyKind: BabyKind | null;
  /** Older saves (one child): moved into `children` by storyOf. */
  babyName?: string | null;
  childBornAt?: number | null;
  childAway?: boolean;
  /** Divorced: who the child lives with. */
  custody: Custody | null;
  /** Divorced: the stage to go back to when they get back together. */
  before: StoryStage | null;
  divorces: number;
  /** The settings page asked for the next step now. */
  forceNext: boolean;
  /** Suitors come by themselves for a grown-up daughter. */
  suitorsOn: boolean;
}

export const DEFAULT_STORY: Story = {
  enabled: true,
  speed: 'normal',
  stage: 'dating',
  love: 0,
  stageAt: 0,
  proposalTries: 0,
  children: [],
  married: [],
  babyKind: null,
  custody: null,
  before: null,
  divorces: 0,
  forceNext: false,
  suitorsOn: true,
};

export const STAGE_LABEL: Record<StoryStage, string> = {
  dating: '💕 Dating',
  engaged: '💍 Engaged',
  married: '👰🤵 Married',
  expecting: '🤰 Expecting',
  parents: '👶 Parents',
  divorced: '💔 Divorced',
};

export const SPEED_LABEL: Record<StorySpeed, string> = {
  slow: 'Slow (weeks)',
  normal: 'Normal (days)',
  fast: 'Fast (an evening)',
};

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** How long each wait lasts, per speed. */
const WAIT: Record<StorySpeed, { love: number; wedding: number; news: number; pregnancy: number; toddler: number }> = {
  slow: { love: 260, wedding: 3 * DAY, news: 4 * DAY, pregnancy: 14 * DAY, toddler: 10 * DAY },
  normal: { love: 130, wedding: 1 * DAY, news: 2 * DAY, pregnancy: 9 * DAY, toddler: 5 * DAY },
  fast: { love: 30, wedding: 10 * MIN, news: 15 * MIN, pregnancy: 30 * MIN, toddler: 20 * MIN },
};

/** A saved story, filled in — and an older one-child save moved into `children`. */
export function storyOf(s: Partial<Story> | undefined): Story {
  const out: Story = { ...DEFAULT_STORY, ...(s ?? {}) };
  out.children = Array.isArray(out.children) ? out.children : [];
  out.married = Array.isArray(out.married) ? out.married : [];
  if (!out.children.length) {
    const born = out.childBornAt ?? (out.stage === 'parents' ? out.stageAt : null);
    const had = out.childBornAt != null || out.babyName != null || out.stage === 'parents' || (out.stage === 'divorced' && out.before === 'parents');
    if (born != null && had) {
      out.children = [{ id: 'c1', name: out.babyName ?? null, kind: out.babyKind ?? 'boy', bornAt: born, away: !!out.childAway }];
      out.babyKind = null;
    }
  }
  delete out.babyName;
  delete out.childBornAt;
  delete out.childAway;
  return out;
}

/** Love points per shared moment. */
export const LOVE_FOR: Record<string, number> = {
  hug: 5, coffee: 3, dance: 4, walk: 3, sit: 2, sleep: 3, talk: 1, play: 2,
  'wave-at': 1, gift: 4, glance: 1, comfort: 4, fight: 6, 'snowball-fight': 3, 'leaf-jump': 3, 'balloon-fight': 3,
};

export function loveNeeded(s: Story): number {
  return WAIT[s.speed].love * (1 + s.proposalTries * 0.25);
}

export type StoryStep = 'propose' | 'wedding' | 'news' | 'birth' | 'reunite' | null;

/** What should happen next (null = nothing yet). */
export function nextStep(s: Story, now: number = Date.now()): StoryStep {
  if (!s.enabled) return null;
  const since = now - s.stageAt;
  const w = WAIT[s.speed];
  switch (s.stage) {
    case 'dating':
      return s.forceNext || s.love >= loveNeeded(s) ? 'propose' : null;
    case 'engaged':
      return s.forceNext || since >= w.wedding ? 'wedding' : null;
    case 'married':
      return s.forceNext || since >= w.news ? 'news' : null;
    case 'expecting':
      return s.forceNext || since >= w.pregnancy ? 'birth' : null;
    case 'divorced':
      // The love they build back up (talks, coffees…) brings them back together.
      return s.forceNext || s.love >= loveNeeded(s) ? 'reunite' : null;
    case 'parents':
      // Another baby — only when you ask for one.
      return s.forceNext && s.children.length < MAX_CHILDREN ? 'news' : null;
    default:
      return null;
  }
}

/** 0..1 through the current wait (for the settings page). */
export function progress(s: Story, now: number = Date.now()): number {
  const w = WAIT[s.speed];
  const since = now - s.stageAt;
  switch (s.stage) {
    case 'dating':
    case 'divorced':
      return Math.min(1, s.love / loveNeeded(s));
    case 'engaged':
      return Math.min(1, since / w.wedding);
    case 'married':
      return Math.min(1, since / w.news);
    case 'expecting':
      return Math.min(1, since / w.pregnancy);
    case 'parents': {
      const c = youngest(s);
      return c ? childGrowth(s, c, now) : 1;
    }
  }
}

/** How big the belly is (0 = not showing, up to 3). */
export function bellyOf(s: Story, now: number = Date.now()): 0 | 1 | 2 | 3 {
  if (s.stage !== 'expecting') return 0;
  const p = progress(s, now);
  return p < 0.2 ? 0 : p < 0.5 ? 1 : p < 0.8 ? 2 : 3;
}

export const CHILD_AGES = ['infant', 'toddler', 'child', 'teen', 'adult'] as const;
export type ChildAge = (typeof CHILD_AGES)[number];

/** When each age starts, in units of the first wait (bundle → toddler). */
const AGE_AT: Record<ChildAge, number> = { infant: 0, toddler: 1, child: 3, teen: 6, adult: 10 };

export const AGE_LABEL: Record<ChildAge, string> = {
  infant: '👶 Baby',
  toddler: '🧸 Toddler',
  child: '🎒 Child',
  teen: '🎧 Teenager',
  adult: '🧑 Grown up',
};

function ageUnits(s: Story, c: Child, now: number): number {
  return (now - c.bornAt) / WAIT[s.speed].toddler;
}

/** A child grows up: a bundle in their arms, a toddler, a schoolkid, a teenager, a grown-up. */
export function childAge(s: Story, c: Child, now: number = Date.now()): ChildAge {
  const units = ageUnits(s, c, now);
  let age: ChildAge = 'infant';
  for (const a of CHILD_AGES) if (units >= AGE_AT[a]) age = a;
  return age;
}

/** 0..1 toward the child's next age (1 once grown up). */
export function childGrowth(s: Story, c: Child, now: number = Date.now()): number {
  const age = childAge(s, c, now);
  const next = CHILD_AGES[CHILD_AGES.indexOf(age) + 1];
  if (!next) return 1;
  return Math.min(1, (ageUnits(s, c, now) - AGE_AT[age]) / (AGE_AT[next] - AGE_AT[age]));
}

/** The age after this one (null once grown up). */
export function childNextAge(s: Story, c: Child, now: number = Date.now()): ChildAge | null {
  return CHILD_AGES[CHILD_AGES.indexOf(childAge(s, c, now)) + 1] ?? null;
}

/** The youngest child (null when there is none). */
export function youngest(s: Story): Child | null {
  return s.children.reduce<Child | null>((y, c) => (!y || c.bornAt > y.bornAt ? c : y), null);
}

/** The age of their youngest child ('none' when they have none). */
export function babyAge(s: Story, now: number = Date.now()): 'none' | ChildAge {
  const c = youngest(s);
  return c ? childAge(s, c, now) : 'none';
}

export function advance(s: Story, stage: StoryStage, now: number = Date.now()): Story {
  return { ...s, stage, stageAt: now, forceNext: false };
}

function patchChild(s: Story, id: string, patch: Partial<Child>): Story {
  return { ...s, children: s.children.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

/** Skip ahead: the child is the next age right now (a birthday). */
export function growUp(s: Story, id: string, now: number = Date.now()): Story {
  const c = s.children.find((x) => x.id === id);
  const next = c && childNextAge(s, c, now);
  if (!c || !next) return s;
  return patchChild(s, id, { bornAt: now - AGE_AT[next] * WAIT[s.speed].toddler - 1 });
}

/** The stork came: a new child, and they're parents (again). */
export function addChild(s: Story, child: Omit<Child, 'away'>, now: number = Date.now()): Story {
  return { ...advance(s, 'parents', now), babyKind: null, children: [...s.children, { ...child, away: false }] };
}

export function setAway(s: Story, id: string, away: boolean): Story {
  return patchChild(s, id, { away });
}

export function renameChild(s: Story, id: string, name: string): Story {
  return patchChild(s, id, { name });
}

/** No more children: parents go back to just married (a divorce keeps going). */
function withoutChild(s: Story, id: string): Story {
  const children = s.children.filter((c) => c.id !== id);
  const next: Story = { ...s, children };
  if (children.length) return next;
  if (s.stage === 'parents') return { ...next, stage: 'married' };
  if (s.stage === 'divorced') return { ...next, custody: null, before: s.before === 'parents' ? 'married' : s.before };
  return next;
}

/** Gone as if they never came: no trace anywhere. */
export function removeChild(s: Story, id: string): Story {
  return withoutChild(s, id);
}

/** Married and moved away for good — remembered on the settings page only. */
export function marryOff(s: Story, id: string, spouse: string, now: number = Date.now()): Story {
  const c = s.children.find((x) => x.id === id);
  if (!c) return s;
  return { ...withoutChild(s, id), married: [...s.married, { name: c.name ?? '', kind: c.kind, spouse, at: now }] };
}

/** Engaged → they call it off; married or parents → divorce. Not mid-pregnancy. */
export function canSplit(s: Story): boolean {
  return s.stage === 'engaged' || s.stage === 'married' || s.stage === 'parents';
}

/** Splitting up: an engagement goes back to dating; a marriage ends in a divorce (the child keeps its age). */
export function split(s: Story, custody: Custody | null = null, now: number = Date.now()): Story {
  if (!canSplit(s)) return s;
  if (s.stage === 'engaged') return { ...advance(s, 'dating', now), love: 0, proposalTries: 0 };
  return {
    ...advance(s, 'divorced', now),
    before: s.stage,
    custody: s.children.length ? (custody ?? 'both') : null,
    love: 0,
    proposalTries: 0,
    divorces: (s.divorces ?? 0) + 1,
  };
}

/** Back together: married again (parents again when there's a child). */
export function reunite(s: Story, now: number = Date.now()): Story {
  if (s.stage !== 'divorced') return s;
  const stage: StoryStage = s.children.length ? 'parents' : 'married';
  return { ...advance(s, stage, now), before: null, custody: null, love: 0 };
}
