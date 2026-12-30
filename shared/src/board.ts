import { BOARD_SIZE, COMPONENTS_PER_SIDE, GRID_SIZE } from './config.js';
import type { Combo, ComponentTile, Side, Tile, TileIndex } from './types.js';

/**
 * The 40 board tiles, clockwise from the top-left corner.
 * 0-10 top row left to right, 11-19 right column downward,
 * 20-30 bottom row right to left, 31-39 left column upward.
 */
export const BOARD: readonly Tile[] = [
  { index: 0, kind: 'corner', corner: 'start', name: 'Start', emoji: '\u{1F680}' },

  { index: 1, kind: 'component', name: 'Student Sign-up', side: 'ACCESS', weight: 1, price: 150, rent: 60, emoji: '\u{1F4DD}', passTest: 'A new student registers and signs in' },
  { index: 2, kind: 'mystery', mystery: 'chance', name: 'Chance', emoji: '❓' },
  { index: 3, kind: 'component', name: 'Student Profile', side: 'ACCESS', weight: 2, price: 200, rent: 90, emoji: '\u{1F464}', passTest: 'A student can change only their own profile' },
  { index: 4, kind: 'component', name: 'Password Reset', side: 'ACCESS', weight: 2, price: 200, rent: 90, emoji: '\u{1F510}', passTest: 'The old password stops working' },
  { index: 5, kind: 'mystery', mystery: 'treasure', name: 'Treasure', emoji: '\u{1F381}' },
  { index: 6, kind: 'component', name: 'Organiser Role', side: 'ACCESS', weight: 3, price: 250, rent: 125, emoji: '\u{1F3AF}', passTest: 'A student cannot open organiser pages, even by URL' },
  { index: 7, kind: 'component', name: 'College Sign-in', side: 'ACCESS', weight: 4, price: 300, rent: 160, emoji: '\u{1F3EB}', passTest: 'An outside provider account signs in' },
  { index: 8, kind: 'component', name: 'Privacy Controls', side: 'ACCESS', weight: 4, price: 300, rent: 160, emoji: '\u{1F6E1}', passTest: 'A student can delete their own personal data' },
  { index: 9, kind: 'component', name: 'Two-step Login', side: 'ACCESS', weight: 5, price: 350, rent: 200, emoji: '\u{1F511}', passTest: 'A wrong or reused code is refused' },

  { index: 10, kind: 'corner', corner: 'debug_jail', name: 'Debug Jail', emoji: '\u{1F41E}' },

  { index: 11, kind: 'component', name: 'Create Event', side: 'CORE', weight: 1, price: 150, rent: 60, emoji: '\u{1F4C5}', passTest: 'A new event is still there after reload' },
  { index: 12, kind: 'mystery', mystery: 'mystery_box', name: 'Mystery Box', emoji: '\u{1F4E6}' },
  { index: 13, kind: 'component', name: 'Form Validation', side: 'CORE', weight: 2, price: 200, rent: 90, emoji: '✅', passTest: 'Blank and wrong-format input is rejected by the server' },
  { index: 14, kind: 'component', name: 'Edit or Cancel', side: 'CORE', weight: 2, price: 200, rent: 90, emoji: '✏️', passTest: 'Only the owner changes it; cancelling frees capacity' },
  { index: 15, kind: 'mystery', mystery: 'secret_mission', name: 'Secret Mission', emoji: '\u{1F52E}' },
  { index: 16, kind: 'component', name: 'Search and Filter', side: 'CORE', weight: 3, price: 250, rent: 125, emoji: '\u{1F50D}', passTest: 'Keyword and filter work together' },
  { index: 17, kind: 'component', name: 'Poster Upload', side: 'CORE', weight: 4, price: 300, rent: 160, emoji: '\u{1F5BC}', passTest: 'Wrong type or oversize file is rejected' },
  { index: 18, kind: 'component', name: 'Seat Booking', side: 'CORE', weight: 4, price: 300, rent: 160, emoji: '\u{1F4BA}', passTest: 'Capacity is never exceeded' },
  { index: 19, kind: 'component', name: 'Offline Check-in', side: 'CORE', weight: 5, price: 350, rent: 200, emoji: '\u{1F4F4}', passTest: 'Offline check-ins sync once after reconnecting' },

  { index: 20, kind: 'corner', corner: 'hackathon', name: 'Hackathon', emoji: '\u{1F4BB}' },

  { index: 21, kind: 'component', name: 'Event Ratings', side: 'ENGAGE', weight: 1, price: 150, rent: 60, emoji: '⭐', passTest: 'The average updates; one rating per student' },
  { index: 22, kind: 'mystery', mystery: 'server_glitch', name: 'Server Glitch', emoji: '\u{1F300}' },
  { index: 23, kind: 'component', name: 'Reminders', side: 'ENGAGE', weight: 2, price: 200, rent: 90, emoji: '\u{1F514}', passTest: 'A reminder appears once, not twice' },
  { index: 24, kind: 'component', name: 'Share Event', side: 'ENGAGE', weight: 2, price: 200, rent: 90, emoji: '\u{1F517}', passTest: 'The link opens the correct event' },
  { index: 25, kind: 'mystery', mystery: 'hacker_attack', name: 'Hacker Attack', emoji: '\u{1F9D1}‍\u{1F4BB}' },
  { index: 26, kind: 'component', name: 'QR Check-in', side: 'ENGAGE', weight: 3, price: 250, rent: 125, emoji: '\u{1F4F1}', passTest: 'A scan opens the right ticket; reuse is rejected' },
  { index: 27, kind: 'component', name: 'Event Chat', side: 'ENGAGE', weight: 4, price: 300, rent: 160, emoji: '\u{1F4AC}', passTest: 'A second user sees the message' },
  { index: 28, kind: 'component', name: 'Live Seat Count', side: 'ENGAGE', weight: 4, price: 300, rent: 160, emoji: '\u{1F4CA}', passTest: 'A second screen updates without refresh' },
  { index: 29, kind: 'component', name: 'Test Payment', side: 'ENGAGE', weight: 5, price: 350, rent: 200, emoji: '\u{1F4B3}', passTest: 'A failed test payment confirms nothing' },

  { index: 30, kind: 'corner', corner: 'tax_audit', name: 'Tax Audit', emoji: '\u{1F9FE}' },

  { index: 31, kind: 'component', name: 'Activity Log', side: 'INSIGHT', weight: 1, price: 150, rent: 60, emoji: '\u{1F4D3}', passTest: 'Shows who did what and when' },
  { index: 32, kind: 'mystery', mystery: 'server_glitch', name: 'Server Glitch', emoji: '\u{1F300}' },
  { index: 33, kind: 'component', name: 'Organiser Dashboard', side: 'INSIGHT', weight: 2, price: 200, rent: 90, emoji: '\u{1F4C8}', passTest: 'Totals match the records' },
  { index: 34, kind: 'component', name: 'Data Export', side: 'INSIGHT', weight: 2, price: 200, rent: 90, emoji: '\u{1F4E4}', passTest: 'The file opens with correct columns' },
  { index: 35, kind: 'mystery', mystery: 'secret_mission', name: 'Secret Mission', emoji: '\u{1F52E}' },
  { index: 36, kind: 'component', name: 'Attendance Reports', side: 'INSIGHT', weight: 3, price: 250, rent: 125, emoji: '\u{1F4CB}', passTest: 'The report changes when attendance changes' },
  { index: 37, kind: 'component', name: 'AI Help Desk', side: 'INSIGHT', weight: 4, price: 300, rent: 160, emoji: '\u{1F916}', passTest: 'The app still works if the AI call fails' },
  { index: 38, kind: 'component', name: 'Event Suggestions', side: 'INSIGHT', weight: 4, price: 300, rent: 160, emoji: '✨', passTest: 'Each suggestion shows a reason' },
  { index: 39, kind: 'component', name: 'Fake Booking Check', side: 'INSIGHT', weight: 5, price: 350, rent: 200, emoji: '\u{1F6A8}', passTest: 'A suspicious repeat booking is flagged' },
];

export const SIDES: readonly Side[] = ['ACCESS', 'CORE', 'ENGAGE', 'INSIGHT'];

/** Every priced tile, in board order. */
export const COMPONENTS: readonly ComponentTile[] = BOARD.filter(
  (t): t is ComponentTile => t.kind === 'component',
);

const byIndex = new Map<TileIndex, Tile>(BOARD.map((t) => [t.index, t]));

export function tileAt(index: TileIndex): Tile {
  const tile = byIndex.get(index);
  if (!tile) throw new Error(`No tile at index ${index}`);
  return tile;
}

export function componentAt(index: TileIndex): ComponentTile | null {
  const tile = byIndex.get(index);
  return tile && tile.kind === 'component' ? tile : null;
}

export function isComponent(index: TileIndex): boolean {
  return componentAt(index) !== null;
}

export function componentsOnSide(side: Side): readonly ComponentTile[] {
  return COMPONENTS.filter((c) => c.side === side);
}

/** Combos: all three components passed and working as one flow. */
export const COMBOS: readonly Combo[] = [
  { id: 'secure_gate', name: 'Secure Gate', components: [1, 6, 31] },
  { id: 'smooth_entry', name: 'Smooth Entry', components: [18, 26, 23] },
  { id: 'data_story', name: 'Data Story', components: [11, 36, 34] },
  { id: 'smart_finder', name: 'Smart Finder', components: [16, 37, 38] },
  { id: 'safe_checkout', name: 'Safe Checkout', components: [18, 29, 39] },
];

/**
 * Screen position of a board index on the 11x11 grid, as 1-based CSS grid lines.
 * Row 1 is the top row; column 1 is the left column.
 */
export function gridPosition(index: TileIndex): { row: number; col: number } {
  const n = GRID_SIZE;
  if (index < 0 || index >= BOARD_SIZE) throw new Error(`Bad tile index ${index}`);
  if (index <= 10) return { row: 1, col: index + 1 };
  if (index <= 19) return { row: index - 10 + 1, col: n };
  if (index <= 30) return { row: n, col: n - (index - 20) };
  return { row: n - (index - 30), col: 1 };
}

/** Sanity checks that run once at import time. */
function validateBoard(): void {
  if (BOARD.length !== BOARD_SIZE) {
    throw new Error(`Board must have ${BOARD_SIZE} tiles, found ${BOARD.length}`);
  }
  BOARD.forEach((tile, i) => {
    if (tile.index !== i) throw new Error(`Tile at position ${i} has index ${tile.index}`);
  });
  for (const side of SIDES) {
    const count = componentsOnSide(side).length;
    if (count !== COMPONENTS_PER_SIDE) {
      throw new Error(`Side ${side} has ${count} components, expected ${COMPONENTS_PER_SIDE}`);
    }
  }
  for (const combo of COMBOS) {
    for (const index of combo.components) {
      if (!isComponent(index)) {
        throw new Error(`Combo ${combo.id} references non-component tile ${index}`);
      }
    }
  }
}

validateBoard();
