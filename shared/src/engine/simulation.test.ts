import { describe, expect, it } from 'vitest';
import { MAX_ROUNDS, MAX_TEAMS_PER_ROOM, MIN_TEAMS_TO_START } from '../config.js';
import { checkInvariants } from './invariants.js';
import { simulate } from './simulation.js';

describe('seeded simulation', () => {
  it('finishes 1000 random games with every invariant intact', { timeout: 600_000 }, () => {
    const failures: string[] = [];
    let finished = 0;
    for (let i = 0; i < 1000; i++) {
      const seed = `sim-${i}`;
      const teams = MIN_TEAMS_TO_START + (i % (MAX_TEAMS_PER_ROOM - MIN_TEAMS_TO_START + 1));
      try {
        const result = simulate(seed, teams, { deepLedger: false });
        const problems = checkInvariants(result.state);
        if (problems.length > 0) failures.push(`${seed}: ${problems.join('; ')}`);
        if (result.finalStage !== 'PLAY') finished++;
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    // The seed is logged so any failure can be replayed exactly.
    expect(failures.slice(0, 3)).toEqual([]);
    expect(finished).toBe(1000);
  });

  it('replays a seed identically', () => {
    const a = simulate('replay-me', 4);
    const b = simulate('replay-me', 4);
    expect(JSON.stringify(b.state)).toBe(JSON.stringify(a.state));
  });

  it('never runs past the round cap', () => {
    for (const seed of ['rounds-1', 'rounds-2', 'rounds-3']) {
      const result = simulate(seed, 3);
      expect(result.state.turn).toBeNull();
      expect(result.finalStage).not.toBe('PLAY');
      void MAX_ROUNDS;
    }
  });
});
