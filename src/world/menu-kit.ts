/**
 * The building blocks of the right-click menu: a header with a badge, a progress bar, little
 * chips, big buttons, a grid of tiles, section labels, a row of icon buttons and plain rows.
 * Everything is DOM inside the world window (world.css → .td-menu).
 */

export type Fn = () => void;

export interface Tile {
  emoji: string;
  label: string;
  fn: Fn;
  /** Shown as the tooltip (the full name). */
  title?: string;
  /** Greyed out with this note (e.g. "Lv 6", "busy"). */
  locked?: string;
  /** Marked as on (a toggle that's on, the whip that's out). */
  on?: boolean;
  /** Opens another page instead of closing the menu. */
  nav?: boolean;
}

export interface Row {
  checked?: boolean;
  /** Opens another page (shows ›, keeps the menu open). */
  nav?: boolean;
  /** Greyed out with this note. */
  locked?: string;
  danger?: boolean;
  /** Keeps the menu open after the click (the page is redrawn by the caller). */
  stay?: boolean;
  title?: string;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class Kit {
  constructor(
    readonly el: HTMLElement,
    private readonly close: Fn,
  ) {}

  private wire(b: HTMLButtonElement, fn: Fn, keepOpen: boolean): void {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!keepOpen) this.close();
      fn();
    });
  }

  /** The title line: a name on the left, a badge on the right. Back arrow on inner pages. */
  header(title: string, opts: { badge?: string; back?: Fn; sub?: string } = {}): void {
    const h = make('div', 'td-head');
    if (opts.back) {
      const b = make('button', 'td-back', '‹');
      b.type = 'button';
      b.title = 'Back';
      this.wire(b, opts.back, true);
      h.appendChild(b);
    }
    const t = make('div', 'td-head-title');
    t.appendChild(make('span', 'td-head-name', title));
    if (opts.sub) t.appendChild(make('span', 'td-head-sub', opts.sub));
    h.appendChild(t);
    if (opts.badge) h.appendChild(make('span', 'td-badge', opts.badge));
    this.el.appendChild(h);
  }

  bar(fill: number, opts: { tone?: 'star' | 'rose' | 'mint'; full?: boolean } = {}): HTMLDivElement {
    const bar = make('div', `td-bar td-bar-${opts.tone ?? 'star'}`);
    const f = make('span');
    f.style.width = `${Math.max(0, Math.min(1, fill)) * 100}%`;
    if (opts.full) f.className = 'full';
    bar.appendChild(f);
    this.el.appendChild(bar);
    return bar;
  }

  hint(text: string): void {
    this.el.appendChild(make('div', 'td-hint', text));
  }

  section(label: string): void {
    this.el.appendChild(make('div', 'td-section', label));
  }

  /** Little status chips (today's quests). */
  chips(items: { text: string; title: string; done?: boolean }[]): void {
    const row = make('div', 'td-chips');
    for (const c of items) {
      const chip = make('span', c.done ? 'td-chip done' : 'td-chip', c.text);
      chip.title = c.title;
      row.appendChild(chip);
    }
    this.el.appendChild(row);
  }

  /** Choice chips: one of them is picked; a click keeps the menu open. */
  choice(label: string, items: { text: string; on: boolean; fn: Fn }[]): void {
    const row = make('div', 'td-choice-chips');
    row.appendChild(make('span', 'td-choice-label', label));
    for (const c of items) {
      const b = make('button', c.on ? 'td-pick on' : 'td-pick', c.text);
      b.type = 'button';
      this.wire(b, c.fn, true);
      row.appendChild(b);
    }
    this.el.appendChild(row);
  }

  /** The big buttons at the top (Talk / Whip / Play). */
  big(items: Tile[]): void {
    this.grid('td-big', items);
  }

  /** A grid of tiles: emoji over a short label. `wide` = two columns, emoji beside the label. */
  tiles(items: Tile[], wide = false): void {
    this.grid(wide ? 'td-tiles wide' : 'td-tiles', items);
  }

  private grid(cls: string, items: Tile[]): void {
    if (!items.length) return;
    const g = make('div', cls);
    for (const t of items) {
      const b = make('button', t.on ? 'td-tile on' : 'td-tile');
      b.type = 'button';
      b.title = t.title ?? t.label;
      b.appendChild(make('span', 'td-tile-emoji', t.locked ? '🔒' : t.emoji));
      b.appendChild(make('span', 'td-tile-label', t.label));
      if (t.locked) {
        b.disabled = true;
        b.appendChild(make('span', 'td-tile-note', t.locked));
      } else this.wire(b, t.fn, !!t.nav);
      g.appendChild(b);
    }
    this.el.appendChild(g);
  }

  /** A row of small icon-only buttons with a label in front (Wave · Jump · …). */
  icons(label: string, items: { emoji: string; title: string; fn: Fn }[]): void {
    const row = make('div', 'td-icons');
    row.appendChild(make('span', 'td-icons-label', label));
    for (const i of items) {
      const b = make('button', 'td-icon', i.emoji);
      b.type = 'button';
      b.title = i.title;
      this.wire(b, i.fn, false);
      row.appendChild(b);
    }
    this.el.appendChild(row);
  }

  /** A plain row: an emoji, a label, and a ✓ or › on the right. */
  row(emoji: string, label: string, fn: Fn, opts: Row = {}): void {
    const b = make('button', `td-row${opts.danger ? ' danger' : ''}`);
    b.type = 'button';
    if (opts.title) b.title = opts.title;
    b.appendChild(make('span', 'td-row-emoji', opts.locked ? '🔒' : emoji));
    b.appendChild(make('span', 'td-row-label', label));
    if (opts.locked) {
      b.disabled = true;
      b.appendChild(make('span', 'td-row-note', opts.locked));
    } else if (opts.nav) b.appendChild(make('span', 'td-row-end', '›'));
    else if (opts.checked !== undefined) b.appendChild(make('span', opts.checked ? 'td-check on' : 'td-check', opts.checked ? '✓' : ''));
    if (!opts.locked) this.wire(b, fn, !!opts.nav || !!opts.stay);
    this.el.appendChild(b);
  }

  /** Two buttons side by side (Yes / Cancel). */
  confirm(yes: { label: string; fn: Fn }, no: { label: string; fn: Fn }): void {
    const row = make('div', 'td-confirm');
    const y = make('button', 'td-yes', yes.label);
    y.type = 'button';
    this.wire(y, yes.fn, false);
    const n = make('button', 'td-no', no.label);
    n.type = 'button';
    this.wire(n, no.fn, true);
    row.append(n, y);
    this.el.appendChild(row);
  }

  divider(): void {
    this.el.appendChild(make('hr'));
  }

  footer(text: string): void {
    this.el.appendChild(make('div', 'td-menu-credit', text));
  }
}
