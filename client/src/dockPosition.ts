/**
 * Position maths for the draggable question dock. The dock rests in a corner
 * and is moved with a CSS translate, so its position is an offset from that
 * resting spot: { x: 0, y: 0 } is "home".
 */

export interface Offset {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export const DOCK_HOME: Offset = { x: 0, y: 0 };

export function isDockHome(offset: Offset): boolean {
  return offset.x === 0 && offset.y === 0;
}

/**
 * The box of a dock held to the bottom-right by fixed `right` and `bottom`
 * insets, with no offset applied. Built from CSS insets and layout size, which
 * ignore transforms, so it stays right while the dock is still sliding in.
 */
export function anchoredBox(
  viewport: Viewport,
  inset: { right: number; bottom: number },
  size: { width: number; height: number },
): Box {
  return {
    left: viewport.width - inset.right - size.width,
    top: viewport.height - inset.bottom - size.height,
    width: size.width,
    height: size.height,
  };
}

/**
 * Limits a wanted offset so the whole dock stays on screen. `rest` is the box
 * with no offset applied. A dock larger than the screen keeps its top-left
 * corner visible rather than being pushed out of both sides.
 */
export function clampDockOffset(rest: Box, want: Offset, viewport: Viewport, margin = 0): Offset {
  const fit = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
  return {
    x: fit(want.x, margin - rest.left, viewport.width - margin - (rest.left + rest.width)),
    y: fit(want.y, margin - rest.top, viewport.height - margin - (rest.top + rest.height)),
  };
}
