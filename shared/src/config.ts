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
export const PASS_START_BONUS = 250;

/** An auction opens at half the component price. */
export const AUCTION_OPENING_MULTIPLIER = 0.5;
/** Mortgaging pays out half the component price. */
export const MORTGAGE_RECEIVE_MULTIPLIER = 0.5;
/** Redeeming costs the mortgage amount plus this flat interest. */
export const MORTGAGE_REDEEM_INTEREST = 0;
/** Each new auction bid must beat the current bid by at least this much. */
export const AUCTION_BID_INCREMENT = 10;

/** Rent is never higher than this, whatever the multipliers say. */
export const RENT_CAP = 600;
/** An owner with at least this many unmortgaged components on a side adds the base rent again. */
export const SIDE_BONUS_THRESHOLD = 3;

// ---------------------------------------------------------------------------
// Component upgrades (an optional mode the host switches on before play)
// ---------------------------------------------------------------------------

/**
 * In upgrade mode an owner invests in a component to raise its rent, through
 * three tiers. The side bonus is off in this mode: rent comes from the tier a
 * component has reached, not from how many of a side one team holds.
 */
export const UPGRADE_MAX_LEVEL = 3;

/** Tier names, indexed by level. Level 0 is an un-upgraded component. */
export const UPGRADE_TIERS = ['Base', 'Beta', 'Pro', 'Enterprise'] as const;
export type UpgradeTier = (typeof UPGRADE_TIERS)[number];

/** One upgrade costs this share of the component price, the same at every tier. */
export const UPGRADE_COST_MULTIPLIER = 0.6;

/** Rent multiplier at level 0, 1, 2 and 3. Level 0 is the plain base rent. */
export const UPGRADE_RENT_MULTIPLIERS = [1, 2, 3, 4.5] as const;

/** Downgrading returns this share of what the tier cost to build. */
export const UPGRADE_REFUND_MULTIPLIER = 0.5;

/** Rent ceiling in upgrade mode, which replaces the side bonus headroom. */
export const UPGRADE_RENT_CAP = 900;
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

/** What a Chance card does beyond a plain cash change. */
export type ChanceEffect = 'bug_bounty' | 'rate_limit' | 'prompt_injection' | 'open_source' | 'premium_plan';

export interface ChanceCard {
  id: string;
  label: string;
  /** One sentence shown on every screen when the card is drawn. */
  text: string;
  /** Cash change for a plain card; 0 when an effect decides instead. */
  amount: number;
  effect?: ChanceEffect;
  /** AI-themed cards, from the event's original concept. */
  ai?: boolean;
}

/** The Chance deck, shuffled, no repeats until the deck is empty. */
export const CHANCE_DECK: readonly ChanceCard[] = [
  { id: 'referral', label: 'Referral', text: 'A happy user tells their friends. Collect 50.', amount: 50 },
  { id: 'sponsor', label: 'Sponsor', text: 'A local company sponsors your app. Collect 100.', amount: 100 },
  { id: 'funding_round', label: 'Funding Round', text: 'Your seed round closes. Collect 150.', amount: 150 },
  { id: 'investor', label: 'Investor', text: 'An angel investor believes in you. Collect 200.', amount: 200 },
  { id: 'minor_outage', label: 'Minor Outage', text: 'Your site is down for an hour. Pay 50.', amount: -50 },
  { id: 'server_crash', label: 'Server Crash', text: 'The server falls over during a demo. Pay 100.', amount: -100 },
  { id: 'data_breach', label: 'Data Breach', text: 'User data leaks. Pay 150 to clean up.', amount: -150 },
  { id: 'bug_bounty', label: 'Bug Bounty', text: 'Answer a bug question correctly to earn 150.', amount: 0, effect: 'bug_bounty' },
  { id: 'token_crash', label: 'Token Crash', text: 'Your AI burns through its token budget overnight. Pay 75.', amount: -75, ai: true },
  { id: 'free_tier_boost', label: 'Free Tier Boost', text: 'Your free tier goes viral and users upgrade. Collect 100.', amount: 100, ai: true },
  {
    id: 'api_rate_limit',
    label: 'API Rate Limit',
    text: 'Your API key is throttled. No buying components on your next 2 turns.',
    amount: 0,
    effect: 'rate_limit',
    ai: true,
  },
  {
    id: 'prompt_injection',
    label: 'Prompt Injection Attack',
    text: 'Another team injects a prompt into your bot. Answer a security question or they steal 100.',
    amount: 0,
    effect: 'prompt_injection',
    ai: true,
  },
  {
    id: 'open_source_release',
    label: 'Open Source Release',
    text: 'The community loves your code. Collect 50 for every side you own a component on.',
    amount: 0,
    effect: 'open_source',
    ai: true,
  },
  {
    id: 'premium_plan',
    label: 'Premium Plan',
    text: 'You launch a paid plan. Every other team pays you a 25 subscription.',
    amount: 0,
    effect: 'premium_plan',
    ai: true,
  },
];

/**
 * After going bankrupt a team pays no rent on this many of its own turns, so
 * it can rebuild instead of being wiped again on every lap.
 */
export const BANKRUPTCY_PROTECTION_TURNS = 5;

/** API Rate Limit: how many of the team's own turns it blocks buying. */
export const RATE_LIMIT_TURNS = 2;
/** Prompt Injection Attack: what a wrong answer loses to the attacker. */
export const PROMPT_INJECTION_PENALTY = 100;
/** Open Source Release: paid per side the team owns a component on. */
export const OPEN_SOURCE_PER_SIDE = 50;
/** Premium Plan: what each other team pays, or all its cash if it has less. */
export const PREMIUM_PLAN_FEE = 25;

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

/** A practice room plays a short game so teams can learn the rules quickly. */
export const PRACTICE_ROUNDS = 3;
/** The id of the practice room the server always keeps available. */
export const PRACTICE_ROOM_ID = 'P';
/**
 * A room keeps starting new rounds until this much play time has passed
 * (seconds), so the board fills the PLAY stage whatever the number of teams.
 * Only a room with settings.maxRounds (the practice room) stops earlier.
 */
export const LAST_ROUND_START_SECONDS = 54 * 60;
/** The turn display shows this budget, in seconds (2 minutes total per turn). */
export const TURN_BUDGET_SECONDS = 120;

export const DICE_COUNT = 2;
export const DICE_FACES = 6;

/**
 * Phase timeouts in seconds. A team gets one 2-minute (120s) budget for its
 * entire turn (roll, question, buy/resolve, wrap-up); auctions run for 5s
 * and reset to 5s on every bid.
 */
export const PHASE_SECONDS = {
  roll: 120,
  rerollPrompt: 120,
  buyQuestion: 120,
  buyOrPass: 120,
  auction: 5,
  auctionExtend: 5,
  rentChoice: 120,
  duelQuestion: 120,
  penaltyQuestion: 120,
  mysteryChoice: 120,
  cardDiscard: 120,
  turnEnd: 120,
} as const;

/**
 * Screens hide a choice while the dice settle and the token walks, so a
 * choice opened by a roll gets this much extra time: a fixed part for the
 * dice plus a part per square walked.
 */
export const MOVE_ALLOWANCE_BASE_MS = 2800;
export const MOVE_ALLOWANCE_PER_SQUARE_MS = 420;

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

/**
 * Default n - 2 component holder rule: with 6 teams, a component can be held
 * by at most 4 teams total (1 initial buy/auction + 3 trades).
 */
export const DEFAULT_TRADE_RESERVE = 2;
export const MIN_COMPONENT_HOLDERS = 1;
export const MAX_COMPONENT_HOLDERS = 12;

export function defaultMaxComponentHolders(maxTeams: number): number {
  return Math.max(2, Math.trunc(maxTeams) - DEFAULT_TRADE_RESERVE);
}

export function effectiveMaxHolders(settings: { maxTeams: number; maxComponentHolders?: number }): number {
  const configured = settings.maxComponentHolders;
  if (typeof configured === 'number' && Number.isInteger(configured) && configured >= MIN_COMPONENT_HOLDERS) {
    return configured;
  }
  return defaultMaxComponentHolders(settings.maxTeams);
}

// ---------------------------------------------------------------------------
// Market shift
// ---------------------------------------------------------------------------

/** The market shifts at the first round that starts after this much play time (seconds). */
export const MARKET_SHIFT_AFTER_SECONDS = LAST_ROUND_START_SECONDS / 2;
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

/** The order stages run in. A room only ever moves forward through this list. */
export const STAGE_ORDER = ['LOBBY', 'BRIEFING', 'PLANNING', 'PLAY', 'CHANGE', 'DEMO', 'RESULTS'] as const;

/** Stages in which play may still be started. */
export const PRE_PLAY_STAGES = ['LOBBY', 'BRIEFING', 'PLANNING'] as const;

export const TOTAL_EVENT_MINUTES = 120;
export const DEMO_FINALISTS = 4;
export const DEMO_MINUTES_PER_TEAM = 3;

// ---------------------------------------------------------------------------
// Rooms and teams
// ---------------------------------------------------------------------------

/** Default team limit for a new room. The organiser can change it per room. */
export const MAX_TEAMS_PER_ROOM = 6;
/** Highest team limit an organiser may set: one per token colour. */
export const MAX_TEAMS_LIMIT = 12;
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

/** Longest product plan a team may send during PLANNING, in characters. */
export const PRODUCT_PLAN_MAX_LENGTH = 1500;

// ---------------------------------------------------------------------------
// Side quests
// ---------------------------------------------------------------------------

export const SIDE_QUEST_TEXT_MAX_LENGTH = 140;
export const SIDE_QUEST_MIN_REWARD = 10;
export const SIDE_QUEST_MAX_REWARD = 300;
/** Quests open at the same time, so the projector stays readable. */
export const SIDE_QUEST_MAX_OPEN = 5;

export const DEFAULT_CHANGE_REQUEST ='Limit each student to 2 event bookings';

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

export function auctionOpeningBid(_price: number): number {
  return 10;
}

export function mortgageReceive(price: number): number {
  return Math.floor(price * MORTGAGE_RECEIVE_MULTIPLIER);
}

export function redeemCost(price: number): number {
  return mortgageReceive(price) + MORTGAGE_REDEEM_INTEREST;
}

/** What one upgrade costs. The same at every tier, so the price is easy to hold in mind. */
export function upgradeCost(price: number): number {
  return Math.floor(price * UPGRADE_COST_MULTIPLIER);
}

/** What taking one tier back off returns: half of what that tier cost to build. */
export function upgradeRefund(price: number): number {
  return Math.floor(upgradeCost(price) * UPGRADE_REFUND_MULTIPLIER);
}

/** Everything a team would get back by taking a component all the way to Base. */
export function totalUpgradeRefund(price: number, level: number): number {
  return upgradeRefund(price) * clampUpgradeLevel(level);
}

/** Rent for a component at a given tier, before market, cards and the cap. */
export function upgradedRent(rent: number, level: number): number {
  const multiplier = UPGRADE_RENT_MULTIPLIERS[clampUpgradeLevel(level)] ?? 1;
  return Math.floor(rent * multiplier);
}

/** Keeps a level inside 0..UPGRADE_MAX_LEVEL, whatever a stored room holds. */
export function clampUpgradeLevel(level: number | undefined): number {
  if (!Number.isFinite(level ?? 0)) return 0;
  return Math.min(UPGRADE_MAX_LEVEL, Math.max(0, Math.trunc(level ?? 0)));
}

/** The tier name for a level, for every screen that shows one. */
export function upgradeTierName(level: number): UpgradeTier {
  return UPGRADE_TIERS[clampUpgradeLevel(level)] ?? UPGRADE_TIERS[0];
}
