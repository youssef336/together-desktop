import { useRef } from 'react';
import { FEATURE_LABEL, LEVEL_OF, LEVEL_XP, MAX_LEVEL, progress, QUEST, type Feature } from '../../domain/closeness';
import { useApp } from '../../stores/app-store';
import { Card } from '../../ui/controls';

/** The ⭐ bar with the couple: your level, how far into it, and what the next one opens. */
export function ClosenessCard() {
  const xp = useApp((s) => s.settings.closeness ?? 0);
  const daily = useApp((s) => s.settings.daily);
  const p = progress(xp);
  const taps = useRef<number[]>([]);
  // 🐞 Developer glitch: five quick clicks on the title open everything (again: back to Lv 1).
  const glitch = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 1500), now];
    if (taps.current.length < 5) return;
    taps.current = [];
    void useApp.getState().saveSettings({ closeness: p.level >= MAX_LEVEL ? 0 : LEVEL_XP[MAX_LEVEL - 1] });
  };
  const all = (Object.keys(LEVEL_OF) as Feature[]).sort((x, y) => LEVEL_OF[x] - LEVEL_OF[y]);
  return (
    <Card>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="select-none font-pixel text-xl" onClick={glitch}>⭐ How close you are · Lv {p.level}</h2>
        <span className="text-sm text-ink-soft">{p.level >= MAX_LEVEL ? 'Max ❤️' : `${p.xpIntoLevel} / ${p.xpForLevel}`}</span>
      </div>
      <div className="h-3 border-2 border-ink bg-rose-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.fill * 100)}>
        <div className={`h-full ${p.level >= MAX_LEVEL ? 'bg-peach' : 'bg-rose'}`} style={{ width: `${p.fill * 100}%` }} />
      </div>
      <p className="mt-2 text-sm text-ink-soft">
        Talk to them, start things together, play their games, build in the snow or sand and feed the animals — the bar fills and each level opens something new. The whip takes points away.
      </p>
      {p.next.length > 0 && (
        <p className="mt-1 text-sm">
          Next (Lv {p.level + 1}): <strong>{p.next.map((f) => FEATURE_LABEL[f].en).join(' · ')}</strong>
        </p>
      )}
      {daily?.quests?.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-pixel">📋 Today's quests{daily.streak > 1 ? ` · 🔥 ${daily.streak} days in a row` : ''}</p>
          <ul className="mt-1">
            {daily.quests.map((q) => (
              <li key={q}>
                {daily.done.includes(q) ? '✅' : '▫️'} {QUEST[q].en} — {daily.done.includes(q) ? '+30 ⭐' : `${daily.counts[q] ?? 0}/${QUEST[q].target}`}
              </li>
            ))}
          </ul>
          <p className="text-ink-soft">Catch the ⭐ stars that float up over them for quick points (gold ones are worth more).</p>
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-2 text-xs">
        {all.map((f) => {
          const open = p.level >= LEVEL_OF[f];
          return (
            <li key={f} className={`rounded-full border-2 px-2 py-0.5 ${open ? 'border-rose bg-rose-soft' : 'border-line text-ink-soft'}`}>
              {open ? '' : `🔒 Lv ${LEVEL_OF[f]} · `}
              {FEATURE_LABEL[f].en}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
