import { componentAt } from '../board.js';
import {
  TRADE_CARD_VALUE,
  TRADE_MAX_RATIO,
  TRADE_MIN_RATIO,
  TRADE_NOTE_MAX_LENGTH,
} from '../config.js';
import type { PowerCard, RoomState, TeamId, TradeSide } from '../types.js';
import type { GameEvent } from './commands.js';
import { MAX_CARDS_PER_TEAM } from '../config.js';
import {
  availableCash,
  componentHoldersUsed,
  componentLevel,
  credit,
  isComponentTradeLocked,
  maxHoldersFor,
  property,
  recordComponentHolder,
  setOwner,
  team,
  upgradesOn,
} from './state.js';

export function emptySide(): TradeSide {
  return { cash: 0, components: [], cards: [] };
}

function itemsValue(side: TradeSide): number {
  const components = side.components.reduce((sum, i) => sum + (componentAt(i)?.price ?? 0), 0);
  return components + side.cards.length * TRADE_CARD_VALUE;
}

function hasItems(side: TradeSide): boolean {
  return side.components.length > 0 || side.cards.length > 0;
}

function isEmpty(side: TradeSide): boolean {
  return !hasItems(side) && side.cash <= 0;
}

/**
 * Checks every rule from section 9. Returns null when the offer is valid,
 * otherwise a message the client can show.
 * Run when the offer is sent and again, atomically, when it is accepted.
 */
export function validateTrade(
  state: RoomState,
  fromTeamId: TeamId,
  toTeamId: TeamId,
  from: TradeSide,
  to: TradeSide,
  note = '',
): string | null {
  if (fromTeamId === toTeamId) return 'A team cannot trade with itself';
  if (!state.teams[fromTeamId] || !state.teams[toTeamId]) return 'Unknown team';
  if (state.teams[fromTeamId]?.status === 'removed' || state.teams[toTeamId]?.status === 'removed') {
    return 'That team is no longer in the room';
  }
  if (note.length > TRADE_NOTE_MAX_LENGTH) {
    return `A note may be at most ${TRADE_NOTE_MAX_LENGTH} characters`;
  }

  for (const side of [from, to]) {
    if (!Number.isInteger(side.cash) || side.cash < 0) return 'Cash must be a whole number of credits';
    if (new Set(side.components).size !== side.components.length) {
      return 'The same component is listed twice';
    }
  }

  if (!hasItems(from) && !hasItems(to)) {
    return 'A trade must include at least one component or card';
  }
  if (from.cash > 0 && to.cash > 0) return 'Only one side may offer cash';
  if (isEmpty(from) || isEmpty(to)) return 'Both sides must give something';

  const checkOwnership = (teamId: TeamId, side: TradeSide): string | null => {
    const t = team(state, teamId);
    for (const index of side.components) {
      const c = componentAt(index);
      if (!c) return `Tile ${index} is not a component`;
      const p = property(state, index);
      if (p.ownerId !== teamId) return `${t.name} no longer owns ${c.name}`;
      if (p.locked) return `${c.name} is locked while rent is being resolved`;
      if (isComponentTradeLocked(state, index)) {
        return `${c.name} has reached its limit (${componentHoldersUsed(state, index)}/${maxHoldersFor(state)} holders) and cannot be traded again`;
      }
      // A tier is an investment in a tile, not a thing that changes hands:
      // the owner takes it back to Base (for half) before the tile can move.
      if (upgradesOn(state) && componentLevel(state, index) > 0) {
        return `${c.name} must be taken back to Base before it can be traded`;
      }
    }
    const hand = [...t.cards];
    for (const card of side.cards) {
      const at = hand.indexOf(card);
      if (at === -1) return `${t.name} does not hold a ${card} card`;
      hand.splice(at, 1);
    }
    if (side.cash > availableCash(state, teamId)) return `${t.name} does not have ${side.cash} credits free`;
    return null;
  };

  const fromProblem = checkOwnership(fromTeamId, from);
  if (fromProblem) return fromProblem;
  const toProblem = checkOwnership(toTeamId, to);
  if (toProblem) return toProblem;

  // Both teams must end within the card limit.
  const fromCards = team(state, fromTeamId).cards.length - from.cards.length + to.cards.length;
  const toCards = team(state, toTeamId).cards.length - to.cards.length + from.cards.length;
  if (fromCards > MAX_CARDS_PER_TEAM || toCards > MAX_CARDS_PER_TEAM) {
    return `A team may hold at most ${MAX_CARDS_PER_TEAM} power cards`;
  }

  return valueProblem(from, to);
}

/** The fairness band from section 9. */
export function valueProblem(from: TradeSide, to: TradeSide): string | null {
  const fromItems = itemsValue(from);
  const toItems = itemsValue(to);

  const cashOnly = (side: TradeSide): boolean => !hasItems(side) && side.cash > 0;

  if (cashOnly(from) || cashOnly(to)) {
    const cash = cashOnly(from) ? from.cash : to.cash;
    const value = cashOnly(from) ? toItems : fromItems;
    const low = TRADE_MIN_RATIO * value;
    const high = TRADE_MAX_RATIO * value;
    if (cash < low || cash > high) {
      return `Cash must be between ${Math.ceil(low)} and ${Math.floor(high)} for items worth ${value}`;
    }
    return null;
  }

  const fromTotal = fromItems + from.cash;
  const toTotal = toItems + to.cash;
  const larger = Math.max(fromTotal, toTotal);
  const smaller = Math.min(fromTotal, toTotal);
  if (larger > TRADE_MAX_RATIO * smaller) {
    return `One side is worth ${larger} against ${smaller}, beyond the ${TRADE_MAX_RATIO}x limit`;
  }
  return null;
}

/** True when a team has sent any work for a component. */
export function hasSubmittedWork(state: RoomState, teamId: TeamId, index: number): boolean {
  const submission = state.submissions[`${teamId}:${index}`];
  return submission !== undefined && submission.status !== 'NOT_STARTED';
}

/**
 * Moves everything across. The caller must have re-validated first.
 * Code and marks never move.
 */
export function executeTrade(
  state: RoomState,
  fromTeamId: TeamId,
  toTeamId: TeamId,
  from: TradeSide,
  to: TradeSide,
  now: number,
  events: GameEvent[],
): void {
  moveComponents(state, fromTeamId, toTeamId, from.components, now, events);
  moveComponents(state, toTeamId, fromTeamId, to.components, now, events);
  moveCards(state, fromTeamId, toTeamId, from.cards);
  moveCards(state, toTeamId, fromTeamId, to.cards);

  if (from.cash > 0) {
    credit(state, fromTeamId, -from.cash, 'trade', `paid ${toTeamId}`, now);
    credit(state, toTeamId, from.cash, 'trade', `received from ${fromTeamId}`, now);
    events.push({ type: 'CASH_CHANGED', teamId: fromTeamId, delta: -from.cash, reason: 'trade', detail: 'trade' });
    events.push({ type: 'CASH_CHANGED', teamId: toTeamId, delta: from.cash, reason: 'trade', detail: 'trade' });
  }
  if (to.cash > 0) {
    credit(state, toTeamId, -to.cash, 'trade', `paid ${fromTeamId}`, now);
    credit(state, fromTeamId, to.cash, 'trade', `received from ${toTeamId}`, now);
    events.push({ type: 'CASH_CHANGED', teamId: toTeamId, delta: -to.cash, reason: 'trade', detail: 'trade' });
    events.push({ type: 'CASH_CHANGED', teamId: fromTeamId, delta: to.cash, reason: 'trade', detail: 'trade' });
  }

  team(state, fromTeamId).tradesCompleted += 1;
  team(state, toTeamId).tradesCompleted += 1;
}

function moveComponents(
  state: RoomState,
  sellerId: TeamId,
  buyerId: TeamId,
  components: number[],
  now: number,
  _events: GameEvent[],
): void {
  for (const index of components) {
    setOwner(state, index, buyerId);
    recordComponentHolder(state, index, buyerId, 'trade', now, sellerId);
  }
}

function moveCards(state: RoomState, fromId: TeamId, toId: TeamId, cards: PowerCard[]): void {
  const giver = team(state, fromId);
  const taker = team(state, toId);
  for (const card of cards) {
    const at = giver.cards.indexOf(card);
    if (at === -1) throw new Error(`${fromId} does not hold ${card}`);
    giver.cards.splice(at, 1);
    taker.cards.push(card);
  }
}
