import { componentAt } from '../board.js';
import { BANKRUPTCY_PROTECTION_TURNS, DEBT_WINDOW_SECONDS, mortgageReceive } from '../config.js';
import type { Debt, LedgerReason, RoomState, TeamId } from '../types.js';
import type { GameEvent } from './commands.js';
import { credit, grantLicence, ownedBy, property, team } from './state.js';

export type PaymentOutcome =
  | { kind: 'paid'; amount: number }
  | { kind: 'bankrupt'; paid: number; shortfall: number }
  | { kind: 'debt'; amount: number };

/** True when a team still has something it could turn into cash. */
export function canRaiseFunds(state: RoomState, teamId: TeamId): boolean {
  const t = team(state, teamId);
  if (t.cards.length > 0) return true;
  return ownedBy(state, teamId).some((p) => !p.mortgaged);
}

/**
 * Charges a compulsory payment, following section 8:
 * pay in full, go bankrupt with nothing to sell, or open a 60 second debt.
 */
export function charge(
  state: RoomState,
  teamId: TeamId,
  amount: number,
  reason: LedgerReason,
  detail: string,
  now: number,
  creditorId: TeamId | null,
  events: GameEvent[],
): PaymentOutcome {
  if (amount <= 0) return { kind: 'paid', amount: 0 };
  const t = team(state, teamId);

  if (t.cash >= amount) {
    credit(state, teamId, -amount, reason, detail, now);
    events.push({ type: 'CASH_CHANGED', teamId, delta: -amount, reason, detail });
    payCreditor(state, creditorId, amount, reason, detail, now, events);
    return { kind: 'paid', amount };
  }

  if (!canRaiseFunds(state, teamId)) {
    const paid = t.cash;
    if (paid > 0) {
      credit(state, teamId, -paid, reason, `${detail} (all remaining cash)`, now);
      events.push({ type: 'CASH_CHANGED', teamId, delta: -paid, reason, detail });
      payCreditor(state, creditorId, paid, reason, detail, now, events);
    }
    markBankrupt(state, teamId, events);
    return { kind: 'bankrupt', paid, shortfall: amount - paid };
  }

  state.debts[teamId] = {
    teamId,
    creditorId,
    amount,
    deadline: now + DEBT_WINDOW_SECONDS * 1000,
    reason,
  };
  events.push({ type: 'DEBT_OPENED', teamId, amount, creditorId });
  return { kind: 'debt', amount };
}

function payCreditor(
  state: RoomState,
  creditorId: TeamId | null,
  amount: number,
  reason: LedgerReason,
  detail: string,
  now: number,
  events: GameEvent[],
): void {
  if (!creditorId || amount <= 0) return;
  if (!state.teams[creditorId]) return;
  credit(state, creditorId, amount, reason, `received: ${detail}`, now);
  events.push({ type: 'CASH_CHANGED', teamId: creditorId, delta: amount, reason, detail });
}

export function markBankrupt(state: RoomState, teamId: TeamId, events: GameEvent[]): void {
  const t = team(state, teamId);
  if (t.status === 'removed') return;
  t.status = 'bankrupt';
  t.cards = [];
  t.armedDouble = false;
  t.protectedTurns = BANKRUPTCY_PROTECTION_TURNS;
  events.push({ type: 'BANKRUPT', teamId });
}

/** Mortgages a component held by a team, paying out half its price. */
export function mortgage(
  state: RoomState,
  teamId: TeamId,
  index: number,
  now: number,
  events: GameEvent[],
): number {
  const p = property(state, index);
  const c = componentAt(index);
  if (!c) throw new Error(`Tile ${index} cannot be mortgaged`);
  if (p.ownerId !== teamId) throw new Error(`${teamId} does not own ${index}`);
  if (p.mortgaged) throw new Error(`${index} is already mortgaged`);
  p.mortgaged = true;
  const received = mortgageReceive(c.price);
  credit(state, teamId, received, 'mortgage', `mortgaged ${c.name}`, now);
  events.push({ type: 'MORTGAGED', teamId, index, received });
  events.push({ type: 'CASH_CHANGED', teamId, delta: received, reason: 'mortgage', detail: c.name });
  return received;
}

/**
 * Settles an open debt now: auto-mortgage unlocked components, cheapest first
 * (lower board index breaks ties), then pay what is possible.
 */
export function forceSettleDebt(
  state: RoomState,
  teamId: TeamId,
  now: number,
  events: GameEvent[],
): PaymentOutcome {
  const debt = state.debts[teamId];
  if (!debt) return { kind: 'paid', amount: 0 };
  const t = team(state, teamId);

  const sellable = ownedBy(state, teamId)
    .filter((p) => !p.mortgaged && !p.locked)
    .map((p) => ({ p, c: componentAt(p.index)! }))
    .sort((a, b) => a.c.price - b.c.price || a.p.index - b.p.index);

  for (const { p } of sellable) {
    if (t.cash >= debt.amount) break;
    mortgage(state, teamId, p.index, now, events);
  }

  if (t.cash >= debt.amount) {
    return settleDebtFromCash(state, teamId, now, events);
  }

  const paid = t.cash;
  const shortfall = debt.amount - paid;
  if (paid > 0) {
    credit(state, teamId, -paid, 'debt_settlement', 'partial debt payment', now);
    events.push({ type: 'CASH_CHANGED', teamId, delta: -paid, reason: 'debt_settlement', detail: 'partial' });
    payCreditor(state, debt.creditorId, paid, 'debt_settlement', 'partial debt payment', now, events);
  }
  delete state.debts[teamId];
  releaseRentLock(state, debt, false, events);
  events.push({ type: 'DEBT_SETTLED', teamId, paid, shortfall });
  markBankrupt(state, teamId, events);
  return { kind: 'bankrupt', paid, shortfall };
}

/** Pays an open debt in full when the team has the cash. */
export function settleDebtFromCash(
  state: RoomState,
  teamId: TeamId,
  now: number,
  events: GameEvent[],
): PaymentOutcome {
  const debt = state.debts[teamId];
  if (!debt) return { kind: 'paid', amount: 0 };
  const t = team(state, teamId);
  if (t.cash < debt.amount) return { kind: 'debt', amount: debt.amount };

  credit(state, teamId, -debt.amount, 'debt_settlement', 'debt paid', now);
  events.push({
    type: 'CASH_CHANGED',
    teamId,
    delta: -debt.amount,
    reason: 'debt_settlement',
    detail: 'debt paid',
  });
  payCreditor(state, debt.creditorId, debt.amount, 'debt_settlement', 'debt paid', now, events);
  delete state.debts[teamId];
  releaseRentLock(state, debt, true, events);
  events.push({ type: 'DEBT_SETTLED', teamId, paid: debt.amount, shortfall: 0 });
  return { kind: 'paid', amount: debt.amount };
}

/**
 * A rent debt holds the component locked and the visitor's licence pending.
 * Closing the debt always unlocks; only a full payment earns the licence.
 */
function releaseRentLock(
  state: RoomState,
  debt: Debt,
  paidInFull: boolean,
  events: GameEvent[],
): void {
  if (debt.lockedIndex !== undefined) property(state, debt.lockedIndex).locked = false;
  if (paidInFull && debt.licenceIndex !== undefined) {
    grantLicence(state, debt.teamId, debt.licenceIndex);
    events.push({ type: 'LICENCE_GRANTED', teamId: debt.teamId, index: debt.licenceIndex });
  }
}

/** Called after any cash gain: an open debt closes as soon as it can be paid. */
export function autoSettleDebt(
  state: RoomState,
  teamId: TeamId,
  now: number,
  events: GameEvent[],
): void {
  const debt = state.debts[teamId];
  if (!debt) return;
  if (team(state, teamId).cash >= debt.amount) {
    settleDebtFromCash(state, teamId, now, events);
  }
}

/** True while a team may not spend cash. */
export function isInDebt(state: RoomState, teamId: TeamId): boolean {
  return state.debts[teamId] !== undefined;
}
