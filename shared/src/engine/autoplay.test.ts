import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadQuestions } from '../questions.js';
import { apply } from './apply.js';
import { checkInvariants } from './invariants.js';
import { createRng } from './rng.js';
import { createRoom } from './state.js';

const bankPath = fileURLToPath(new URL('../../data/questions.json', import.meta.url));
const shipped = loadQuestions(JSON.parse(readFileSync(bankPath, 'utf8')) as unknown).questions;

/**
 * The server's real failure mode: nobody touches anything and every phase
 * resolves by timeout, against the question bank that actually ships.
 */
describe('a room left entirely to its timers', () => {
  it.each([2, 4, 6])('finishes with %i teams and the shipped question bank', (teamCount) => {
    let state = createRoom({ id: 'A', eventId: 'E', name: 'Room A', seed: `auto-${teamCount}`, questions: shipped });
    let now = 1_000_000;

    // One generator for the whole room, exactly as the server drives it.
    const rng = createRng(`auto-${teamCount}`);
    const run = (command: Parameters<typeof apply>[1]): void => {
      const result = apply(state, command, now, rng);
      if (!result.ok) return;
      state = result.state;
      const problems = checkInvariants(state);
      expect(problems).toEqual([]);
    };

    for (let i = 0; i < teamCount; i++) run({ type: 'ADD_TEAM', teamId: `T${i}`, name: `Team ${i}` });
    run({ type: 'START_PLAY' });

    // 250 ms ticks, exactly as the server drives it.
    for (let i = 0; i < 20_000 && state.stage === 'PLAY'; i++) {
      now += 250;
      run({ type: 'TICK' });
    }

    expect(state.stage).toBe('CHANGE');
    expect(state.turn).toBeNull();
  });
});
