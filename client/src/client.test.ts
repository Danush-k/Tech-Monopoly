import { describe, expect, it } from 'vitest';
import { BG_THEMES, applyBgTheme, getSavedBgTheme } from './themes.js';
import { getVolume, isSoundEnabled, setSoundEnabled, setVolume } from './sound.js';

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
});
