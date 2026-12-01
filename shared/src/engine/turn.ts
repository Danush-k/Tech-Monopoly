import { SIDES } from '../board.js';
import {
  LAST_ROUND_START_SECONDS,
  MARKET_SHIFT_HIGH,
  MARKET_SHIFT_LOW,
  MARKET_SHIFT_ROUND,
  MAX_ROUNDS,
  PHASE_SECONDS,
} from '../config.js';
import type { RoomState, TeamId, TurnPhase } from '../types.js';
import type { GameEvent } from './commands.js';
import type { Rng } from './rng.js';
import { activeTeams } from './state.js';

/** Milliseconds of play time that have actually elapsed, excluding pauses. */
export function playElapsedMs(state: RoomState, now: number): number {
  if (state.playStartedAt === null) return 0;
  const pausedNow = state.paused && state.pausedAt !== null ? now - state.pausedAt : 0;
  return Math.max(0, now - state.playStartedAt - state.pausedMs - pausedNow);
}

export function setPhase(state: RoomState, phase: TurnPhase, seconds: number, now: number): void {
  if (!state.turn) throw new Error('No active turn');
  state.turn.phase = phase;
  state.turn.deadline = now + seconds * 1000;
}

/** A new round only starts within the round cap and the play clock. */
export function canStartRound(state: RoomState, round: number, now: number): boolean {
  if (round > MAX_ROUNDS) return false;
  return playElapsedMs(state, now) <= LAST_ROUND_START_SECONDS * 1000;
}

/** Once per room, at the start of round 7: one side doubles, one side halves. */
export function applyMarketShift(state: RoomState, round: number, rng: Rng, events: GameEvent[]): void {
  if (state.marketShifted || round !== MARKET_SHIFT_ROUND) return;
  const [high, low] = rng.shuffle(SIDES);
  if (!high || !low) return;
  state.market[high] = MARKET_SHIFT_HIGH;
  state.market[low] = MARKET_SHIFT_LOW;
  state.marketShifted = true;
  events.push({ type: 'MARKET_SHIFTED', high, low });
}

/** The team whose turn comes after this one, or null when the round is over. */
export function nextTeamInRound(state: RoomState, afterTeamId: TeamId): TeamId | null {
  const order = activeTeams(state).map((t) => t.id);
  const at = order.indexOf(afterTeamId);
  if (at === -1) {
    // The current team was removed mid-turn: fall back to the first team left.
    return order[0] ?? null;
  }
  return order[at + 1] ?? null;
}

export function beginTurn(
  state: RoomState,
  teamId: TeamId,
  round: number,
  now: number,
  events: GameEvent[],
): void {
  state.turn = {
    round,
    teamId,
    phase: 'ROLL',
    deadline: now + PHASE_SECONDS.roll * 1000,
    dice: null,
    rerolled: false,
    resolve: null,
    pendingCard: null,
  };
  events.push({ type: 'TURN_STARTED', teamId, round });
}
