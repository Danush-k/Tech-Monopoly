import { describe, expect, it } from 'vitest';
import { BG_THEMES, applyBgTheme, getSavedBgTheme } from './themes.js';
import {
  collectEventCues,
  cueForEvent,
  getVolume,
  isSoundEnabled,
  setSoundEnabled,
  setVolume,
} from './sound.js';

describe('client themes & sound helpers', () => {
  it('provides 13 distinct dark board themes with valid hex colors', () => {
    expect(BG_THEMES.length).toBe(13);
    const ids = new Set(BG_THEMES.map((t) => t.id));
    expect(ids.size).toBe(13);
    for (const theme of BG_THEMES) {
      expect(theme.swatch).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.vars.bg).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.vars.centre).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(getSavedBgTheme()).toBe('plum_table');
    expect(() => applyBgTheme('cyber_navy')).not.toThrow();
  });

  it('safely reads and clamps sound settings in non-DOM environments', () => {
    expect(isSoundEnabled()).toBe(true);
    expect(() => setSoundEnabled(false)).not.toThrow();
    expect(getVolume()).toBe(0.7);
    expect(() => setVolume(1.5)).not.toThrow();
  });

  it('routes rent, turn, purchase, and question cues strictly to involved players', () => {
    const rent = { type: 'RENT_PAID' as const, teamId: 'T1', creditorId: 'T2', amount: 120 };
    expect(cueForEvent(rent, 'team', 'T2')).toBe('rentCollected');
    expect(cueForEvent(rent, 'team', 'T1')).toBe('rentPaid');
    expect(cueForEvent(rent, 'team', 'T3')).toBeNull();
    expect(cueForEvent(rent, 'spectator')).toBe('rentPaid');

    const turn = { type: 'TURN_STARTED' as const, teamId: 'T1', round: 1 };
    expect(cueForEvent(turn, 'team', 'T1')).toBe('turnStart');
    expect(cueForEvent(turn, 'team', 'T2')).toBeNull();

    const ans = { type: 'ANSWERED' as const, teamId: 'T1', correct: false };
    expect(cueForEvent(ans, 'team', 'T1')).toBe('wrong');
    expect(cueForEvent(ans, 'team', 'T2')).toBeNull();

    const bought = { type: 'BOUGHT' as const, teamId: 'T1', index: 4, price: 200 };
    expect(cueForEvent(bought, 'team', 'T1')).toBe('purchase');
    expect(cueForEvent(bought, 'team', 'T2')).toBeNull();

    const moved = { type: 'MOVED' as const, teamId: 'T1', from: 38, to: 3, passedStart: true };
    expect(cueForEvent(moved, 'team', 'T1')).toBe('passStart');
    expect(cueForEvent(moved, 'team', 'T2')).toBeNull();
  });

  it('suppresses generic CASH_CHANGED when a richer semantic cue is in the same batch', () => {
    const rentBatch = [
      { type: 'RENT_PAID' as const, teamId: 'T1', creditorId: 'T2', amount: 120 },
      { type: 'CASH_CHANGED' as const, teamId: 'T2', delta: 120, reason: 'rent' as const, detail: 'tile 4' },
    ];
    expect(collectEventCues(rentBatch, 'team', 'T2')).toEqual(['rentCollected']);

    const startBatch = [
      { type: 'MOVED' as const, teamId: 'T1', from: 38, to: 3, passedStart: true },
      { type: 'CASH_CHANGED' as const, teamId: 'T1', delta: 200, reason: 'start_bonus' as const, detail: 'Start' },
    ];
    expect(collectEventCues(startBatch, 'team', 'T1')).toEqual(['passStart']);
  });
});
