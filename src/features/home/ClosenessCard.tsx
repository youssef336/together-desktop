import { FEATURE_LABEL, LEVEL_OF, MAX_LEVEL, progress, type Feature } from '../../domain/closeness';
import { useApp } from '../../stores/app-store';
import { Card } from '../../ui/controls';

/** The ⭐ bar with the couple: your level, how far into it, and what the next one opens. */
export function ClosenessCard() {
  const xp = useApp((s) => s.settings.closeness ?? 0);
  const p = progress(xp);
  const all = (Object.keys(LEVEL_OF) as Feature[]).sort((x, y) => LEVEL_OF[x] - LEVEL_OF[y]);
  return (
    <Card>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-pixel text-xl">⭐ How close you are · Lv {p.level}</h2>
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
