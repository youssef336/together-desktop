// Special days: Ramadan, the two Eids (from the Islamic calendar), Valentine's Day, New Year.
// Uses the browser's own Islamic (Umm al-Qura) calendar, so no tables to keep up to date.

export const OCCASIONS = ['ramadan', 'eid-fitr', 'eid-adha', 'valentine', 'new-year'] as const;
export type Occasion = (typeof OCCASIONS)[number];

export const OCCASION_LABEL: Record<Occasion, string> = {
  ramadan: '🌙 Ramadan',
  'eid-fitr': '🎉 Eid al-Fitr',
  'eid-adha': '🐑 Eid al-Adha',
  valentine: '💘 Valentine’s Day',
  'new-year': '🎆 New Year',
};

/** Hijri month and day for a date (1-based), or null if the runtime has no Islamic calendar. */
export function hijri(date: Date): { month: number; day: number } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric' }).formatToParts(date);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    return Number.isFinite(month) && Number.isFinite(day) ? { month, day } : null;
  } catch {
    return null;
  }
}

export function occasionOn(date: Date): Occasion | null {
  const m = date.getMonth();
  const d = date.getDate();
  if (m === 1 && d === 14) return 'valentine';
  if ((m === 0 && d === 1) || (m === 11 && d === 31)) return 'new-year';
  const h = hijri(date);
  if (!h) return null;
  if (h.month === 9) return 'ramadan';
  if (h.month === 10 && h.day <= 3) return 'eid-fitr';
  if (h.month === 12 && h.day >= 10 && h.day <= 13) return 'eid-adha';
  return null;
}
