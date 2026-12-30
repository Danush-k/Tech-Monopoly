import { describe, expect, it } from 'vitest';
import { DEBT_WINDOW_SECONDS, PASS_START_BONUS, PHASE_SECONDS, mortgageReceive } from '../config.js';
import { CORRECT, WRONG, harness } from './testing.js';

/** Lets the clock run until it is the given team's turn to roll. */
function runUntilTurn(h: ReturnType<typeof harness>, teamId: string): void {
  for (let i = 0; i < 60; i++) {
    const turn = h.state.turn;
    if (!turn) throw new Error('Play has ended');
    if (turn.teamId === teamId && turn.phase === 'ROLL') return;
    if (turn.phase === 'ROLL') {
      h.dice(1, 2);
      h.run({ type: 'ROLL', teamId: turn.teamId });
      continue;
    }
    h.advance(PHASE_SECONDS.buyQuestion + 1);
  }
  throw new Error(`Never reached ${teamId}`);
}

function landOn(h: ReturnType<typeof harness>, teamId: string, index: number): void {
  h.state.teams[teamId]!.position = index - 4;
  h.dice(2, 2);
  h.run({ type: 'ROLL', teamId });
}

/** Team A owes rent it cannot pay from cash alone. */
function owingRent(cash: number, extra: { owns?: number[]; cards?: never[] } = {}) {
  const h = harness({ teams: ['A', 'B'] });
  h.state.teams['A']!.cash = cash;
  h.state.ledger.push({
    seq: h.state.ledger.length,
    at: h.now,
    roomId: h.state.id,
    teamId: 'A',
    delta: cash - h.state.settings.startingCash,
    balanceAfter: cash,
    reason: 'host_correction',
    detail: 'test setup',
  });
  for (const index of extra.owns ?? []) h.state.properties[index]!.ownerId = 'A';
  h.state.properties[19]!.ownerId = 'B'; // Offline Check-in, rent 200
  return h;
}

describe('debt', () => {
  it('opens a 60 second debt when cash is short but assets remain', () => {
    const h = owingRent(50, { owns: [11] });
    landOn(h, 'A', 19);
    expect(h.state.debts['A']).toMatchObject({ amount: 200, creditorId: 'B' });
    expect(h.state.turn!.teamId).toBe('B');
  });

  it('bankrupts a team with nothing to sell', () => {
    const h = owingRent(50);
    landOn(h, 'A', 19);
    expect(h.state.debts['A']).toBeUndefined();
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    expect(h.cash('A')).toBe(0);
    expect(h.cash('B')).toBe(h.state.settings.startingCash + 50);
  });

  it('closes a debt as soon as a mortgage covers it', () => {
    const h = owingRent(50, { owns: [9] });
    landOn(h, 'A', 19);
    h.run({ type: 'MORTGAGE', teamId: 'A', index: 9 });
    expect(h.state.debts['A']).toBeUndefined();
    expect(h.cash('A')).toBe(50 + mortgageReceive(350) - 200);
  });

  it('auto-mortgages the cheapest component first at the deadline', () => {
    const h = owingRent(0, { owns: [9, 11] });
    landOn(h, 'A', 19);
    h.advance(DEBT_WINDOW_SECONDS + 1);
    expect(h.state.properties[11]!.mortgaged).toBe(true);
    expect(h.state.properties[9]!.mortgaged).toBe(true);
    expect(h.state.debts['A']).toBeUndefined();
    expect(h.cash('A')).toBe(mortgageReceive(150) + mortgageReceive(350) - 200);
  });

  it('pays what it can and goes bankrupt when mortgages fall short', () => {
    const h = owingRent(0, { owns: [11] });
    landOn(h, 'A', 19);
    h.advance(DEBT_WINDOW_SECONDS + 1);
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    expect(h.cash('A')).toBe(0);
    expect(h.cash('B')).toBe(h.state.settings.startingCash + mortgageReceive(150));
  });

  it('settles the debt when the debtor own turn comes round', () => {
    const h = owingRent(0, { owns: [9] });
    landOn(h, 'A', 19);
    expect(h.state.debts['A']).toBeDefined();
    // B plays a full turn, which brings the turn back to A.
    runUntilTurn(h, 'A');
    expect(h.state.turn!.teamId).toBe('A');
    expect(h.state.debts['A']).toBeUndefined();
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    expect(h.state.properties[9]).toMatchObject({ ownerId: null, mortgaged: false });
  });

  it('blocks spending while a debt is open', () => {
    const h = owingRent(50, { owns: [9] });
    landOn(h, 'A', 19);
    expect(h.tryRun({ type: 'REDEEM', teamId: 'A', index: 9 })).toBe('NOT_YOUR_TURN');
    h.state.turn!.teamId = 'A';
    h.state.turn!.phase = 'TURN_END';
    expect(h.tryRun({ type: 'REDEEM', teamId: 'A', index: 9 })).toBe('IN_DEBT');
  });

  it('settles every debt when PLAY ends', () => {
    const h = owingRent(0, { owns: [9] });
    landOn(h, 'A', 19);
    h.run({ type: 'END_PLAY' });
    expect(h.state.debts['A']).toBeUndefined();
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    expect(h.state.properties[9]).toMatchObject({ ownerId: null, mortgaged: false });
  });
});

describe('bankruptcy', () => {
  it('is a status, not elimination', () => {
    const h = owingRent(50);
    landOn(h, 'A', 19);
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    // B plays, then A takes its turn again and passes Start.
    runUntilTurn(h, 'A');
    expect(h.state.turn!.teamId).toBe('A');
    const beforePass = h.cash('A');
    h.state.teams['A']!.position = 38;
    h.dice(1, 1);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.cash('A')).toBe(beforePass + PASS_START_BONUS);
    expect(h.state.teams['A']!.status).toBe('active');
  });

  it('releases components back to market (preserving trade limit history) and zeroes cash when declared', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.state.properties[9]!.ownerId = 'A';
    h.state.properties[9]!.holdersUsed = 2;
    h.state.properties[9]!.ownerHistory = [{ teamId: 'B', via: 'buy', at: 1 }, { teamId: 'A', via: 'trade', at: 2, fromTeamId: 'B' }];
    h.state.properties[11]!.ownerId = 'A';
    h.state.properties[11]!.holdersUsed = 4; // maxed for 6-team default (n - 2 = 4)
    h.state.teams['A']!.cards = ['shield'];
    h.run({ type: 'DECLARE_BANKRUPTCY', teamId: 'A' });
    expect(h.state.properties[9]).toMatchObject({ ownerId: null, mortgaged: false, locked: false, level: 0, holdersUsed: 2 });
    expect(h.state.properties[9]!.ownerHistory).toHaveLength(2);
    expect(h.state.properties[11]).toMatchObject({ ownerId: null, mortgaged: false, holdersUsed: 4 });
    expect(h.cash('A')).toBe(0);
    expect(h.state.teams['A']!.cards).toEqual([]);
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    // Landing on the released component that hit its holder limit retires/freezes it.
    h.state.turn!.teamId = 'B';
    h.state.turn!.phase = 'ROLL';
    h.state.turn!.bonusRollUsed = true;
    h.state.teams['B']!.position = 7;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'B' });
    expect(h.state.turn!.phase).toBe('TURN_END');
    expect(h.events.some((e) => e.type === 'COMPONENT_RETIRED' && e.index === 11)).toBe(true);
    // Landing on the component with remaining holder slots lets B buy it.
    h.state.turn!.teamId = 'B';
    h.state.turn!.phase = 'ROLL';
    h.state.turn!.bonusRollUsed = true;
    h.state.teams['B']!.position = 5;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'B' });
    expect(h.state.turn!.resolve?.kind).toBe('buy_question');
  });

  it('lets a bankrupt team become active again once it has cash', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.state.properties[11]!.ownerId = 'A';
    h.run({ type: 'DECLARE_BANKRUPTCY', teamId: 'A' });
    expect(h.state.properties[11]!.ownerId).toBeNull();
    h.run({ type: 'HOST_ADJUST_CASH', teamId: 'A', delta: 300, detail: 'sponsorship' });
    expect(h.state.teams['A']!.status).toBe('active');
    landOn(h, 'A', 30); // Tax Audit, costs 100
    expect(h.state.turn!.phase).toBe('TURN_END');
    expect(h.cash('A')).toBe(200);
  });
});

describe('removal by the host', () => {
  it('returns components to the bank and skips the team', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.state.properties[9]!.ownerId = 'B';
    h.state.properties[9]!.mortgaged = true;
    h.state.teams['B']!.cards = ['shield'];
    h.run({ type: 'REMOVE_TEAM', teamId: 'B' });
    expect(h.state.properties[9]).toMatchObject({ ownerId: null, mortgaged: false });
    expect(h.state.teams['B']!.cards).toEqual([]);
    runUntilTurn(h, 'C');
    expect(h.state.turn!.teamId).toBe('C');
  });

  it('ends the turn when the active team is removed', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.run({ type: 'REMOVE_TEAM', teamId: 'A' });
    expect(h.state.turn!.teamId).toBe('B');
  });
});

describe('pause', () => {
  it('freezes every timer and resumes with the time that was left', () => {
    const h = harness();
    const deadline = h.state.turn!.deadline;
    h.run({ type: 'PAUSE' });
    h.now += 30_000;
    expect(h.tryRun({ type: 'ROLL', teamId: 'A' })).toBe('PAUSED');
    h.run({ type: 'RESUME' });
    expect(h.state.turn!.deadline).toBe(deadline + 30_000);
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(4);
  });
});

describe('rejected commands', () => {
  it('leave the state untouched', () => {
    const h = harness();
    expect(h.tryRun({ type: 'BUY', teamId: 'A' })).toBe('WRONG_PHASE');
    expect(h.tryRun({ type: 'ANSWER', teamId: 'A', option: CORRECT })).toBe('WRONG_PHASE');
    expect(h.tryRun({ type: 'MORTGAGE', teamId: 'A', index: 9 })).toBe('NOT_YOURS');
    expect(h.tryRun({ type: 'BID', teamId: 'B', amount: 10 })).toBe('NO_AUCTION');
    void WRONG;
  });
});
