import { describe, expect, it } from 'vitest';
import { wheelPixels } from './menu-scroll';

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
