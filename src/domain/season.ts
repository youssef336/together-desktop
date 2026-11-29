// Seasons: which one it is now, from the user's choice.
//   calendar → the real month (northern or southern hemisphere)
//   cycle    → a new season every N minutes, counted from when the cycle started
//   fixed    → always the one the user picked
// Pure, so the world, the settings page and the tests all agree on "now".

export const SEASONS = ['winter', 'spring', 'summer', 'autumn'] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_MODES = ['calendar', 'cycle', 'fixed'] as const;
export type SeasonMode = (typeof SEASON_MODES)[number];

export const WEATHER_LEVELS = ['full', 'light', 'off'] as const;
export type WeatherLevel = (typeof WEATHER_LEVELS)[number];

export interface SeasonPrefs {
  mode: SeasonMode;
  /** The season when `mode` is `fixed`. */
  fixed: Season;
  /** Minutes per season when `mode` is `cycle`. */
  cycleMinutes: number;
  /** Epoch ms the cycle counts from (set when the cycle is switched on). */
  cycleStart: number;
  hemisphere: 'north' | 'south';
  /** Snow, leaves, petals… falling over the desktop. */
  weather: WeatherLevel;
  /** They change clothes with the season. */
  outfits: boolean;
}

export const DEFAULT_SEASON_PREFS: SeasonPrefs = {
  mode: 'calendar',
  fixed: 'winter',
  cycleMinutes: 30,
  cycleStart: 0,
  hemisphere: 'north',
  weather: 'full',
  outfits: true,
};

export const CYCLE_CHOICES = [5, 15, 30, 60, 180, 1440] as const;

export const SEASON_LABEL: Record<Season, string> = {
  winter: '❄️ Winter',
  spring: '🌸 Spring',
  summer: '☀️ Summer',
  autumn: '🍂 Autumn',
};

export const SEASON_MODE_LABEL: Record<SeasonMode, string> = {
  calendar: 'Real calendar',
  cycle: 'Change by itself',
  fixed: 'Always one',
};

export const WEATHER_LABEL: Record<WeatherLevel, string> = {
  full: 'Full',
  light: 'Light',
  off: 'Off',
};

export function cycleLabel(min: number): string {
  if (min >= 1440) return `${min / 1440} day`;
  if (min >= 60) return `${min / 60} h`;
  return `${min} min`;
}

/** Fills in missing fields (older settings rows have no season block). */
export function seasonPrefsOf(p: Partial<SeasonPrefs> | undefined): SeasonPrefs {
  return { ...DEFAULT_SEASON_PREFS, ...(p ?? {}) };
}

/** Month (0 = January) → season, northern hemisphere: Dec–Feb winter, Mar–May spring, … */
export function seasonOfMonth(month: number, hemisphere: 'north' | 'south' = 'north'): Season {
  const north: Season = month === 11 || month <= 1 ? 'winter' : month <= 4 ? 'spring' : month <= 7 ? 'summer' : 'autumn';
  if (hemisphere === 'north') return north;
  return SEASONS[(SEASONS.indexOf(north) + 2) % 4]!;
}

export function currentSeason(p: SeasonPrefs, now: number = Date.now()): Season {
  if (p.mode === 'fixed') return p.fixed;
  if (p.mode === 'cycle') {
    const span = Math.max(1, p.cycleMinutes) * 60_000;
    const n = Math.floor(Math.max(0, now - (p.cycleStart || now)) / span);
    // The cycle starts from the season the user last saw (stored as `fixed`).
    return SEASONS[(SEASONS.indexOf(p.fixed) + n) % 4]!;
  }
  return seasonOfMonth(new Date(now).getMonth(), p.hemisphere);
}

/** Seconds until the season may change (the world re-checks then). Calendar: hourly is plenty. */
export function nextSeasonCheckIn(p: SeasonPrefs, now: number = Date.now()): number {
  if (p.mode === 'cycle') {
    const span = Math.max(1, p.cycleMinutes) * 60_000;
    const into = Math.max(0, now - (p.cycleStart || now)) % span;
    return Math.max(1, (span - into) / 1000);
  }
  return 3600;
}

/** Switch to "change by itself", starting from the season shown now. */
export function startCycle(p: SeasonPrefs, minutes: number, now: number = Date.now()): SeasonPrefs {
  return { ...p, mode: 'cycle', cycleMinutes: minutes, cycleStart: now, fixed: currentSeason(p, now) };
}

/** Always this season. */
export function fixSeason(p: SeasonPrefs, season: Season): SeasonPrefs {
  return { ...p, mode: 'fixed', fixed: season };
}
