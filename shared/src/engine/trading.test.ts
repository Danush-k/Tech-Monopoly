import { describe, expect, it } from 'vitest';
import { DEBT_WINDOW_SECONDS, TRADE_OFFER_SECONDS } from '../config.js';
import type { TradeSide } from '../types.js';
import { CORRECT, harness } from './testing.js';

const side = (s: Partial<TradeSide> = {}): TradeSide => ({
  cash: 0,
  components: [],
  cards: [],
  ...s,
});

function twoTeams() {
  const h = harness({ teams: ['A', 'B'] });
  h.state.properties[9]!.ownerId = 'A'; // price 350
  h.state.properties[11]!.ownerId = 'B'; // price 150
  h.state.properties[13]!.ownerId = 'B'; // price 200
  return h;
}

describe('trade validity', () => {
  it('accepts a fair component swap', () => {
    const h = twoTeams();
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ components: [11, 13] }),
      }),
    ).toBeNull();
  });

  it('rejects an offer with no component or card', () => {
    const h = twoTeams();
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ cash: 100 }),
        to: side({ cash: 100 }),
      }),
    ).toBe('TRADE_INVALID');
  });

  it('rejects cash on both sides', () => {
    const h = twoTeams();
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9], cash: 50 }),
        to: side({ components: [11, 13], cash: 50 }),
      }),
    ).toBe('TRADE_INVALID');
  });

  it('rejects an empty side', () => {
    const h = twoTeams();
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side(),
      }),
    ).toBe('TRADE_INVALID');
  });

  it.each([
    ['at the 50% floor', 175, null],
    ['just below the floor', 174, 'TRADE_INVALID'],
    ['at the 150% ceiling', 525, null],
    ['just above the ceiling', 526, 'TRADE_INVALID'],
  ])('cash for one component %s', (_label, cash, expected) => {
    const h = twoTeams();
    h.state.teams['B']!.cash = 2000;
    h.state.ledger.push({
      seq: 0, at: h.now, roomId: 'R1', teamId: 'B', delta: 1000, balanceAfter: 2000,
      reason: 'host_correction', detail: 'test',
    });
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ cash }),
      }),
    ).toBe(expected);
  });

  it('rejects a lopsided items-for-items trade', () => {
    const h = twoTeams();
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ components: [11] }),
      }),
    ).toBe('TRADE_INVALID');
  });

  it('values a power card at 100 credits', () => {
    const h = twoTeams();
    h.state.teams['A']!.cards = ['shield'];
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ cards: ['shield'] }),
        to: side({ components: [11] }),
      }),
    ).toBeNull();
  });

  it('allows trading a mortgaged component and rejects a locked component', () => {
    const h = twoTeams();
    h.state.properties[9]!.mortgaged = true;
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ components: [11, 13] }),
      }),
    ).toBeNull();
    const h2 = twoTeams();
    h2.state.properties[9]!.locked = true;
    expect(
      h2.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ components: [11, 13] }),
      }),
    ).toBe('TRADE_INVALID');
  });

  it('rejects a trade that would push a team over the card limit', () => {
    const h = twoTeams();
    h.state.teams['A']!.cards = ['shield', 'hint'];
    h.state.teams['B']!.cards = ['jail_pass', 'reroll'];
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ components: [11], cards: ['jail_pass', 'reroll'] }),
      }),
    ).toBe('TRADE_INVALID');
  });

  it('allows only one open outgoing offer per team', () => {
    const h = twoTeams();
    h.run({
      type: 'SEND_TRADE',
      teamId: 'A',
      toTeamId: 'B',
      from: side({ components: [9] }),
      to: side({ components: [11, 13] }),
    });
    expect(
      h.tryRun({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ components: [11, 13] }),
      }),
    ).toBe('TRADE_SLOT_TAKEN');
  });
});

describe('trade lifecycle', () => {
  function openOffer() {
    const h = twoTeams();
    h.run({
      type: 'SEND_TRADE',
      teamId: 'A',
      toTeamId: 'B',
      from: side({ components: [9] }),
      to: side({ components: [11, 13] }),
    });
    const threadId = h.state.trades[0]!.id;
    return { h, threadId };
  }

  it('moves ownership on acceptance', () => {
    const { h, threadId } = openOffer();
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId });
    expect(h.state.properties[9]!.ownerId).toBe('B');
    expect(h.state.properties[11]!.ownerId).toBe('A');
    expect(h.state.properties[13]!.ownerId).toBe('A');
    expect(h.state.teams['A']!.tradesCompleted).toBe(1);
  });

  it('moves cash and cards', () => {
    const h = twoTeams();
    h.state.teams['A']!.cards = ['shield'];
    h.run({
      type: 'SEND_TRADE',
      teamId: 'A',
      toTeamId: 'B',
      from: side({ cards: ['shield'] }),
      to: side({ cash: 120 }),
    });
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId: h.state.trades[0]!.id });
    expect(h.state.teams['B']!.cards).toEqual(['shield']);
    expect(h.cash('A')).toBe(1120);
    expect(h.cash('B')).toBe(880);
  });

  it('allows back-and-forth counters, flipping the responder each time', () => {
    const { h, threadId } = openOffer();
    h.run({
      type: 'COUNTER_TRADE',
      teamId: 'B',
      threadId,
      from: side({ components: [9] }),
      to: side({ components: [11, 13] }),
    });
    expect(h.state.trades[0]!.status).toBe('countered');
    expect(h.state.trades[0]!.counters).toBe(1);
    expect(
      h.tryRun({
        type: 'COUNTER_TRADE',
        teamId: 'B',
        threadId,
        from: side({ components: [9] }),
        to: side({ components: [11, 13] }),
      }),
    ).toBe('NOT_YOURS');
    expect(h.tryRun({ type: 'ACCEPT_TRADE', teamId: 'B', threadId })).toBe('NOT_YOURS');
    // A can counter back, flipping the responder to B again.
    h.run({
      type: 'COUNTER_TRADE',
      teamId: 'A',
      threadId,
      from: side({ components: [9] }),
      to: side({ components: [11, 13], cash: 50 }),
    });
    expect(h.state.trades[0]!.counters).toBe(2);
    expect(h.tryRun({ type: 'ACCEPT_TRADE', teamId: 'A', threadId })).toBe('NOT_YOURS');
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId });
    expect(h.state.properties[9]!.ownerId).toBe('B');
  });

  it('stays open past 60 seconds until cancelled or accepted', () => {
    const { h, threadId } = openOffer();
    h.advance(TRADE_OFFER_SECONDS + 1);
    expect(h.state.trades[0]!.status).toBe('open');
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId });
    expect(h.state.trades[0]!.status).toBe('accepted');
  });

  it('cancels open trades whose property is sold in another trade', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.state.properties[9]!.ownerId = 'A';
    h.state.properties[11]!.ownerId = 'B';
    h.run({
      type: 'SEND_TRADE',
      teamId: 'A',
      toTeamId: 'B',
      from: side({ components: [9] }),
      to: side({ components: [11], cash: 200 }),
    });
    h.run({
      type: 'SEND_TRADE',
      teamId: 'C',
      toTeamId: 'A',
      from: side({ cash: 350 }),
      to: side({ components: [9] }),
    });
    const firstId = h.state.trades[0]!.id;
    const secondId = h.state.trades[1]!.id;
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId: firstId });
    expect(h.state.trades.find((t) => t.id === firstId)!.status).toBe('accepted');
    expect(h.state.trades.find((t) => t.id === secondId)!.status).toBe('cancelled');
  });

  it('lets the sender cancel before acceptance', () => {
    const { h, threadId } = openOffer();
    h.run({ type: 'CANCEL_TRADE', teamId: 'A', threadId });
    expect(h.state.trades[0]!.status).toBe('cancelled');
  });

  it('cancels on a failed re-check when ownership has changed', () => {
    const { h, threadId } = openOffer();
    h.state.properties[9]!.ownerId = 'B';
    expect(h.tryRun({ type: 'ACCEPT_TRADE', teamId: 'B', threadId })).toBeNull();
    expect(h.state.trades[0]!.status).toBe('cancelled');
    const cancelled = h.events.filter((e) => e.type === 'TRADE_CANCELLED');
    expect(cancelled.at(-1)).toMatchObject({ threadId });
  });

  it('refuses a second acceptance of the same thread', () => {
    const { h, threadId } = openOffer();
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId });
    expect(h.tryRun({ type: 'ACCEPT_TRADE', teamId: 'B', threadId })).toBe('TRADE_NOT_FOUND');
  });
});

describe('emergency broadcast', () => {
  function debtor() {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.state.properties[9]!.ownerId = 'A';
    h.state.properties[19]!.ownerId = 'B'; // rent 200
    h.state.teams['A']!.cash = 0;
    h.state.ledger.push({
      seq: 0, at: h.now, roomId: 'R1', teamId: 'A', delta: -1000, balanceAfter: 0,
      reason: 'host_correction', detail: 'test',
    });
    h.state.teams['A']!.position = 15;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    return h;
  }

  it('is only open to a team in debt', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.state.properties[9]!.ownerId = 'A';
    expect(
      h.tryRun({ type: 'BROADCAST_OFFER', teamId: 'A', items: side({ components: [9] }), askingCash: 300 }),
    ).toBe('NO_DEBT');
  });

  it('settles with the response the debtor picks', () => {
    const h = debtor();
    expect(h.state.debts['A']).toBeDefined();
    h.run({ type: 'BROADCAST_OFFER', teamId: 'A', items: side({ components: [9] }), askingCash: 300 });
    const threadId = h.state.trades[0]!.id;
    h.run({ type: 'BROADCAST_RESPOND', teamId: 'B', threadId, cash: 250, accepted: false });
    h.run({ type: 'BROADCAST_RESPOND', teamId: 'C', threadId, cash: 300, accepted: true });
    h.run({ type: 'BROADCAST_PICK', teamId: 'A', threadId, responderId: 'C' });
    expect(h.state.properties[9]!.ownerId).toBe('C');
    expect(h.state.debts['A']).toBeUndefined();
  });

  it('takes the highest response when the debt window closes', () => {
    const h = debtor();
    h.run({ type: 'BROADCAST_OFFER', teamId: 'A', items: side({ components: [9] }), askingCash: 300 });
    const threadId = h.state.trades[0]!.id;
    h.run({ type: 'BROADCAST_RESPOND', teamId: 'B', threadId, cash: 250, accepted: false });
    h.run({ type: 'BROADCAST_RESPOND', teamId: 'C', threadId, cash: 400, accepted: false });
    h.advance(DEBT_WINDOW_SECONDS + 1);
    expect(h.state.properties[9]!.ownerId).toBe('C');
    expect(h.state.debts['A']).toBeUndefined();
  });

  it('allows one response per team', () => {
    const h = debtor();
    h.run({ type: 'BROADCAST_OFFER', teamId: 'A', items: side({ components: [9] }), askingCash: 300 });
    const threadId = h.state.trades[0]!.id;
    h.run({ type: 'BROADCAST_RESPOND', teamId: 'B', threadId, cash: 250, accepted: false });
    expect(
      h.tryRun({ type: 'BROADCAST_RESPOND', teamId: 'B', threadId, cash: 300, accepted: false }),
    ).toBe('ALREADY_RESPONDED');
  });

  it('falls back to auto-mortgage and releases component on bankruptcy when nobody responds', () => {
    const h = debtor();
    h.run({ type: 'BROADCAST_OFFER', teamId: 'A', items: side({ components: [9] }), askingCash: 300 });
    h.advance(DEBT_WINDOW_SECONDS + 1);
    expect(h.state.trades[0]!.status).toBe('expired');
    expect(h.state.teams['A']!.status).toBe('bankrupt');
    expect(h.state.properties[9]).toMatchObject({ ownerId: null, mortgaged: false });
  });
});

describe('component holder and trade limit', () => {
  it('counts initial buy as 1 holder and allows 3 trades with 6 maxTeams (n - 2 = 4 holders)', () => {
    const h = harness({ teams: ['A', 'B', 'C', 'D', 'E', 'F'] });
    // Buy tile 1 (price 150) as A -> holdersUsed = 1
    h.state.teams['A']!.position = 39;
    h.dice(1, 1);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(1);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'BUY', teamId: 'A' });
    expect(h.state.properties[1]!.ownerId).toBe('A');
    expect(h.state.properties[1]!.holdersUsed).toBe(1);

    // Trade 1: A -> B (holdersUsed = 2)
    h.run({ type: 'SEND_TRADE', teamId: 'A', toTeamId: 'B', from: side({ components: [1] }), to: side({ cash: 150 }) });
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId: h.state.trades.at(-1)!.id });
    expect(h.state.properties[1]!.ownerId).toBe('B');
    expect(h.state.properties[1]!.holdersUsed).toBe(2);

    // Trade 2: B -> A counts as a 2nd trade (holdersUsed = 3)
    h.run({ type: 'SEND_TRADE', teamId: 'B', toTeamId: 'A', from: side({ components: [1] }), to: side({ cash: 150 }) });
    h.run({ type: 'ACCEPT_TRADE', teamId: 'A', threadId: h.state.trades.at(-1)!.id });
    expect(h.state.properties[1]!.ownerId).toBe('A');
    expect(h.state.properties[1]!.holdersUsed).toBe(3);

    // Trade 3: A -> C reaches the limit (holdersUsed = 4)
    h.run({ type: 'SEND_TRADE', teamId: 'A', toTeamId: 'C', from: side({ components: [1] }), to: side({ cash: 150 }) });
    h.run({ type: 'ACCEPT_TRADE', teamId: 'C', threadId: h.state.trades.at(-1)!.id });
    expect(h.state.properties[1]!.ownerId).toBe('C');
    expect(h.state.properties[1]!.holdersUsed).toBe(4);

    // Trade 4: C -> D is blocked
    expect(
      h.tryRun({ type: 'SEND_TRADE', teamId: 'C', toTeamId: 'D', from: side({ components: [1] }), to: side({ cash: 150 }) }),
    ).toBe('TRADE_INVALID');
  });

  it('blocks broadcast offers at the limit and preserves holdersUsed when a team is removed', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.state.properties[9]!.ownerId = 'A';
    h.state.properties[9]!.holdersUsed = 4;
    h.state.debts['A'] = { teamId: 'A', creditorId: 'B', amount: 200, deadline: h.now + 60_000, reason: 'rent' };

    expect(
      h.tryRun({ type: 'BROADCAST_OFFER', teamId: 'A', items: side({ components: [9] }), askingCash: 300 }),
    ).toBe('TRADE_INVALID');

    // Removing team A keeps holdersUsed = 4 so tile 9 stays retired from the market
    h.run({ type: 'REMOVE_TEAM', teamId: 'A' });
    expect(h.state.properties[9]!.ownerId).toBeNull();
    expect(h.state.properties[9]!.holdersUsed).toBe(4);

    // Team B landing on retired tile 9 skips buy question and goes to TURN_END
    h.state.teams['B']!.position = 5;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'B' });
    expect(h.state.teams['B']!.position).toBe(9);
    expect(h.state.turn?.phase).toBe('TURN_END');
    expect(h.state.properties[9]!.ownerId).toBeNull();
  });

  it('lets host override maxComponentHolders, cancels now-locked open trades, and resets on RESET_ROOM', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.state.properties[9]!.ownerId = 'A';
    h.state.properties[9]!.holdersUsed = 2;
    h.run({ type: 'SEND_TRADE', teamId: 'A', toTeamId: 'B', from: side({ components: [9] }), to: side({ cash: 300 }) });
    expect(h.state.trades[0]!.status).toBe('open');

    h.run({ type: 'SET_MAX_COMPONENT_HOLDERS', maxHolders: 2 });
    expect(h.state.settings.maxComponentHolders).toBe(2);
    expect(h.state.trades[0]!.status).toBe('cancelled');

    h.run({ type: 'SET_MAX_COMPONENT_HOLDERS', maxHolders: null });
    expect(h.state.settings.maxComponentHolders).toBeUndefined();

    h.run({ type: 'RESET_ROOM' });
    expect(h.state.properties[9]!.holdersUsed).toBe(0);
    expect(h.state.properties[9]!.ownerHistory).toEqual([]);
  });

  it('records ordered ownerHistory for buy, trade, auction, preserves on removal, and clears on reset', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    // Buy tile 1 as A (use non-doubles roll 1,2 from tile 38 so END_TURN is valid)
    h.state.teams['A']!.position = 38;
    h.dice(1, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'BUY', teamId: 'A' });
    h.run({ type: 'END_TURN', teamId: 'A' });

    // Trade tile 1: A -> B -> A
    h.run({ type: 'SEND_TRADE', teamId: 'A', toTeamId: 'B', from: side({ components: [1] }), to: side({ cash: 150 }) });
    h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId: h.state.trades.at(-1)!.id });
    h.run({ type: 'SEND_TRADE', teamId: 'B', toTeamId: 'A', from: side({ components: [1] }), to: side({ cash: 150 }) });
    h.run({ type: 'ACCEPT_TRADE', teamId: 'A', threadId: h.state.trades.at(-1)!.id });

    expect(h.state.properties[1]!.ownerHistory).toMatchObject([
      { teamId: 'A', via: 'buy' },
      { teamId: 'B', via: 'trade', fromTeamId: 'A' },
      { teamId: 'A', via: 'trade', fromTeamId: 'B' },
    ]);
    expect(h.state.properties[1]!.ownerHistory?.[0]?.fromTeamId).toBeUndefined();

    // Remove team A — history must persist
    h.run({ type: 'REMOVE_TEAM', teamId: 'A' });
    expect(h.state.properties[1]!.ownerId).toBeNull();
    expect(h.state.properties[1]!.ownerHistory).toHaveLength(3);

    // Auction tile 3 (B lands, passes -> auction won by C)
    h.state.teams['B']!.position = 39;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'B' });
    expect(h.state.teams['B']!.position).toBe(3);
    h.run({ type: 'ANSWER', teamId: 'B', option: CORRECT });
    h.run({ type: 'PASS_BUY', teamId: 'B' });
    h.run({ type: 'BID', teamId: 'C', amount: 150 });
    h.advance(120);
    expect(h.state.properties[3]!.ownerId).toBe('C');
    expect(h.state.properties[3]!.ownerHistory).toMatchObject([{ teamId: 'C', via: 'auction' }]);

    // Reset clears both histories
    h.run({ type: 'RESET_ROOM' });
    expect(h.state.properties[1]!.ownerHistory).toEqual([]);
    expect(h.state.properties[3]!.ownerHistory).toEqual([]);
  });
});
