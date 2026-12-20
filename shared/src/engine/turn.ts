import { SIDES } from '../board.js';
import {
  LAST_ROUND_START_SECONDS,
  MARKET_SHIFT_HIGH,
  MARKET_SHIFT_LOW,
  MARKET_SHIFT_AFTER_SECONDS,
  TURN_BUDGET_SECONDS,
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

export function isDoubles(dice: [number, number] | null | undefined): boolean {
  return Boolean(dice && dice[0] === dice[1]);
}

/** True when a team rolled doubles and has not yet taken its mandatory bonus roll. */
export function mustRollAgain(
  turn: { phase: TurnPhase; dice: [number, number] | null; bonusRollUsed?: boolean } | null | undefined,
): boolean {
  return Boolean(turn && turn.phase === 'TURN_END' && isDoubles(turn.dice) && !turn.bonusRollUsed);
}

export function setPhase(state: RoomState, phase: TurnPhase, _seconds: number, _now: number): void {
  if (!state.turn) throw new Error('No active turn');
  state.turn.phase = phase;
}

/** A round cap, or null when the play clock alone ends the game. */
export function maxRoundsFor(state: RoomState): number | null {
  return state.settings.maxRounds ?? null;
}

/** A new round only starts within the round cap (if any) and the play clock. */
export function canStartRound(state: RoomState, round: number, now: number): boolean {
  const cap = maxRoundsFor(state);
  if (cap !== null && round > cap) return false;
  return playElapsedMs(state, now) <= LAST_ROUND_START_SECONDS * 1000;
}

/** Once per room, at the first round after half time: one side doubles, one side halves. */
export function applyMarketShift(state: RoomState, now: number, rng: Rng, events: GameEvent[]): void {
  if (state.marketShifted || playElapsedMs(state, now) < MARKET_SHIFT_AFTER_SECONDS * 1000) return;
  const [high, low] = rng.shuffle(SIDES);
  if (!high || !low) return;
  state.market[high] = MARKET_SHIFT_HIGH;
  state.market[low] = MARKET_SHIFT_LOW;
  state.marketShifted = true;
  events.push({ type: 'MARKET_SHIFTED', high, low });
}

/** The team whose turn comes after this one, or null when the round is over. */
export function nextTeamInRound(state: RoomState, afterTeamId: TeamId): TeamId | null {
  const at = state.turnOrder.indexOf(afterTeamId);
  if (at === -1) return activeTeams(state)[0]?.id ?? null;
  for (let i = at + 1; i < state.turnOrder.length; i++) {
    const id = state.turnOrder[i]!;
    if (state.teams[id]?.status !== 'removed') return id;
  }
  return null;
}

export function beginTurn(
  state: RoomState,
  teamId: TeamId,
  round: number,
  now: number,
  events: GameEvent[],
): void {
  // An API Rate Limit card blocks buying on the team's next few turns.
  const team = state.teams[teamId];
  const rateLimited = (team?.rateLimitTurns ?? 0) > 0;
  if (team && rateLimited) team.rateLimitTurns = (team.rateLimitTurns ?? 0) - 1;
  // Bankruptcy protection waives rent for a few turns after going bankrupt.
  const isProtected = (team?.protectedTurns ?? 0) > 0;
  if (team && isProtected) team.protectedTurns = (team.protectedTurns ?? 0) - 1;
  state.turn = {
    round,
    teamId,
    phase: 'ROLL',
    deadline: now + TURN_BUDGET_SECONDS * 1000,
    dice: null,
    rerolled: false,
    resolve: null,
    pendingCard: null,
    ...(rateLimited ? { rateLimited: true } : {}),
    ...(isProtected ? { protected: true } : {}),
  };
  events.push({ type: 'TURN_STARTED', teamId, round });
}
