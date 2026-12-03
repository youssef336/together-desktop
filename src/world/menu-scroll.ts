/**
 * Scrolling for the menu. The world window never takes focus on its own, so the OS may not send
 * it the mouse wheel (macOS: a non-key window of an inactive app; Windows: wheel goes to the
 * focused window). Three ways in, so a long page always scrolls:
 *   1. the window takes focus while an overflowing menu is open (see ContextMenu.reposition),
 *   2. wheel events are applied by hand (nothing else can swallow them),
 *   3. dragging the menu up / down scrolls it (needs only clicks, which always reach it).
 */

/** Movement (px) before a press on the menu becomes a drag instead of a click. */
const DRAG_SLOP = 6;
/** Pixels per wheel "line" (Firefox-style deltaMode 1). */
const LINE = 16;

/**
 * Room kept free at the bottom of the screen for the menu. An auto-hiding Dock (macOS) or
 * taskbar (Windows) is not part of the work area, so the world window reaches the screen edge —
 * and the Dock slides up over the menu as soon as the cursor gets near it.
 */
export function bottomGuard(userAgent: string): number {
  return /Mac/.test(userAgent) ? 84 : 48;
}

/** The menu's top and height cap for a viewport, keeping 8px margins and the bottom guard. */
export function menuFrame(
  viewportH: number,
  menuH: number,
  anchorY: number,
  guard: number,
): { top: number; maxHeight: number } {
  const maxHeight = Math.max(120, viewportH - 16 - guard);
  const h = Math.min(menuH, maxHeight);
  const top = Math.max(8, Math.min(anchorY - h / 2, viewportH - guard - h - 8));
  return { top, maxHeight };
}

export function overflows(el: HTMLElement): boolean {
  return el.scrollHeight > el.clientHeight + 1;
}

export function wheelPixels(e: Pick<WheelEvent, 'deltaY' | 'deltaMode'>, page: number): number {
  if (e.deltaMode === 1) return e.deltaY * LINE;
  if (e.deltaMode === 2) return e.deltaY * page;
  return e.deltaY;
}

export function makeScrollable(el: HTMLElement): void {
  el.addEventListener(
    'wheel',
    (e) => {
      if (!overflows(el)) return;
      e.preventDefault();
      el.scrollTop += wheelPixels(e, el.clientHeight);
    },
    { passive: false },
  );

  let press: { id: number; y: number; top: number; dragging: boolean } | null = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !overflows(el)) return;
    press = { id: e.pointerId, y: e.clientY, top: el.scrollTop, dragging: false };
  });
  el.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dy = e.clientY - press.y;
    if (!press.dragging && Math.abs(dy) < DRAG_SLOP) return;
    if (!press.dragging) {
      press.dragging = true;
      el.setPointerCapture(e.pointerId);
    }
    el.scrollTop = press.top - dy;
  });
  const end = (e: PointerEvent): void => {
    if (!press || e.pointerId !== press.id) return;
    const dragged = press.dragging;
    press = null;
    if (!dragged) return;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    // The release after a drag must not press the tile under the cursor.
    const swallow = (c: Event): void => {
      c.stopPropagation();
      c.preventDefault();
    };
    el.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 0);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
