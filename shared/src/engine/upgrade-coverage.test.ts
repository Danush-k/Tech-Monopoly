import { describe, expect, it } from 'vitest';
import { COMPONENTS } from '../board.js';
import { simulate } from './simulation.js';

/**
 * A guard on the fuzzer itself. The seeded simulation runs half its games with
 * upgrades on; if the command generator ever stopped reaching the mode, that
 * run would keep passing while testing nothing. These two checks fail loudly
 * in that case.
 */
describe('upgrade coverage in the simulation', () => {
  it('builds and sells tiers across many seeded games', () => {
    let gamesWithTiers = 0;
    let peakLevel = 0;
    let tilesUpgraded = 0;

    for (let i = 0; i < 20; i++) {
      const result = simulate(`probe-${i}`, 4, { upgrades: true, deepLedger: false });
      let seen = 0;
      for (const c of COMPONENTS) {
        const level = result.state.properties[c.index]?.level ?? 0;
        if (level > 0) {
          seen++;
          peakLevel = Math.max(peakLevel, level);
        }
      }
      tilesUpgraded += seen;
      if (seen > 0) gamesWithTiers++;
    }

    // Not a threshold for its own sake: if these were zero the 1000-game run
    // would be passing without ever touching the mode.
    expect(gamesWithTiers).toBeGreaterThan(0);
    expect(tilesUpgraded).toBeGreaterThan(0);
    expect(peakLevel).toBe(3);
    console.log(`games with standing tiers: ${gamesWithTiers}/20, tiles upgraded: ${tilesUpgraded}, peak tier: ${peakLevel}`);
  }, 120_000);

  it('leaves no tier standing in a game played without upgrades', () => {
    for (let i = 0; i < 10; i++) {
      const result = simulate(`off-${i}`, 4, { upgrades: false, deepLedger: false });
      for (const c of COMPONENTS) {
        expect(result.state.properties[c.index]?.level ?? 0).toBe(0);
      }
    }
  }, 120_000);
});
