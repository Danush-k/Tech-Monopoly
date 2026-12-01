import { beforeEach, describe, expect, it } from 'vitest';
import { MARKET_SHIFT_HIGH, MARKET_SHIFT_LOW, RENT_CAP } from '../config.js';
import type { RoomState } from '../types.js';
import { computeRent } from './rent.js';
import { createRoom, createTeam, setOwner } from './state.js';

// ACCESS components: 1 (rent 60), 3 (90), 4 (90), 6 (125), 7 (160), 8 (160), 9 (200)
// CORE: 11, 13, 14, 16, 17, 18, 19 - index 18 has rent 160, index 19 rent 200

function room(): RoomState {
  const state = createRoom({ id: 'A', eventId: 'e', name: 'Room A', seed: 's' });
  state.teams['owner'] = createTeam('owner', 'Owner');
  state.teams['visitor'] = createTeam('visitor', 'Visitor');
  state.turnOrder = ['owner', 'visitor'];
  return state;
}

describe('rent formula', () => {
  let state: RoomState;
  beforeEach(() => {
    state = room();
  });

  it('charges the base rent with no bonus', () => {
    setOwner(state, 9, 'owner');
    expect(computeRent(state, 9).amount).toBe(200);
  });

  it('doubles the base when the owner holds three unmortgaged on that side', () => {
    for (const i of [9, 7, 8]) setOwner(state, i, 'owner');
    const r = computeRent(state, 9);
    expect(r.sideBonus).toBe(true);
    expect(r.amount).toBe(400);
  });

  it('caps a bonus plus failed duel at 600', () => {
    for (const i of [9, 7, 8]) setOwner(state, i, 'owner');
    const r = computeRent(state, 9, { duelFailed: true });
    expect(r.capped).toBe(true);
    expect(r.amount).toBe(RENT_CAP);
  });

  it('rounds a halved side down', () => {
    setOwner(state, 6, 'owner');
    state.market.ACCESS = MARKET_SHIFT_LOW;
    expect(computeRent(state, 6).amount).toBe(62);
  });

  it('doubles rent on a boosted side', () => {
    setOwner(state, 1, 'owner');
    state.market.ACCESS = MARKET_SHIFT_HIGH;
    expect(computeRent(state, 1).amount).toBe(120);
  });

  it('loses the side bonus when a third component is mortgaged', () => {
    for (const i of [9, 7, 8]) setOwner(state, i, 'owner');
    expect(computeRent(state, 9).sideBonus).toBe(true);
    state.properties[8]!.mortgaged = true;
    expect(computeRent(state, 9).sideBonus).toBe(false);
    expect(computeRent(state, 9).amount).toBe(200);
  });

  it('loses the side bonus when a third component is traded away', () => {
    for (const i of [9, 7, 8]) setOwner(state, i, 'owner');
    setOwner(state, 7, 'visitor');
    expect(computeRent(state, 9).sideBonus).toBe(false);
  });

  it('applies the owner armed Double Rent card only when asked', () => {
    setOwner(state, 9, 'owner');
    state.teams['owner']!.armedDouble = true;
    expect(computeRent(state, 9).amount).toBe(200);
    const doubled = computeRent(state, 9, { applyArmedDouble: true });
    expect(doubled.doubleRentUsed).toBe(true);
    expect(doubled.amount).toBe(400);
  });

  it('stacks a failed duel with an armed Double Rent up to the cap', () => {
    setOwner(state, 9, 'owner');
    state.teams['owner']!.armedDouble = true;
    const r = computeRent(state, 9, { duelFailed: true, applyArmedDouble: true });
    expect(r.amount).toBe(RENT_CAP);
  });

  it('matches the worked example of base 200 with bonus and failed duel', () => {
    for (const i of [19, 17, 18]) setOwner(state, i, 'owner');
    expect(computeRent(state, 19).amount).toBe(400);
    expect(computeRent(state, 19, { duelFailed: true }).amount).toBe(RENT_CAP);
  });

  it('refuses rent on an unowned tile', () => {
    expect(() => computeRent(state, 9)).toThrow(/unowned/);
  });
});
