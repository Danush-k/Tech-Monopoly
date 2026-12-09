import { componentAt } from '../board.js';
import {
  DOUBLE_RENT_MULTIPLIER,
  DUEL_FAIL_RENT_MULTIPLIER,
  MARKET_SHIFT_NEUTRAL,
  RENT_CAP,
  UPGRADE_RENT_CAP,
  upgradedRent,
} from '../config.js';
import type { RoomState, TileIndex } from '../types.js';
import { componentLevel, hasSideBonus, property, team, upgradesOn } from './state.js';

export interface RentBreakdown {
  base: number;
  sideBonus: boolean;
  marketMultiplier: number;
  duelFailed: boolean;
  doubleRentUsed: boolean;
  capped: boolean;
  amount: number;
  /** Upgrade mode: the tier this component has reached, 0 when it is at Base. */
  level: number;
  /** True when this room plays with upgrades, so screens explain the right rule. */
  upgrades: boolean;
}

export interface RentOptions {
  /** The visitor lost a duel, so rent doubles. */
  duelFailed?: boolean;
  /** Apply the owner's armed Double Rent card. */
  applyArmedDouble?: boolean;
}

/**
 * Classic rooms:
 *   rent = base
 *     + base again if the owner holds >= 3 unmortgaged components on that side
 *
 * Upgrade rooms: the side bonus is off and the tier sets the rent instead.
 *   rent = base scaled by the tier multiplier (Base, Beta, Pro, Enterprise)
 *
 * Either way the result is then
 *     scaled by the market multiplier for that side, rounded down
 *     x2 on a failed duel
 *     x2 if the owner's Double Rent card is armed
 *     capped (a higher cap in upgrade mode, which has no side bonus)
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

  const upgrades = upgradesOn(state);
  const level = upgrades ? componentLevel(state, index) : 0;
  const base = component.rent;
  // A component at Base earns exactly what it earns in a classic room, so
  // switching the mode on never quietly changes an un-upgraded board.
  const sideBonus = upgrades ? false : hasSideBonus(state, p.ownerId, component.side);
  const marketMultiplier = state.market[component.side] ?? MARKET_SHIFT_NEUTRAL;

  let amount = upgrades ? upgradedRent(base, level) : base;
  if (sideBonus) amount += base;
  amount = Math.floor(amount * marketMultiplier);

  const duelFailed = options.duelFailed === true;
  if (duelFailed) amount *= DUEL_FAIL_RENT_MULTIPLIER;

  const owner = team(state, p.ownerId);
  const doubleRentUsed = options.applyArmedDouble === true && owner.armedDouble;
  if (doubleRentUsed) amount *= DOUBLE_RENT_MULTIPLIER;

  const cap = upgrades ? UPGRADE_RENT_CAP : RENT_CAP;
  const uncapped = amount;
  amount = Math.min(amount, cap);

  return {
    base,
    sideBonus,
    marketMultiplier,
    duelFailed,
    doubleRentUsed,
    capped: uncapped > cap,
    amount,
    level,
    upgrades,
  };
}
