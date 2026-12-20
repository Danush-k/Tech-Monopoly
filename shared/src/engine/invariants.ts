import { COMPONENTS } from '../board.js';
import { MAX_CARDS_PER_TEAM, UPGRADE_MAX_LEVEL } from '../config.js';
import type { RoomState } from '../types.js';

/**
 * The invariants from the specification. Tests assert these after every
 * accepted command; the server asserts them in development builds.
 */
export interface InvariantOptions {
  /**
   * Re-add the whole ledger and compare it with each balance. Correct but
   * O(ledger x teams), so bulk simulations check it at the end of a game
   * rather than after every command.
   */
  ledger?: boolean;
}

export function checkInvariants(state: RoomState, options: InvariantOptions = {}): string[] {
  const problems: string[] = [];
  const teams = Object.values(state.teams);

  // 1. Cash is a non-negative integer and the ledger adds up to it.
  for (const t of teams) {
    if (!Number.isInteger(t.cash)) problems.push(`${t.id}: cash ${t.cash} is not an integer`);
    if (t.cash < 0) problems.push(`${t.id}: cash ${t.cash} is negative`);
  }
  if (options.ledger !== false) {
    const totals = new Map<string, number>();
    for (const t of teams) totals.set(t.id, state.settings.startingCash);
    for (const entry of state.ledger) {
      const current = totals.get(entry.teamId);
      if (current !== undefined) totals.set(entry.teamId, current + entry.delta);
    }
    for (const t of teams) {
      const fromLedger = totals.get(t.id);
      if (fromLedger !== t.cash) {
        problems.push(`${t.id}: ledger total ${fromLedger} does not match cash ${t.cash}`);
      }
    }
  }

  // 2. At most one owner per component; mortgaged implies owned.
  for (const c of COMPONENTS) {
    const p = state.properties[c.index];
    if (!p) {
      problems.push(`component ${c.index} has no property record`);
      continue;
    }
    if (p.ownerId !== null && !state.teams[p.ownerId]) {
      problems.push(`component ${c.index} is owned by unknown team ${p.ownerId}`);
    }
    if (p.mortgaged && p.ownerId === null) {
      problems.push(`component ${c.index} is mortgaged but unowned`);
    }
  }

  // 3. Cards are capped, except while a discard is pending.
  const discarding = state.turn?.phase === 'CARD_DISCARD' ? state.turn.teamId : null;
  for (const t of teams) {
    const limit = t.id === discarding ? MAX_CARDS_PER_TEAM + 1 : MAX_CARDS_PER_TEAM;
    if (t.cards.length > limit) {
      problems.push(`${t.id} holds ${t.cards.length} cards, limit ${limit}`);
    }
  }

  // 5. One outgoing offer thread and one debt per team, one auction per room.
  const liveStatuses = new Set(['open', 'countered']);
  const outgoing = new Map<string, number>();
  for (const trade of state.trades) {
    if (!liveStatuses.has(trade.status)) continue;
    outgoing.set(trade.fromTeamId, (outgoing.get(trade.fromTeamId) ?? 0) + 1);
  }
  for (const [teamId, count] of outgoing) {
    if (count > 1) problems.push(`${teamId} has ${count} open outgoing offers`);
  }
  for (const [teamId, debt] of Object.entries(state.debts)) {
    if (debt.teamId !== teamId) problems.push(`debt keyed ${teamId} belongs to ${debt.teamId}`);
    if (debt.amount <= 0) problems.push(`${teamId} has a debt of ${debt.amount}`);
  }

  // 6. Reserved auction cash never exceeds the bidder's cash.
  if (state.auction?.highestBidderId) {
    const bidder = state.teams[state.auction.highestBidderId];
    const bid = state.auction.highestBid ?? 0;
    if (!bidder) {
      problems.push(`auction leader ${state.auction.highestBidderId} is not a team`);
    } else if (bid > bidder.cash) {
      problems.push(`auction bid ${bid} exceeds ${bidder.id} cash ${bidder.cash}`);
    }
  }

  // 7. Exactly one active turn while the room is playing.
  if (state.stage === 'PLAY') {
    if (!state.turn) {
      problems.push('room is in PLAY with no active turn');
    } else if (state.teams[state.turn.teamId]?.status === 'removed') {
      problems.push(`active turn belongs to removed team ${state.turn.teamId}`);
    }
  } else if (state.turn && state.stage !== 'CHANGE') {
    problems.push(`room is in ${state.stage} but still has an active turn`);
  }

  // Upgrade tiers: in range, only on owned and unmortgaged tiles, and only at
  // all in a room that plays with upgrades.
  const upgrades = state.settings.upgrades === true;
  for (const c of COMPONENTS) {
    const p = state.properties[c.index];
    if (!p) continue;
    const level = p.level ?? 0;
    if (!Number.isInteger(level) || level < 0 || level > UPGRADE_MAX_LEVEL) {
      problems.push(`tile ${c.index}: level ${level} is outside 0..${UPGRADE_MAX_LEVEL}`);
      continue;
    }
    if (level === 0) continue;
    if (!upgrades) problems.push(`tile ${c.index}: level ${level} but the room has upgrades off`);
    if (p.ownerId === null) problems.push(`tile ${c.index}: level ${level} on an unowned component`);
    if (level > 0 && p.mortgaged) problems.push(`tile ${c.index}: level ${level} on a mortgaged component`);
  }

  // Component holder counts are non-negative integers.
  for (const c of COMPONENTS) {
    const p = state.properties[c.index];
    if (!p) continue;
    const holders = p.holdersUsed ?? 0;
    if (!Number.isInteger(holders) || holders < 0) {
      problems.push(`tile ${c.index}: holdersUsed ${holders} must be a non-negative integer`);
    }
  }

  return problems;
}

export function assertInvariants(state: RoomState, context = '', options: InvariantOptions = {}): void {
  const problems = checkInvariants(state, options);
  if (problems.length > 0) {
    throw new Error(`Invariants broken${context ? ` after ${context}` : ''}:\n- ${problems.join('\n- ')}`);
  }
}
