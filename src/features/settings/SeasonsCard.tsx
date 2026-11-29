import {
  CYCLE_CHOICES,
  currentSeason,
  cycleLabel,
  fixSeason,
  SEASON_LABEL,
  SEASON_MODE_LABEL,
  SEASON_MODES,
  type SeasonMode,
  type SeasonPrefs,
  SEASONS,
  seasonPrefsOf,
  startCycle,
  WEATHER_LABEL,
  WEATHER_LEVELS,
} from '../../domain/season';
import { useApp } from '../../stores/app-store';
import { Card, Chips, Label, Toggle } from '../../ui/controls';

const CYCLE_KEYS = CYCLE_CHOICES.map(String);
const CYCLE_LABELS = Object.fromEntries(CYCLE_CHOICES.map((m) => [String(m), `every ${cycleLabel(m)}`]));
const HEMISPHERES = ['north', 'south'] as const;

/** Seasons: real calendar, change by itself, or always one; weather; seasonal clothes. */
export function SeasonsCard() {
  const s = useApp((st) => st.settings);
  const save = useApp((st) => st.saveSettings);
  const p = seasonPrefsOf(s.season);
  const now = currentSeason(p);
  const set = (next: SeasonPrefs) => void save({ season: next });

  const setMode = (mode: SeasonMode) => {
    if (mode === 'cycle') set(startCycle(p, p.cycleMinutes));
    else if (mode === 'fixed') set(fixSeason(p, now));
    else set({ ...p, mode });
  };

  return (
    <Card>
      <h2 className="mb-1 font-pixel text-xl">🌦 Seasons</h2>
      <p className="mb-3 text-sm text-ink-soft">
        Now: <b className="text-ink">{SEASON_LABEL[now]}</b>. In winter the snow piles up on the floor of your screen — drag a
        snowball along it to make it bigger, stack three for a snowman. In autumn the leaves pile up and they jump in them.
      </p>

      <Label>Which season</Label>
      <Chips options={SEASON_MODES} value={p.mode} labels={SEASON_MODE_LABEL} onChange={setMode} />
      <div className="mt-2">
        {p.mode === 'calendar' && (
          <Chips
            options={HEMISPHERES}
            value={p.hemisphere}
            labels={{ north: 'Northern hemisphere', south: 'Southern hemisphere' }}
            onChange={(hemisphere) => set({ ...p, hemisphere })}
          />
        )}
        {p.mode === 'cycle' && (
          <Chips options={CYCLE_KEYS} value={String(p.cycleMinutes)} labels={CYCLE_LABELS} onChange={(m) => set(startCycle(p, Number(m)))} />
        )}
        {p.mode === 'fixed' && <Chips options={SEASONS} value={p.fixed} labels={SEASON_LABEL} onChange={(season) => set(fixSeason(p, season))} />}
      </div>

      <div className="mt-4">
        <Label>Weather on the desktop</Label>
        <Chips options={WEATHER_LEVELS} value={p.weather} labels={WEATHER_LABEL} onChange={(weather) => set({ ...p, weather })} />
        <p className="mt-1 text-xs text-ink-soft">Light uses fewer flakes and is automatic in low-performance mode. Off = no weather at all.</p>
      </div>

      <Toggle
        label="Seasonal clothes"
        hint="They change outfits with the season (a little spin). Their own look in the editor stays as it is."
        checked={p.outfits}
        onChange={(outfits) => set({ ...p, outfits })}
      />
    </Card>
  );
}
