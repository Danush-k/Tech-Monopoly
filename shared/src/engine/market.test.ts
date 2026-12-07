import { describe, expect, it } from 'vitest';
import { AUCTION_BID_INCREMENT, PHASE_SECONDS, STARTING_CASH, auctionOpeningBid, licencePrice, redeemCost } from '../config.js';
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
    h.advance(PHASE_SECONDS.buyOrPass + 1);
    expect(h.state.auction).not.toBeNull();
  });

  it('skips the buy window when the team is short of cash', () => {
    const h = harness({ startingCash: 100 });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.state.auction).not.toBeNull();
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

  it('refuses a bid from the landing team', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.tryRun({ type: 'BID', teamId: 'A', amount: 100 })).toBe('CANNOT_BID');
  });

  it('refuses a bid below the opening bid or increment', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.tryRun({ type: 'BID', teamId: 'B', amount: 74 })).toBe('BID_TOO_LOW');
    h.run({ type: 'BID', teamId: 'B', amount: 75 });
    expect(h.tryRun({ type: 'BID', teamId: 'C', amount: 75 + AUCTION_BID_INCREMENT - 1 })).toBe('BID_TOO_LOW');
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
  it('charges rent and grants the visitor a licence', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    landOn(h, 'A', 11);
    expect(h.state.turn!.resolve!.kind).toBe('rent_choice');
    expect(h.state.properties[11]!.locked).toBe(true);
    h.run({ type: 'RENT_CHOICE', teamId: 'A', choice: 'pay' });
    expect(h.cash('A')).toBe(STARTING_CASH - 60);
    expect(h.cash('B')).toBe(STARTING_CASH + 60);
    expect(h.state.licences).toContainEqual({ teamId: 'A', index: 11 });
    expect(h.state.properties[11]!.locked).toBe(false);
  });

  it('pays by default when the rent choice times out', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    landOn(h, 'A', 11);
    h.advance(PHASE_SECONDS.rentChoice + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.cash('A')).toBe(STARTING_CASH - 60);
  });

  it('charges nothing on a mortgaged component', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.properties[11]!.mortgaged = true;
    landOn(h, 'A', 11);
    expect(h.state.turn!.phase).toBe('TURN_END');
    expect(h.cash('A')).toBe(STARTING_CASH);
    expect(h.state.licences).toEqual([]);
  });

  it('skips rent with a Shield and leaves an armed Double Rent unused', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.teams['A']!.cards = ['shield'];
    h.state.teams['B']!.armedDouble = true;
    landOn(h, 'A', 11);
    h.run({ type: 'RENT_CHOICE', teamId: 'A', choice: 'shield' });
    expect(h.cash('A')).toBe(STARTING_CASH);
    expect(h.state.teams['B']!.armedDouble).toBe(true);
    expect(h.state.licences).toEqual([]);
  });

  it('cancels rent on a won duel and leaves Double Rent armed', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.teams['B']!.armedDouble = true;
    landOn(h, 'A', 11);
    h.run({ type: 'RENT_CHOICE', teamId: 'A', choice: 'duel' });
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.cash('A')).toBe(STARTING_CASH);
    expect(h.state.teams['A']!.duelsWon).toBe(1);
    expect(h.state.teams['B']!.armedDouble).toBe(true);
    expect(h.state.licences).toEqual([]);
  });

  it('charges double rent on a lost duel', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    landOn(h, 'A', 11);
    h.run({ type: 'RENT_CHOICE', teamId: 'A', choice: 'duel' });
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.cash('A')).toBe(STARTING_CASH - 120);
    expect(h.state.licences).toContainEqual({ teamId: 'A', index: 11 });
  });

  it('consumes an armed Double Rent card when rent is actually paid', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.teams['B']!.armedDouble = true;
    landOn(h, 'A', 11);
    h.run({ type: 'RENT_CHOICE', teamId: 'A', choice: 'pay' });
    expect(h.cash('A')).toBe(STARTING_CASH - 120);
    expect(h.state.teams['B']!.armedDouble).toBe(false);
  });

  it('still charges rent to a visitor that already holds a licence', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    h.state.licences.push({ teamId: 'A', index: 11 });
    landOn(h, 'A', 11);
    h.run({ type: 'RENT_CHOICE', teamId: 'A', choice: 'pay' });
    expect(h.cash('A')).toBe(STARTING_CASH - 60);
    expect(h.state.licences.filter((l) => l.teamId === 'A' && l.index === 11)).toHaveLength(1);
  });
});

describe('licences, mortgage and redeem', () => {
  it('buys a bank licence at 1.5x price during the turn end window', () => {
    const h = harness();
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + 1);
    h.run({ type: 'BUY_LICENCE', teamId: 'A', index: 1 });
    expect(h.cash('A')).toBe(STARTING_CASH - licencePrice(150));
    expect(h.state.licences).toContainEqual({ teamId: 'A', index: 1 });
  });

  it('refuses a licence for something the team already has a build right to', () => {
    const h = harness();
    h.state.properties[1]!.ownerId = 'A';
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + 1);
    expect(h.tryRun({ type: 'BUY_LICENCE', teamId: 'A', index: 1 })).toBe('HAS_BUILD_RIGHT');
  });

  it('refuses a licence while a question is open', () => {
    const h = harness();
    landOn(h, 'A', 11);
    expect(h.tryRun({ type: 'BUY_LICENCE', teamId: 'A', index: 1 })).toBe('WRONG_PHASE');
  });

  it('drops a licence when the team gains ownership', () => {
    const h = harness();
    h.state.licences.push({ teamId: 'A', index: 11 });
    landOn(h, 'A', 11);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'BUY', teamId: 'A' });
    expect(h.state.licences).toEqual([]);
  });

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
