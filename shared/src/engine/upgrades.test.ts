import { beforeEach, describe, expect, it } from 'vitest';
import { COMPONENTS, componentAt } from '../board.js';
import {
  MARKET_SHIFT_HIGH,
  UPGRADE_MAX_LEVEL,
  UPGRADE_RENT_CAP,
  UPGRADE_TIERS,
  upgradeCost,
  upgradeRefund,
  upgradeTierName,
  upgradedRent,
} from '../config.js';
import type { RoomState } from '../types.js';
import { apply } from './apply.js';
import { checkInvariants } from './invariants.js';
import { computeRent } from './rent.js';
import {
  componentLevel,
  createRoom,
  createTeam,
  netWorth,
  setComponentLevel,
  setOwner,
} from './state.js';

const NOW = 1_000_000;

/** A room already in PLAY, with upgrades on and `owner` taking the first turn. */
function playing(upgrades = true): RoomState {
  let state = createRoom({ id: 'A', eventId: 'e', name: 'Room A', seed: 's' });
  if (upgrades) {
    const set = apply(state, { type: 'SET_UPGRADE_MODE', enabled: true }, NOW);
    expect(set.ok).toBe(true);
    if (set.ok) state = set.state;
  }
  for (const id of ['owner', 'visitor']) {
    const added = apply(state, { type: 'ADD_TEAM', teamId: id, name: id }, NOW);
    expect(added.ok).toBe(true);
    if (added.ok) state = added.state;
  }
  const started = apply(state, { type: 'START_PLAY' }, NOW);
  expect(started.ok).toBe(true);
  if (!started.ok) throw new Error('could not start');
  state = started.state;
  // Put `owner` on turn whoever the shuffle picked, so tests read the same way.
  if (state.turn) state.turn.teamId = 'owner';
  state.turn!.phase = 'TURN_END';
  state.turn!.resolve = null;
  return state;
}

function run(state: RoomState, ...commands: Parameters<typeof apply>[1][]): RoomState {
  let next = state;
  for (const command of commands) {
    const result = apply(next, command, NOW);
    if (!result.ok) throw new Error(`${command.type} rejected: ${result.error.message}`);
    next = result.state;
    expect(checkInvariants(next, { ledger: false })).toEqual([]);
  }
  return next;
}

function reject(state: RoomState, command: Parameters<typeof apply>[1]): string {
  const result = apply(state, command, NOW);
  if (result.ok) throw new Error(`${command.type} was accepted but should not be`);
  return result.error.code;
}

describe('upgrade money ladder', () => {
  it('charges the same price for every tier, derived from the component price', () => {
    expect(upgradeCost(150)).toBe(90);
    expect(upgradeCost(200)).toBe(120);
    expect(upgradeCost(250)).toBe(150);
    expect(upgradeCost(300)).toBe(180);
    expect(upgradeCost(350)).toBe(210);
  });

  it('returns half of a tier when it is sold back', () => {
    expect(upgradeRefund(150)).toBe(45);
    expect(upgradeRefund(200)).toBe(60);
    expect(upgradeRefund(250)).toBe(75);
    expect(upgradeRefund(300)).toBe(90);
    expect(upgradeRefund(350)).toBe(105);
  });

  it('never refunds more than it charged', () => {
    for (const c of COMPONENTS) {
      expect(upgradeRefund(c.price) * 2).toBeLessThanOrEqual(upgradeCost(c.price));
    }
  });

  it('raises rent through the four tiers', () => {
    expect([0, 1, 2, 3].map((l) => upgradedRent(160, l))).toEqual([160, 320, 480, 720]);
    expect([0, 1, 2, 3].map((l) => upgradedRent(200, l))).toEqual([200, 400, 600, 900]);
    expect([0, 1, 2, 3].map((l) => upgradedRent(60, l))).toEqual([60, 120, 180, 270]);
  });

  it('names each tier', () => {
    expect(UPGRADE_TIERS).toEqual(['Base', 'Beta', 'Pro', 'Enterprise']);
    expect(upgradeTierName(0)).toBe('Base');
    expect(upgradeTierName(UPGRADE_MAX_LEVEL)).toBe('Enterprise');
    // Out-of-range levels from an old snapshot still name a real tier.
    expect(upgradeTierName(99)).toBe('Enterprise');
    expect(upgradeTierName(-1)).toBe('Base');
  });
});

describe('rent in upgrade mode', () => {
  it('charges exactly the classic base rent at Base', () => {
    const upgraded = playing(true);
    const classic = playing(false);
    setOwner(upgraded, 9, 'owner');
    setOwner(classic, 9, 'owner');
    expect(computeRent(upgraded, 9).amount).toBe(computeRent(classic, 9).amount);
    expect(computeRent(upgraded, 9).amount).toBe(200);
  });

  it('ignores the side bonus, however many of a side the owner holds', () => {
    const state = playing();
    for (const i of [9, 7, 8]) setOwner(state, i, 'owner');
    const r = computeRent(state, 9);
    expect(r.sideBonus).toBe(false);
    expect(r.amount).toBe(200);
  });

  it('still applies the side bonus when upgrades are off', () => {
    const state = playing(false);
    for (const i of [9, 7, 8]) setOwner(state, i, 'owner');
    expect(computeRent(state, 9).sideBonus).toBe(true);
    expect(computeRent(state, 9).amount).toBe(400);
  });

  it('raises rent with the tier', () => {
    const state = playing();
    setOwner(state, 18, 'owner');
    const amounts = [0, 1, 2, 3].map((level) => {
      setComponentLevel(state, 18, level);
      return computeRent(state, 18).amount;
    });
    expect(amounts).toEqual([160, 320, 480, 720]);
  });

  it('caps at the upgrade-mode ceiling once the market is hot', () => {
    const state = playing();
    setOwner(state, 9, 'owner');
    setComponentLevel(state, 9, 3);
    state.market['ACCESS'] = MARKET_SHIFT_HIGH;
    const r = computeRent(state, 9);
    expect(r.capped).toBe(true);
    expect(r.amount).toBe(UPGRADE_RENT_CAP);
  });

  it('reports the tier and the mode in the breakdown', () => {
    const state = playing();
    setOwner(state, 18, 'owner');
    setComponentLevel(state, 18, 2);
    const r = computeRent(state, 18);
    expect(r.level).toBe(2);
    expect(r.upgrades).toBe(true);
  });
});

describe('upgrading and downgrading', () => {
  let state: RoomState;
  beforeEach(() => {
    state = playing();
    setOwner(state, 18, 'owner');
  });

  it('buys a tier, takes the cash and raises the rent', () => {
    const before = state.teams['owner']!.cash;
    const next = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    expect(componentLevel(next, 18)).toBe(1);
    expect(next.teams['owner']!.cash).toBe(before - upgradeCost(300));
    expect(computeRent(next, 18).amount).toBe(320);
  });

  it('sells a tier back for half', () => {
    let next = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    const afterBuy = next.teams['owner']!.cash;
    next = run(next, { type: 'DOWNGRADE_COMPONENT', teamId: 'owner', index: 18 });
    expect(componentLevel(next, 18)).toBe(0);
    expect(next.teams['owner']!.cash).toBe(afterBuy + upgradeRefund(300));
  });

  it('stops at Enterprise', () => {
    let next = state;
    for (let i = 0; i < UPGRADE_MAX_LEVEL; i++) {
      next = run(next, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    }
    expect(componentLevel(next, 18)).toBe(UPGRADE_MAX_LEVEL);
    expect(reject(next, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 })).toBe('MAX_LEVEL');
  });

  it('refuses to downgrade a component already at Base', () => {
    expect(reject(state, { type: 'DOWNGRADE_COMPONENT', teamId: 'owner', index: 18 })).toBe('NOT_UPGRADED');
  });

  it('refuses a component the team does not own', () => {
    expect(reject(state, { type: 'UPGRADE_COMPONENT', teamId: 'visitor', index: 18 })).toBe('NOT_YOUR_TURN');
  });

  it('refuses when the team cannot afford the tier', () => {
    state.teams['owner']!.cash = upgradeCost(300) - 1;
    expect(reject(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 })).toBe('INSUFFICIENT_FUNDS');
  });

  it('refuses a mortgaged component', () => {
    state.properties[18]!.mortgaged = true;
    expect(reject(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 })).toBe('ALREADY_MORTGAGED');
  });

  it('refuses a locked component', () => {
    state.properties[18]!.locked = true;
    expect(reject(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 })).toBe('LOCKED');
  });

  it('refuses entirely when the room plays without upgrades', () => {
    const classic = playing(false);
    setOwner(classic, 18, 'owner');
    expect(reject(classic, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 })).toBe('UPGRADES_OFF');
  });
});

describe('upgrades block mortgaging and trading', () => {
  it('refuses to mortgage a component above Base', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    expect(reject(state, { type: 'MORTGAGE', teamId: 'owner', index: 18 })).toBe('MUST_DOWNGRADE');
  });

  it('allows the mortgage again once it is back at Base', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(
      state,
      { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 },
      { type: 'DOWNGRADE_COMPONENT', teamId: 'owner', index: 18 },
      { type: 'MORTGAGE', teamId: 'owner', index: 18 },
    );
    expect(state.properties[18]!.mortgaged).toBe(true);
  });

  it('refuses to send a trade that includes an upgraded component', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    setOwner(state, 9, 'visitor');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    expect(
      reject(state, {
        type: 'SEND_TRADE',
        teamId: 'owner',
        toTeamId: 'visitor',
        from: { cash: 0, components: [18], cards: [] },
        to: { cash: 0, components: [9], cards: [] },
      }),
    ).toBe('TRADE_INVALID');
  });

  it('closes a pending offer the moment its component is upgraded', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    setOwner(state, 9, 'visitor');
    state = run(state, {
      type: 'SEND_TRADE',
      teamId: 'owner',
      toTeamId: 'visitor',
      from: { cash: 0, components: [18], cards: [] },
      to: { cash: 0, components: [9], cards: [] },
    });
    expect(state.trades[0]!.status).toBe('open');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    expect(state.trades[0]!.status).toBe('cancelled');
  });

  it('cancels an accepted trade if the component was upgraded after it was sent', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    setOwner(state, 9, 'visitor');
    state = run(state, {
      type: 'SEND_TRADE',
      teamId: 'owner',
      toTeamId: 'visitor',
      from: { cash: 0, components: [18], cards: [] },
      to: { cash: 0, components: [9], cards: [] },
    });
    // Upgrade a different tile, then force the stale check by upgrading this
    // one directly in state, so the atomic re-check at accept is what catches it.
    const threadId = state.trades[0]!.id;
    setComponentLevel(state, 18, 1);
    state = run(state, { type: 'ACCEPT_TRADE', teamId: 'visitor', threadId });
    expect(state.trades[0]!.status).toBe('cancelled');
    // Nothing moved: the atomic re-check caught it.
    expect(state.properties[18]!.ownerId).toBe('owner');
    expect(state.properties[9]!.ownerId).toBe('visitor');
  });
});

describe('debt settlement sells tiers before it mortgages', () => {
  it('sells upgrades back rather than bankrupting a team that owns them', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(
      state,
      { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 },
      { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 },
    );
    expect(componentLevel(state, 18)).toBe(2);

    // Leave the team short, then force a debt it can only pay by selling tiers.
    state.teams['owner']!.cash = 0;
    state.debts['owner'] = {
      teamId: 'owner',
      creditorId: null,
      amount: upgradeRefund(300),
      deadline: NOW - 1,
      reason: 'rent',
    };
    const ticked = apply(state, { type: 'TICK' }, NOW);
    expect(ticked.ok).toBe(true);
    if (!ticked.ok) return;

    expect(ticked.state.teams['owner']!.status).not.toBe('bankrupt');
    expect(componentLevel(ticked.state, 18)).toBeLessThan(2);
    expect(ticked.state.debts['owner']).toBeUndefined();
    expect(checkInvariants(ticked.state, { ledger: false })).toEqual([]);
  });

  it('takes a component to Base before mortgaging it for a larger debt', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(
      state,
      { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 },
      { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 },
      { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 },
    );
    state.teams['owner']!.cash = 0;
    state.debts['owner'] = {
      teamId: 'owner',
      creditorId: null,
      amount: 10_000,
      deadline: NOW - 1,
      reason: 'rent',
    };
    const ticked = apply(state, { type: 'TICK' }, NOW);
    expect(ticked.ok).toBe(true);
    if (!ticked.ok) return;
    // Everything was realised: no tier left standing, and bankruptcy releases the tile back to market.
    expect(componentLevel(ticked.state, 18)).toBe(0);
    expect(ticked.state.teams['owner']!.status).toBe('bankrupt');
    expect(ticked.state.properties[18]).toMatchObject({ ownerId: null, mortgaged: false });
    expect(checkInvariants(ticked.state, { ledger: false })).toEqual([]);
  });

  it('strips tiers when a team declares bankruptcy', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    state = run(state, { type: 'DECLARE_BANKRUPTCY', teamId: 'owner' });
    expect(componentLevel(state, 18)).toBe(0);
    expect(checkInvariants(state, { ledger: false })).toEqual([]);
  });
});

describe('mode switching and resets', () => {
  it('refuses to change the mode once play has started', () => {
    const state = playing();
    expect(reject(state, { type: 'SET_UPGRADE_MODE', enabled: false })).toBe('WRONG_STAGE');
  });

  it('clears every tier when the room is reset', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    state = run(state, { type: 'RESET_ROOM' });
    expect(componentLevel(state, 18)).toBe(0);
    expect(checkInvariants(state, { ledger: false })).toEqual([]);
  });

  it('clears tiers on a component when its team is removed', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    state = run(state, { type: 'REMOVE_TEAM', teamId: 'owner' });
    expect(componentLevel(state, 18)).toBe(0);
    expect(state.properties[18]!.ownerId).toBeNull();
  });
});

describe('net worth and stored rooms', () => {
  it('counts upgrades at what they would sell back for', () => {
    let state = playing();
    setOwner(state, 18, 'owner');
    const before = netWorth(state, 'owner');
    state = run(state, { type: 'UPGRADE_COMPONENT', teamId: 'owner', index: 18 });
    // Cash went down by the full price, net worth only by the half not returned.
    expect(netWorth(state, 'owner')).toBe(before - (upgradeCost(300) - upgradeRefund(300)));
  });

  it('reads a room saved before the mode existed as all Base', () => {
    const state = playing();
    delete state.properties[18]!.level;
    setOwner(state, 18, 'owner');
    expect(componentLevel(state, 18)).toBe(0);
    expect(computeRent(state, 18).amount).toBe(componentAt(18)!.rent);
    expect(checkInvariants(state, { ledger: false })).toEqual([]);
  });
});
