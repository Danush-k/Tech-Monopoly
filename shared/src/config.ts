/**
 * Single source of truth for every tunable number in Tech Monopoly.
 * No magic numbers are allowed anywhere else in the codebase.
 */

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

export const BOARD_SIZE = 40;
export const GRID_SIZE = 11;
export const COMPONENT_COUNT = 28;
export const COMPONENTS_PER_SIDE = 7;

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export const STARTING_CASH = 1000;
export const PASS_START_BONUS = 200;

/** Bank licence costs 1.5x the component price. */
export const LICENCE_PRICE_MULTIPLIER = 1.5;
/** An auction opens at half the component price. */
export const AUCTION_OPENING_MULTIPLIER = 0.5;
/** Mortgaging pays out half the component price. */
export const MORTGAGE_RECEIVE_MULTIPLIER = 0.5;
/** Redeeming costs the mortgage amount plus this flat interest. */
export const MORTGAGE_REDEEM_INTEREST = 50;
/** Each new auction bid must beat the current bid by at least this much. */
export const AUCTION_BID_INCREMENT = 10;

/** Rent is never higher than this, whatever the multipliers say. */
export const RENT_CAP = 600;
/** An owner with at least this many unmortgaged components on a side adds the base rent again. */
export const SIDE_BONUS_THRESHOLD = 3;
/** A failed duel doubles the rent. */
export const DUEL_FAIL_RENT_MULTIPLIER = 2;
/** An armed Double Rent card doubles the rent. */
export const DOUBLE_RENT_MULTIPLIER = 2;

// ---------------------------------------------------------------------------
// Corner and mystery penalties / rewards
// ---------------------------------------------------------------------------

export const TAX_AUDIT_AMOUNT = 100;
export const DEBUG_JAIL_PENALTY = 100;
export const HACKER_ATTACK_PENALTY = 100;
export const HACKATHON_REWARD = 200;
export const HACKATHON_SECONDS = 120;

export const MYSTERY_BOX_COST = 50;
export const BLACK_MARKET_COST = 100;

/** Mystery Box outcome weights. Must sum to 100. */
export const MYSTERY_BOX_ODDS = {
  nothing: 40,
  cash150: 30,
  card: 20,
  cash300: 10,
} as const;

export const MYSTERY_BOX_CASH_SMALL = 150;
export const MYSTERY_BOX_CASH_LARGE = 300;

/** The Chance deck: 8 cards, shuffled, no repeats until the deck is empty. */
export const CHANCE_DECK = [
  { id: 'referral', label: 'Referral', amount: 50 },
  { id: 'sponsor', label: 'Sponsor', amount: 100 },
  { id: 'funding_round', label: 'Funding Round', amount: 150 },
  { id: 'investor', label: 'Investor', amount: 200 },
  { id: 'minor_outage', label: 'Minor Outage', amount: -50 },
  { id: 'server_crash', label: 'Server Crash', amount: -100 },
  { id: 'data_breach', label: 'Data Breach', amount: -150 },
  { id: 'bug_bounty', label: 'Bug Bounty', amount: 0, question: 'bug', reward: 150 },
] as const;

export const BUG_BOUNTY_REWARD = 150;

// ---------------------------------------------------------------------------
// Power cards
// ---------------------------------------------------------------------------

export const MAX_CARDS_PER_TEAM = 2;

export const POWER_CARDS = ['shield', 'double_rent', 'jail_pass', 'hint', 'reroll'] as const;

// ---------------------------------------------------------------------------
// Client Twist and secret missions
// ---------------------------------------------------------------------------

export const MAX_TWISTS_PER_TEAM = 2;
export const TWIST_MARKS = 10;
export const MISSION_MARKS = 10;

/** Secret mission thresholds. */
export const MISSION_SIDES_OWNED = 3;
export const MISSION_CASH_TARGET = 500;
export const MISSION_DUEL_WINS = 2;
export const MISSION_PASSED_FEATURES = 2;

// ---------------------------------------------------------------------------
// Turns and rounds
// ---------------------------------------------------------------------------

export const MAX_ROUNDS = 9;
/** A new round only starts if elapsed play time is at or below this (seconds). */
export const LAST_ROUND_START_SECONDS = 54 * 60;
/** The turn display shows this budget, in seconds. */
export const TURN_BUDGET_SECONDS = 60;

export const DICE_COUNT = 2;
export const DICE_FACES = 6;

/** Phase timeouts in seconds. */
export const PHASE_SECONDS = {
  roll: 7,
  rerollPrompt: 3,
  buyQuestion: 30,
  buyOrPass: 5,
  auction: 10,
  auctionExtend: 5,
  rentChoice: 5,
  duelQuestion: 30,
  penaltyQuestion: 30,
  mysteryChoice: 10,
  cardDiscard: 5,
  turnEnd: 15,
} as const;

// ---------------------------------------------------------------------------
// Debt and trading
// ---------------------------------------------------------------------------

export const DEBT_WINDOW_SECONDS = 60;
export const TRADE_OFFER_SECONDS = 60;
export const TRADE_NOTE_MAX_LENGTH = 140;
export const MAX_COUNTERS_PER_THREAD = 1;

/** A power card counts as this much when valuing a trade. */
export const TRADE_CARD_VALUE = 100;
/** Trade fairness band: the larger total may not exceed 1.5x the smaller. */
export const TRADE_MIN_RATIO = 0.5;
export const TRADE_MAX_RATIO = 1.5;

// ---------------------------------------------------------------------------
// Market shift
// ---------------------------------------------------------------------------

export const MARKET_SHIFT_ROUND = 7;
export const MARKET_SHIFT_HIGH = 2;
export const MARKET_SHIFT_LOW = 0.5;
export const MARKET_SHIFT_NEUTRAL = 1;

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------

export const STAGE_MINUTES = {
  LOBBY: 0,
  BRIEFING: 10,
  PLANNING: 15,
  PLAY: 60,
  CHANGE: 15,
  DEMO: 12,
  RESULTS: 8,
} as const;

export const TOTAL_EVENT_MINUTES = 120;
export const DEMO_FINALISTS = 4;
export const DEMO_MINUTES_PER_TEAM = 3;

// ---------------------------------------------------------------------------
// Rooms and teams
// ---------------------------------------------------------------------------

export const MAX_TEAMS_PER_ROOM = 6;
export const MIN_TEAMS_TO_START = 2;
export const JUDGES_PER_ROOM = 2;

// ---------------------------------------------------------------------------
// Judging and scoring
// ---------------------------------------------------------------------------

export const STEP_MARKS = {
  plan: 20,
  design: 20,
  build: 25,
  test: 20,
  explain: 15,
} as const;

/** Maximum marks for a single feature. */
export const FEATURE_MAX_MARKS = 100;

/** Plan + Design auto-approve after this many seconds without a judge answer. */
export const AUTO_APPROVE_SECONDS = 3 * 60;

export const TOP_FEATURE_COUNT = 3;
export const COMBO_MARKS = 15;
export const MAX_COUNTING_COMBOS = 2;
export const CHANGE_REQUEST_MAX_MARKS = 20;
export const DEMO_MAX_MARKS = 10;

/** buildRaw maximum: top3 (100) + change (20) + combos (30) + twist (20) + mission (10). */
export const BUILD_RAW_MAX = 180;

export const SCORE_WEIGHT_BUILD = 0.7;
export const SCORE_WEIGHT_WEALTH = 0.3;

export const SCORE_DECIMALS = 2;

export const DEFAULT_CHANGE_REQUEST = 'Limit each student to 2 event bookings';

// ---------------------------------------------------------------------------
// Question bank requirements
// ---------------------------------------------------------------------------

export const MIN_BUY_QUESTIONS_PER_COMPONENT = 3;
export const MIN_BUG_QUESTIONS = 10;
export const MIN_SECURITY_QUESTIONS = 10;
export const MIN_HACKATHON_QUESTIONS = 4;
export const QUESTION_OPTION_COUNT = 4;

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export const CHAT_MAX_LENGTH = 200;
export const CHAT_RATE_LIMIT_MS = 1000;

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

export const THEME = {
  background: '#0E1B1F',
  panel: '#16292F',
  tile: '#1B333A',
  text: '#EAF4F2',
  accent: '#F2B441',
  sides: {
    ACCESS: '#6CC8F0',
    CORE: '#F2B441',
    ENGAGE: '#7FD99A',
    INSIGHT: '#F59A72',
  },
  font: 'Space Grotesk',
  desktopMinWidth: 1280,
} as const;

// ---------------------------------------------------------------------------
// Derived money helpers (all integer credits, fractions rounded down)
// ---------------------------------------------------------------------------

export function licencePrice(price: number): number {
  return Math.floor(price * LICENCE_PRICE_MULTIPLIER);
}

export function auctionOpeningBid(price: number): number {
  return Math.floor(price * AUCTION_OPENING_MULTIPLIER);
}

export function mortgageReceive(price: number): number {
  return Math.floor(price * MORTGAGE_RECEIVE_MULTIPLIER);
}

export function redeemCost(price: number): number {
  return mortgageReceive(price) + MORTGAGE_REDEEM_INTEREST;
}
