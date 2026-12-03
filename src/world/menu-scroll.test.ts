import { describe, expect, it } from 'vitest';
import { menuFrame, wheelPixels } from './menu-scroll';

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
  it('caps a tall menu to the screen so it scrolls', () => {
    const f = menuFrame(900, 1200, 600);
    expect(f.maxHeight).toBe(884);
    expect(f.top).toBe(8);
  });
  it('keeps the whole menu on screen when opened near the bottom', () => {
    const f = menuFrame(900, 500, 880);
    expect(f.top + 500).toBeLessThanOrEqual(892);
  });
  it('centres a short menu on the cursor when there is room', () => {
    expect(menuFrame(900, 200, 400).top).toBe(300);
  });
});
