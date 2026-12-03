import { describe, expect, it } from 'vitest';
import { bottomGuard, menuFrame, wheelPixels } from './menu-scroll';

describe('wheelPixels', () => {
  it('passes pixel deltas through', () => {
    expect(wheelPixels({ deltaY: 40, deltaMode: 0 }, 500)).toBe(40);
  });
  it('turns lines into pixels', () => {
    expect(wheelPixels({ deltaY: 3, deltaMode: 1 }, 500)).toBe(48);
  });
  it('turns pages into the menu height', () => {
    expect(wheelPixels({ deltaY: -1, deltaMode: 2 }, 500)).toBe(-500);
  });
});

describe('menuFrame', () => {
  it('keeps a tall menu clear of the Dock and lets it scroll', () => {
    const f = menuFrame(900, 1200, 600, 84);
    expect(f.maxHeight).toBe(900 - 16 - 84);
    expect(f.top + f.maxHeight).toBeLessThanOrEqual(900 - 84 - 8);
  });
  it('lifts a short menu opened near the bottom above the Dock', () => {
    const f = menuFrame(900, 300, 880, 84);
    expect(f.top + 300).toBeLessThanOrEqual(900 - 84 - 8);
  });
  it('centres a short menu on the cursor when there is room', () => {
    expect(menuFrame(900, 200, 400, 84).top).toBe(300);
  });
  it('guards more on macOS than elsewhere', () => {
    expect(bottomGuard('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(84);
    expect(bottomGuard('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(48);
  });
});
