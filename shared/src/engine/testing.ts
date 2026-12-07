/**
 * Test support: a scriptable random generator and a room builder.
 * Shipped with the engine so the simulation harness and the server's
 * development tools can replay exact scenarios.
 */
import { MOVE_ALLOWANCE_BASE_MS, MOVE_ALLOWANCE_PER_SQUARE_MS } from '../config.js';
import { COMPONENTS } from '../board.js';
import { loadQuestions } from '../questions.js';
import type { Question, RoomState, TeamId } from '../types.js';
import { apply } from './apply.js';
import type { Command, GameEvent } from './commands.js';
import { assertInvariants } from './invariants.js';
import { createRng, type Rng } from './rng.js';
import { createRoom } from './state.js';

export interface ScriptedRng extends Rng {
  /** Values the next int() calls will return, in order. */
  queueInt(...values: number[]): void;
  /** Indices the next pick() calls will choose, in order. */
  queuePick(...indices: number[]): void;
  /** When true, shuffle() returns the list unchanged. */
  identityShuffle: boolean;
}

export function scriptedRng(seed = 'test', options: { identityShuffle?: boolean } = {}): ScriptedRng {
  const base = createRng(seed);
  const ints: number[] = [];
  const picks: number[] = [];
  let identityShuffle = options.identityShuffle ?? true;

  const rng: ScriptedRng = {
    get seed() {
      return base.seed;
    },
    get calls() {
      return base.calls;
    },
    get identityShuffle() {
      return identityShuffle;
    },
    set identityShuffle(value: boolean) {
      identityShuffle = value;
    },
    next: () => base.next(),
    int(min, max) {
      const queued = ints.shift();
      if (queued === undefined) return base.int(min, max);
      return Math.min(max, Math.max(min, queued));
    },
    pick<T>(items: readonly T[]): T | undefined {
      const queued = picks.shift();
      if (queued === undefined) return base.pick(items);
      return items[queued];
    },
    shuffle<T>(items: readonly T[]): T[] {
      return identityShuffle ? [...items] : base.shuffle(items);
    },
    queueInt(...values: number[]) {
      ints.push(...values);
    },
    queuePick(...indices: number[]) {
      picks.push(...indices);
    },
  };
  return rng;
}

export interface Harness {
  state: RoomState;
  rng: ScriptedRng;
  now: number;
  events: GameEvent[];
  /** Runs a command and throws if it is rejected. */
  run(command: Command): GameEvent[];
  /** Runs a command and returns the error code, or null if it succeeded. */
  tryRun(command: Command): string | null;
  /** Moves the clock forward and ticks. */
  advance(seconds: number): GameEvent[];
  /** Queues the next dice roll. */
  dice(a: number, b: number): void;
  cash(teamId: TeamId): number;
}

export function buildQuestions(): Question[] {
  // A dense bank so no pool ever runs dry inside a test.
  const questions: Question[] = [];
  for (const { index } of COMPONENTS) {
    for (let n = 0; n < 4; n++) {
      questions.push({
        id: `buy-${index}-${n}`,
        type: 'buy',
        componentIndex: index,
        room: 'any',
        text: `Buy question ${index}.${n}`,
        options: ['right', 'wrong a', 'wrong b', 'wrong c'],
        answer: 0,
      });
    }
  }
  for (const type of ['bug', 'security', 'hackathon'] as const) {
    for (let n = 0; n < 12; n++) {
      questions.push({
        id: `${type}-${n}`,
        type,
        room: 'any',
        text: `${type} question ${n}`,
        options: ['right', 'wrong a', 'wrong b', 'wrong c'],
        answer: 0,
      });
    }
  }
  const result = loadQuestions(questions);
  if (result.errors.length > 0) throw new Error(result.errors.join('; '));
  return result.questions;
}

/** The option position that is correct, given an identity shuffle. */
export const CORRECT = 0;
export const WRONG = 1;

export function harness(
  options: { teams?: string[]; seed?: string; start?: boolean; startingCash?: number } = {},
): Harness {
  const teams = options.teams ?? ['A', 'B'];
  const rng = scriptedRng(options.seed ?? 'test');
  const state = createRoom({
    id: 'R1',
    eventId: 'E1',
    name: 'Room 1',
    seed: options.seed ?? 'test',
    questions: buildQuestions(),
    ...(options.startingCash !== undefined ? { settings: { startingCash: options.startingCash } } : {}),
  });

  const h: Harness = {
    state,
    rng,
    now: 1_000_000,
    events: [],
    run(command: Command): GameEvent[] {
      const result = apply(h.state, command, h.now, rng);
      if (!result.ok) throw new Error(`${command.type} rejected: ${result.error.code} ${result.error.message}`);
      h.state = result.state;
      h.events.push(...result.events);
      assertInvariants(h.state, command.type);
      return result.events;
    },
    tryRun(command: Command): string | null {
      const before = JSON.stringify(h.state);
      const result = apply(h.state, command, h.now, rng);
      if (!result.ok) {
        // A rejected command must change nothing.
        if (JSON.stringify(h.state) !== before) throw new Error('A rejected command changed the state');
        return result.error.code;
      }
      h.state = result.state;
      h.events.push(...result.events);
      assertInvariants(h.state, command.type);
      return null;
    },
    advance(seconds: number): GameEvent[] {
      h.now += seconds * 1000;
      return h.run({ type: 'TICK' });
    },
    dice(a: number, b: number): void {
      rng.queueInt(a, b);
    },
    cash(teamId: TeamId): number {
      return h.state.teams[teamId]?.cash ?? 0;
    },
  };

  for (const id of teams) h.run({ type: 'ADD_TEAM', teamId: id, name: `Team ${id}` });
  if (options.start !== false) h.run({ type: 'START_PLAY' });
  return h;
}

/**
 * The most extra time a roll can add to the choice it opens (double six):
 * tests that wait out a timeout after a roll add this.
 */
export const MAX_MOVE_ALLOWANCE_SECONDS =
  (MOVE_ALLOWANCE_BASE_MS + 12 * MOVE_ALLOWANCE_PER_SQUARE_MS) / 1000;
