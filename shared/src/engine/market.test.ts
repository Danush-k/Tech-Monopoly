import { describe, expect, it } from 'vitest';
import { AUCTION_BID_INCREMENT, PHASE_SECONDS, STARTING_CASH, auctionOpeningBid, mortgageReceive, redeemCost } from '../config.js';
import type { TradeSide } from '../types.js';
import { CORRECT, MAX_MOVE_ALLOWANCE_SECONDS, WRONG, harness } from './testing.js';

/** Places a team four tiles back, then rolls it onto the chosen tile. */
function landOn(h: ReturnType<typeof harness>, teamId: string, index: number): void {
  if (index < 4) throw new Error(`Tile ${index} cannot be reached without passing Start`);
  h.state.teams[teamId]!.position = index - 4;
  h.dice(2, 2);
  h.run({ type: 'ROLL', teamId });
}

describe('buying an unowned component', () => {
  it('offers a buy question, then buy or pass', () => {
    const h = harness();
    landOn(h, 'A', 11);
    expect(h.state.turn!.resolve!.kind).toBe('buy_question');
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.state.turn!.resolve!.kind).toBe('buy_or_pass');
    h.run({ type: 'BUY', teamId: 'A' });
    expect(h.state.properties[11]!.ownerId).toBe('A');
    expect(h.cash('A')).toBe(STARTING_CASH - 150);
  });

  it('auctions the component after a wrong answer', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.state.auction).not.toBeNull();
    expect(h.state.auction!.openingBid).toBe(auctionOpeningBid(150));
    // The team that missed the question may not bid in the auction it caused.
    expect(h.state.auction!.excludedTeamId).toBe('A');
  });

  it('auctions the component when the question times out', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.advance(PHASE_SECONDS.buyQuestion + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.state.auction).not.toBeNull();
  });

  it('auctions the component when the team passes', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'PASS_BUY', teamId: 'A' });
    expect(h.state.auction).not.toBeNull();
  });

  it('auctions the component when the buy window times out', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.advance(PHASE_SECONDS.buyOrPass + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.state.auction).not.toBeNull();
  });

  it('lets a team that passes to auction bid in it too', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'PASS_BUY', teamId: 'A' });
    expect(h.state.auction!.excludedTeamId).toBeNull();
    h.run({ type: 'BID', teamId: 'A', amount: auctionOpeningBid(150) });
    h.run({ type: 'BID', teamId: 'B', amount: auctionOpeningBid(150) + AUCTION_BID_INCREMENT });
    h.advance(PHASE_SECONDS.auction + 1);
    expect(h.state.properties[11]!.ownerId).toBe('B');
  });

  it('refuses SKIP_BUY while the team can still afford the component', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.tryRun({ type: 'SKIP_BUY', teamId: 'A' })).toBe('CAN_AFFORD');
    expect(h.state.turn!.resolve!.kind).toBe('buy_or_pass');
  });

  describe('a right answer with too little cash', () => {
    function broke() {
      const h = harness({ startingCash: 100 });
      landOn(h, 'A', 11); // price 150
      h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
      return h;
    }

    it('keeps the buy window open and refuses both Buy and Pass to auction', () => {
      const h = broke();
      expect(h.state.turn!.resolve!.kind).toBe('buy_or_pass');
      expect(h.tryRun({ type: 'BUY', teamId: 'A' })).toBe('INSUFFICIENT_FUNDS');
      expect(h.tryRun({ type: 'PASS_BUY', teamId: 'A' })).toBe('INSUFFICIENT_FUNDS');
      expect(h.state.auction).toBeNull();
    });

    it('ends the turn with no auction when the team skips', () => {
      const h = broke();
      const events = h.run({ type: 'SKIP_BUY', teamId: 'A' });
      expect(events.some((e) => e.type === 'BUY_SKIPPED')).toBe(true);
      expect(h.state.auction).toBeNull();
      expect(h.state.properties[11]!.ownerId).toBeNull();
      expect(h.state.turn!.phase).toBe('TURN_END');
    });

    it('ends the turn with no auction when the buy window times out', () => {
      const h = broke();
      h.advance(PHASE_SECONDS.buyOrPass + MAX_MOVE_ALLOWANCE_SECONDS + 1);
      expect(h.state.auction).toBeNull();
      expect(h.state.properties[11]!.ownerId).toBeNull();
    });

    it('lets the team mortgage a component and then buy', () => {
      const h = broke();
      h.state.properties[9]!.ownerId = 'A';
      h.run({ type: 'MORTGAGE', teamId: 'A', index: 9 });
      expect(h.cash('A')).toBe(100 + mortgageReceive(350));
      expect(h.state.turn!.resolve!.kind).toBe('buy_or_pass');
      h.run({ type: 'BUY', teamId: 'A' });
      expect(h.state.properties[11]!.ownerId).toBe('A');
      expect(h.state.properties[11]!.mortgaged).toBe(false);
      expect(h.state.auction).toBeNull();
    });

    it('lets the team trade for cash and then buy', () => {
      const h = broke();
      h.state.properties[9]!.ownerId = 'A';
      h.run({ type: 'HOST_ADJUST_CASH', teamId: 'B', delta: 1400, detail: 'test float' });
      const side = (s: Partial<TradeSide>): TradeSide => ({ cash: 0, components: [], cards: [], ...s });
      h.run({
        type: 'SEND_TRADE',
        teamId: 'A',
        toTeamId: 'B',
        from: side({ components: [9] }),
        to: side({ cash: 300 }),
      });
      h.run({ type: 'ACCEPT_TRADE', teamId: 'B', threadId: h.state.trades[0]!.id });
      expect(h.cash('A')).toBe(400);
      h.run({ type: 'BUY', teamId: 'A' });
      expect(h.state.properties[11]!.ownerId).toBe('A');
      expect(h.state.auction).toBeNull();
    });

    it('treats a team with an open debt the same way: no auction', () => {
      const h = harness();
      landOn(h, 'A', 11);
      h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
      h.state.debts['A'] = {
        teamId: 'A',
        creditorId: 'B',
        amount: 50,
        deadline: h.now + 60_000,
        reason: 'rent',
      };
      expect(h.tryRun({ type: 'BUY', teamId: 'A' })).toBe('IN_DEBT');
      expect(h.tryRun({ type: 'PASS_BUY', teamId: 'A' })).toBe('INSUFFICIENT_FUNDS');
      expect(h.state.auction).toBeNull();
    });
  });

  it('refuses a mortgage while a buy question is still open', () => {
    const h = harness();
    h.state.properties[9]!.ownerId = 'A';
    landOn(h, 'A', 11);
    expect(h.state.turn!.resolve!.kind).toBe('buy_question');
    expect(h.tryRun({ type: 'MORTGAGE', teamId: 'A', index: 9 })).toBe('WRONG_PHASE');
  });

  it('keeps the rate-limited team out of the auction it cannot buy from', () => {
    const h = harness();
    h.state.turn!.rateLimited = true;
    landOn(h, 'A', 11);
    expect(h.state.auction!.excludedTeamId).toBe('A');
    expect(h.tryRun({ type: 'BID', teamId: 'A', amount: 100 })).toBe('CANNOT_BID');
  });

  it('does nothing when a team lands on its own component', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'A';
    landOn(h, 'A', 11);
    expect(h.state.turn!.phase).toBe('TURN_END');
  });
});

describe('auctions', () => {
  it('sells to the highest bidder and charges the bank', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.run({ type: 'BID', teamId: 'B', amount: 75 });
    h.run({ type: 'BID', teamId: 'C', amount: 85 });
    h.advance(PHASE_SECONDS.auction + 1);
    expect(h.state.properties[11]!.ownerId).toBe('C');
    expect(h.cash('C')).toBe(STARTING_CASH - 85);
    expect(h.cash('B')).toBe(STARTING_CASH);
  });

  it('leaves the component unowned when nobody bids', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + 1);
    expect(h.state.properties[11]!.ownerId).toBeNull();
  });

  it('refuses a bid from the landing team after a wrong answer', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.tryRun({ type: 'BID', teamId: 'A', amount: 100 })).toBe('CANNOT_BID');
  });

  it('refuses a bid from the landing team when the question times out', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.advance(PHASE_SECONDS.buyQuestion + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.state.auction!.excludedTeamId).toBe('A');
    expect(h.tryRun({ type: 'BID', teamId: 'A', amount: 100 })).toBe('CANNOT_BID');
  });

  it('refuses a bid below the opening bid or increment', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.tryRun({ type: 'BID', teamId: 'B', amount: 0 })).toBe('INVALID_INPUT');
    expect(h.tryRun({ type: 'BID', teamId: 'B', amount: 9 })).toBe('BID_TOO_LOW');
    h.run({ type: 'BID', teamId: 'B', amount: auctionOpeningBid(150) });
    expect(h.tryRun({ type: 'BID', teamId: 'C', amount: auctionOpeningBid(150) + AUCTION_BID_INCREMENT - 1 })).toBe('BID_TOO_LOW');
  });

  it('refuses a bid above the bidder cash', () => {
    const h = harness({ teams: ['A', 'B'], startingCash: 80 });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.tryRun({ type: 'BID', teamId: 'B', amount: 81 })).toBe('INSUFFICIENT_FUNDS');
  });

  it('keeps the first bid when a tie is attempted', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.run({ type: 'BID', teamId: 'B', amount: 100 });
    expect(h.tryRun({ type: 'BID', teamId: 'C', amount: 100 })).toBe('BID_TOO_LOW');
    h.advance(PHASE_SECONDS.auction + 1);
    expect(h.state.properties[11]!.ownerId).toBe('B');
  });

  it('reserves the highest bid so it cannot be spent elsewhere', () => {
    const h = harness({ teams: ['A', 'B'] });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.run({ type: 'BID', teamId: 'B', amount: 900 });
    expect(h.tryRun({ type: 'DECLARE_BANKRUPTCY', teamId: 'B' })).toBe('HOLDS_HIGHEST_BID');
  });
});

describe('rent', () => {
  it('automatically charges rent on an owned component', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    landOn(h, 'A', 11);
    expect(h.cash('A')).toBe(STARTING_CASH - 60);
    expect(h.cash('B')).toBe(STARTING_CASH + 60);
    expect(h.state.properties[11]!.locked).toBe(false);
    expect(h.state.turn!.phase).toBe('TURN_END');
  });

  it('charges nothing on a mortgaged component', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.properties[11]!.mortgaged = true;
    landOn(h, 'A', 11);
    expect(h.state.turn!.phase).toBe('TURN_END');
    expect(h.cash('A')).toBe(STARTING_CASH);
  });

  it('consumes an armed Double Rent card when rent is automatically paid', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.teams['B']!.armedDouble = true;
    landOn(h, 'A', 11);
    expect(h.cash('A')).toBe(STARTING_CASH - 120);
    expect(h.state.teams['B']!.armedDouble).toBe(false);
  });
});

describe('mortgage and redeem', () => {
  it('mortgages and redeems at the table rates', () => {
    const h = harness();
    h.state.properties[9]!.ownerId = 'A';
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + 1);
    h.run({ type: 'MORTGAGE', teamId: 'A', index: 9 });
    expect(h.cash('A')).toBe(STARTING_CASH + 175);
    h.run({ type: 'REDEEM', teamId: 'A', index: 9 });
    expect(h.cash('A')).toBe(STARTING_CASH + 175 - redeemCost(350));
    expect(h.state.properties[9]!.mortgaged).toBe(false);
  });

  it('refuses to mortgage a locked component', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.state.properties[11]!.ownerId = 'B';
    landOn(h, 'A', 11);
    expect(h.tryRun({ type: 'MORTGAGE', teamId: 'B', index: 11 })).toBe('WRONG_PHASE');
  });
});
