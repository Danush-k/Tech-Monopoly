import { describe, expect, it } from 'vitest';
import { DOCK_HOME, anchoredBox, clampDockOffset, isDockHome } from './dockPosition.js';

// A 360 x 300 dock resting 16px from the bottom-right of a 1280 x 800 screen.
const rest = { left: 1280 - 16 - 360, top: 800 - 16 - 300, width: 360, height: 300 };
const screen = { width: 1280, height: 800 };

describe('dock position', () => {
  it('treats the zero offset as home', () => {
    expect(isDockHome(DOCK_HOME)).toBe(true);
    expect(isDockHome({ x: 0, y: -1 })).toBe(false);
  });

  it('leaves an offset that stays on screen alone', () => {
    expect(clampDockOffset(rest, { x: -300, y: -200 }, screen)).toEqual({ x: -300, y: -200 });
  });

  it('stops the dock at the left and top edges', () => {
    expect(clampDockOffset(rest, { x: -5000, y: -5000 }, screen)).toEqual({ x: -rest.left, y: -rest.top });
  });

  it('stops the dock at the right and bottom edges', () => {
    expect(clampDockOffset(rest, { x: 500, y: 500 }, screen)).toEqual({ x: 16, y: 16 });
  });

  it('keeps a margin from the edges when asked', () => {
    expect(clampDockOffset(rest, { x: -5000, y: 5000 }, screen, 8)).toEqual({ x: 8 - rest.left, y: 8 });
  });

  it('works out the resting box from the CSS insets and the layout size', () => {
    expect(anchoredBox(screen, { right: 16, bottom: 16 }, { width: 360, height: 300 })).toEqual(rest);
  });

  it('rests a narrow-screen dock against both side insets', () => {
    const phone = { width: 390, height: 780 };
    const box = anchoredBox(phone, { right: 8, bottom: 8 }, { width: 374, height: 400 });
    expect(box.left).toBe(8);
    expect(clampDockOffset(box, { x: 100, y: 0 }, phone)).toEqual({ x: 8, y: 0 });
  });

  it('keeps the top-left corner visible when the dock is bigger than the screen', () => {
    const big = { left: 0, top: 0, width: 1500, height: 900 };
    const out = clampDockOffset(big, { x: 200, y: 200 }, screen);
    expect(out).toEqual({ x: 0, y: 0 });
  });
});
