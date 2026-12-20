import { COMPONENTS, SIDES, componentAt, componentsOnSide } from '../board.js';
import {
  CHANCE_DECK,
  MARKET_SHIFT_NEUTRAL,
  MAX_TEAMS_PER_ROOM,
  SIDE_BONUS_THRESHOLD,
  STARTING_CASH,
  TURN_BUDGET_SECONDS,
  clampUpgradeLevel,
  defaultMaxComponentHolders,
  redeemCost,
  totalUpgradeRefund,
} from '../config.js';
import type {
  LedgerEntry,
  LedgerReason,
  MarketMultipliers,
  OwnershipRecord,
  OwnershipVia,
  PropertyState,
  Question,
  RoomId,
  RoomSettings,
  RoomState,
  Side,
  Team,
  TeamId,
  TileIndex,
} from '../types.js';
import type { Rng } from './rng.js';

export const DEFAULT_SETTINGS: RoomSettings = {
  maxTeams: MAX_TEAMS_PER_ROOM,
  privateRoom: true,
  turnLimitSeconds: TURN_BUDGET_SECONDS,
  startingCash: STARTING_CASH,
};

export function neutralMarket(): MarketMultipliers {
  return {
    ACCESS: MARKET_SHIFT_NEUTRAL,
    CORE: MARKET_SHIFT_NEUTRAL,
    ENGAGE: MARKET_SHIFT_NEUTRAL,
    INSIGHT: MARKET_SHIFT_NEUTRAL,
  };
}

export function createTeam(id: TeamId, name: string, startingCash = STARTING_CASH): Team {
  return {
    id,
    name,
    members: [],
    cash: startingCash,
    position: 0,
    cards: [],
    armedDouble: false,
    mission: null,
    missionAchieved: false,
    twists: [],
    status: 'active',
    order: 0,
    connected: true,
    duelsWon: 0,
    correctAnswers: 0,
    tradesCompleted: 0,
  };
}

export function createRoom(options: {
  id: RoomId;
  eventId: string;
  name: string;
  seed: string;
  settings?: Partial<RoomSettings>;
  questions?: Question[];
}): RoomState {
  const settings = { ...DEFAULT_SETTINGS, ...options.settings };
  const properties: Record<TileIndex, PropertyState> = {};
  for (const c of COMPONENTS) {
    properties[c.index] = {
      index: c.index,
      ownerId: null,
      mortgaged: false,
      locked: false,
      level: 0,
      holdersUsed: 0,
      ownerHistory: [],
    };
  }
  return {
    id: options.id,
    eventId: options.eventId,
    name: options.name,
    stage: 'LOBBY',
    settings,
    teams: {},
    turnOrder: [],
    properties,
    turn: null,
    auction: null,
    debts: {},
    trades: [],
    market: neutralMarket(),
    marketShifted: false,
    chanceDeck: [],
    submissions: {},
    scoring: {},
    chat: [],
    ledger: [],
    playStartedAt: null,
    pausedMs: 0,
    pausedAt: null,
    paused: false,
    netWorthFrozen: null,
    hackathon: null,
    changeRequest: null,
    questions: options.questions ?? [],
    usedQuestionIds: [],
    rngCalls: 0,
    seed: options.seed,
    sideQuests: [],
    gameNumber: 1,
  };
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export function team(state: RoomState, teamId: TeamId): Team {
  const t = state.teams[teamId];
  if (!t) throw new Error(`Unknown team ${teamId}`);
  return t;
}

export function property(state: RoomState, index: TileIndex): PropertyState {
  const p = state.properties[index];
  if (!p) throw new Error(`Tile ${index} is not a component`);
  return p;
}

/** Teams that can still act, in turn order. */
export function activeTeams(state: RoomState): Team[] {
  return state.turnOrder
    .map((id) => state.teams[id])
    .filter((t): t is Team => t !== undefined && t.status !== 'removed');
}

export function ownedBy(state: RoomState, teamId: TeamId): PropertyState[] {
  return Object.values(state.properties).filter((p) => p.ownerId === teamId);
}

/** A team may build a component it owns (even mortgaged). */
export function hasBuildRight(state: RoomState, teamId: TeamId, index: TileIndex): boolean {
  return property(state, index).ownerId === teamId;
}

export function setOwner(state: RoomState, index: TileIndex, ownerId: TeamId | null): void {
  const p = property(state, index);
  p.ownerId = ownerId;
}

// ---------------------------------------------------------------------------
// Component holder & trade limits
// ---------------------------------------------------------------------------

/** Effective max total holders allowed per component in this room. */
export function maxHoldersFor(state: RoomState): number {
  const configured = state.settings.maxComponentHolders;
  if (typeof configured === 'number' && Number.isInteger(configured) && configured >= 1) {
    return configured;
  }
  return defaultMaxComponentHolders(state.settings.maxTeams);
}

/** How many times a component has been held/acquired (including past owners). */
export function componentHoldersUsed(state: RoomState, index: TileIndex): number {
  const raw = property(state, index).holdersUsed;
  if (!Number.isFinite(raw ?? 0)) return 0;
  return Math.max(0, Math.trunc(raw ?? 0));
}

/** How many more times this component may change hands (buy or trade). */
export function componentTradesLeft(state: RoomState, index: TileIndex): number {
  return Math.max(0, maxHoldersFor(state) - componentHoldersUsed(state, index));
}

/** True once a component has reached its holder limit and cannot enter the market again. */
export function isComponentTradeLocked(state: RoomState, index: TileIndex): boolean {
  return componentHoldersUsed(state, index) >= maxHoldersFor(state);
}

/** Records one acquisition or completed trade on a component. */
export function recordComponentHolder(
  state: RoomState,
  index: TileIndex,
  teamId?: TeamId,
  via: OwnershipVia = 'buy',
  at = 0,
  fromTeamId?: TeamId,
): void {
  const p = property(state, index);
  p.holdersUsed = componentHoldersUsed(state, index) + 1;
  if (teamId) {
    const entry: OwnershipRecord = {
      teamId,
      via,
      at,
      ...(fromTeamId ? { fromTeamId } : {}),
    };
    p.ownerHistory = [...(p.ownerHistory ?? []), entry];
  }
}

export function sidesOwned(state: RoomState, teamId: TeamId): Side[] {
  return SIDES.filter((side) =>
    componentsOnSide(side).some((c) => property(state, c.index).ownerId === teamId),
  );
}

export function sidesWithBuildRight(state: RoomState, teamId: TeamId): Side[] {
  return SIDES.filter((side) =>
    componentsOnSide(side).some((c) => hasBuildRight(state, teamId, c.index)),
  );
}

/** Unmortgaged components a team owns on one side. */
export function unmortgagedOnSide(state: RoomState, teamId: TeamId, side: Side): number {
  return componentsOnSide(side).filter((c) => {
    const p = property(state, c.index);
    return p.ownerId === teamId && !p.mortgaged;
  }).length;
}

export function hasSideBonus(state: RoomState, teamId: TeamId, side: Side): boolean {
  return unmortgagedOnSide(state, teamId, side) >= SIDE_BONUS_THRESHOLD;
}

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------

/** True when this room plays with component upgrades. */
export function upgradesOn(state: RoomState): boolean {
  return state.settings.upgrades === true;
}

/**
 * A component's upgrade tier. The only way to read it: rooms saved before the
 * mode existed have no `level`, and a level is always clamped to a real tier.
 */
export function componentLevel(state: RoomState, index: TileIndex): number {
  return clampUpgradeLevel(property(state, index).level);
}

/** Sets a tier, keeping it inside the allowed range. */
export function setComponentLevel(state: RoomState, index: TileIndex, level: number): void {
  property(state, index).level = clampUpgradeLevel(level);
}

/** Takes a component back to Base, returning what the owner gets for it. */
export function stripUpgrades(state: RoomState, index: TileIndex): number {
  const level = componentLevel(state, index);
  if (level === 0) return 0;
  const component = componentAt(index);
  if (!component) return 0;
  setComponentLevel(state, index, 0);
  return totalUpgradeRefund(component.price, level);
}

// ---------------------------------------------------------------------------
// Ledger and cash
// ---------------------------------------------------------------------------

/**
 * Records a cash change. Cash never goes negative: the caller must have
 * checked affordability, and this throws if it has not.
 */
export function credit(
  state: RoomState,
  teamId: TeamId,
  delta: number,
  reason: LedgerReason,
  detail: string,
  at: number,
): LedgerEntry {
  if (!Number.isInteger(delta)) throw new Error(`Ledger delta must be an integer, got ${delta}`);
  const t = team(state, teamId);
  const next = t.cash + delta;
  if (next < 0) throw new Error(`Cash would go negative for ${teamId}: ${t.cash} ${delta}`);
  t.cash = next;
  if (t.status === 'bankrupt' && t.cash > 0) t.status = 'active';
  const entry: LedgerEntry = {
    seq: state.ledger.length,
    at,
    roomId: state.id,
    teamId,
    delta,
    balanceAfter: t.cash,
    reason,
    detail,
  };
  state.ledger.push(entry);
  return entry;
}

/** Money a team can spend right now: cash minus anything reserved by an auction bid. */
export function availableCash(state: RoomState, teamId: TeamId): number {
  const t = team(state, teamId);
  const reserved =
    state.auction && state.auction.highestBidderId === teamId ? (state.auction.highestBid ?? 0) : 0;
  return Math.max(0, t.cash - reserved);
}

// ---------------------------------------------------------------------------
// Net worth
// ---------------------------------------------------------------------------

export function netWorth(state: RoomState, teamId: TeamId): number {
  const t = team(state, teamId);
  let total = t.cash;
  for (const p of ownedBy(state, teamId)) {
    const c = componentAt(p.index);
    if (!c) continue;
    const value = Math.floor(c.price * (state.market[c.side] ?? MARKET_SHIFT_NEUTRAL));
    total += p.mortgaged ? Math.max(0, value - redeemCost(c.price)) : value;
    // Upgrades count for what the team could actually get back for them, the
    // same way a mortgaged component counts for its equity rather than its price.
    total += totalUpgradeRefund(c.price, clampUpgradeLevel(p.level));
  }
  return total;
}

// ---------------------------------------------------------------------------
// Chance deck
// ---------------------------------------------------------------------------

/** Refills and shuffles the Chance deck; no card repeats until the deck empties. */
export function refillChanceDeck(state: RoomState, rng: Rng): void {
  state.chanceDeck = rng.shuffle(CHANCE_DECK.map((c) => c.id));
}

export function drawChance(state: RoomState, rng: Rng): string {
  if (state.chanceDeck.length === 0) refillChanceDeck(state, rng);
  const id = state.chanceDeck.shift();
  if (!id) throw new Error('Chance deck is empty after a refill');
  return id;
}
