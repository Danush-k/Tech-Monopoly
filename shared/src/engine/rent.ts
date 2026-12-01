import { componentAt } from '../board.js';
import {
  DOUBLE_RENT_MULTIPLIER,
  DUEL_FAIL_RENT_MULTIPLIER,
  MARKET_SHIFT_NEUTRAL,
  RENT_CAP,
} from '../config.js';
import type { RoomState, TileIndex } from '../types.js';
import { hasSideBonus, property, team } from './state.js';

export interface RentBreakdown {
  base: number;
  sideBonus: boolean;
  marketMultiplier: number;
  duelFailed: boolean;
  doubleRentUsed: boolean;
  capped: boolean;
  amount: number;
}

export interface RentOptions {
  /** The visitor lost a duel, so rent doubles. */
  duelFailed?: boolean;
  /** Apply the owner's armed Double Rent card. */
  applyArmedDouble?: boolean;
}

/**
 * rent = base
 *   + base again if the owner holds >= 3 unmortgaged components on that side
 *   scaled by the market multiplier for that side, rounded down
 *   x2 on a failed duel
 *   x2 if the owner's Double Rent card is armed
 *   capped at RENT_CAP
 */
export function computeRent(
  state: RoomState,
  index: TileIndex,
  options: RentOptions = {},
): RentBreakdown {
  const component = componentAt(index);
  if (!component) throw new Error(`Tile ${index} has no rent`);
  const p = property(state, index);
  if (!p.ownerId) throw new Error(`Tile ${index} is unowned`);

  const base = component.rent;
  const sideBonus = hasSideBonus(state, p.ownerId, component.side);
  const marketMultiplier = state.market[component.side] ?? MARKET_SHIFT_NEUTRAL;

  let amount = base;
  if (sideBonus) amount += base;
  amount = Math.floor(amount * marketMultiplier);

  const duelFailed = options.duelFailed === true;
  if (duelFailed) amount *= DUEL_FAIL_RENT_MULTIPLIER;

  const owner = team(state, p.ownerId);
  const doubleRentUsed = options.applyArmedDouble === true && owner.armedDouble;
  if (doubleRentUsed) amount *= DOUBLE_RENT_MULTIPLIER;

  const uncapped = amount;
  amount = Math.min(amount, RENT_CAP);

  return {
    base,
    sideBonus,
    marketMultiplier,
    duelFailed,
    doubleRentUsed,
    capped: uncapped > RENT_CAP,
    amount,
  };
}
