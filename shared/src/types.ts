/** Core domain types for Tech Monopoly. */

// ---------------------------------------------------------------------------
// Identifiers
// ---------------------------------------------------------------------------

export type EventId = string;
export type RoomId = string;
export type TeamId = string;
export type UserId = string;
export type CommandId = string;
export type QuestionId = string;
export type ThreadId = string;

/** Board index, 0-39. */
export type TileIndex = number;

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

export type Side = 'ACCESS' | 'CORE' | 'ENGAGE' | 'INSIGHT';

export type MysteryKind =
  | 'chance'
  | 'treasure'
  | 'mystery_box'
  | 'hacker_attack'
  | 'server_glitch'
  | 'secret_mission';

export type CornerKind = 'start' | 'debug_jail' | 'hackathon' | 'tax_audit';

export interface ComponentTile {
  index: TileIndex;
  kind: 'component';
  name: string;
  side: Side;
  weight: 1 | 2 | 3 | 4 | 5;
  price: number;
  rent: number;
  passTest: string;
  emoji: string;
}

export interface MysteryTile {
  index: TileIndex;
  kind: 'mystery';
  name: string;
  mystery: MysteryKind;
  emoji: string;
}

export interface CornerTile {
  index: TileIndex;
  kind: 'corner';
  name: string;
  corner: CornerKind;
  emoji: string;
}

export type Tile = ComponentTile | MysteryTile | CornerTile;

// ---------------------------------------------------------------------------
// Stages and phases
// ---------------------------------------------------------------------------

export type Stage =
  | 'LOBBY'
  | 'BRIEFING'
  | 'PLANNING'
  | 'PLAY'
  | 'CHANGE'
  | 'DEMO'
  | 'RESULTS';

export type TurnPhase =
  | 'TURN_START'
  | 'ROLL'
  | 'REROLL_PROMPT'
  | 'MOVE'
  | 'RESOLVE'
  | 'CARD_DISCARD'
  | 'TURN_END';

/** What the resolving team is currently being asked, inside RESOLVE. */
export type ResolveKind =
  | 'buy_question'
  | 'buy_or_pass'
  | 'auction'
  | 'rent_choice'
  | 'duel_question'
  | 'penalty_question'
  | 'mystery_choice'
  | 'hackathon';

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

export type Role = 'host' | 'judge' | 'team' | 'spectator';

export interface Session {
  token: string;
  role: Role;
  roomId?: RoomId;
  teamId?: TeamId;
  userId: UserId;
}

// ---------------------------------------------------------------------------
// Power cards
// ---------------------------------------------------------------------------

export type PowerCard = 'shield' | 'double_rent' | 'jail_pass' | 'hint' | 'reroll';

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

export type TeamStatus = 'active' | 'bankrupt' | 'removed';

export interface Team {
  id: TeamId;
  name: string;
  members: string[];
  cash: number;
  position: TileIndex;
  cards: PowerCard[];
  /** True while a Double Rent card is armed for this team. */
  armedDouble: boolean;
  /** Secret mission id, or null if the team has not visited Secret Mission. */
  mission: MissionId | null;
  missionAchieved: boolean;
  /** Client Twist requirements received, at most MAX_TWISTS_PER_TEAM. */
  twists: string[];
  status: TeamStatus;
  /** Turn order index, fixed once the room starts. */
  order: number;
  /** Optional custom hex color chosen by the team in the lobby. */
  colour?: string;
  connected: boolean;
  /** Counters used by secret missions and tie-breaks. */
  duelsWon: number;
  correctAnswers: number;
  tradesCompleted: number;
  /** The overall product plan sent during PLANNING. Required by the event, not scored. */
  productPlan?: string;
  /** API Rate Limit card: own turns left on which the team may not buy. */
  rateLimitTurns?: number;
  /** After a bankruptcy: own turns left on which the team pays no rent. */
  protectedTurns?: number;
}

export type MissionId =
  | 'own_three_sides'
  | 'build_rights_all_sides'
  | 'cash_500'
  | 'completed_trade'
  | 'won_two_duels'
  | 'two_passed_features';

// ---------------------------------------------------------------------------
// Ownership
// ---------------------------------------------------------------------------

export type OwnershipVia = 'buy' | 'auction' | 'trade';

export interface OwnershipRecord {
  teamId: TeamId;
  via: OwnershipVia;
  at: number;
  /** Previous holder when transferred via trade. */
  fromTeamId?: TeamId;
}

export interface PropertyState {
  index: TileIndex;
  ownerId: TeamId | null;
  mortgaged: boolean;
  /** Locked while a rent resolution is in flight. */
  locked: boolean;
  /**
   * Upgrade tier, 0 to UPGRADE_MAX_LEVEL. Only ever above 0 in upgrade mode.
   * Absent in rooms saved before the mode existed, so always read it through
   * `componentLevel`, never directly.
   */
  level?: number;
  /**
   * Total number of times this component has been acquired/transferred (initial
   * buy or auction win = 1, plus +1 for each completed trade or re-buy after
   * team removal). Always read through `componentHoldersUsed`.
   */
  holdersUsed?: number;
  /** Ordered log of every team that has held this component. */
  ownerHistory?: OwnershipRecord[];
}

// ---------------------------------------------------------------------------
// Turn, auction, debt
// ---------------------------------------------------------------------------

export interface Turn {
  round: number;
  teamId: TeamId;
  phase: TurnPhase;
  /** Epoch milliseconds when the current phase times out. */
  deadline: number;
  dice: [number, number] | null;
  /** True once a Re-roll card has been spent this turn. */
  rerolled: boolean;
  /** True after a doubles bonus roll has been used this turn. */
  bonusRollUsed?: boolean;
  /** True when an API Rate Limit card stops this team buying this turn. */
  rateLimited?: boolean;
  /** True when bankruptcy protection waives rent this turn. */
  protected?: boolean;
  resolve: ResolveState | null;
  /** A third card waiting to be kept or discarded. */
  pendingCard: PowerCard | null;
}

export interface ResolveState {
  kind: ResolveKind;
  index: TileIndex;
  questionId?: QuestionId;
  /** Server-side shuffle of the option order; clients see options in this order. */
  optionOrder?: number[];
  /** Positions in optionOrder removed by a Hint card. */
  hiddenOptions?: number[];
  /** True once a Hint has been spent on this question. */
  hintUsed?: boolean;
  /** Rent owed, once computed. */
  rentAmount?: number;
  /** Team the rent is owed to; fixed when the rent arises. */
  creditorId?: TeamId;
  /** True after the visitor loses a duel. */
  duelFailed?: boolean;
  /** Cost of an optional mystery purchase. */
  cost?: number;
  /** Which mystery tile is being resolved. */
  mystery?: MysteryKind;
  /** Penalty owed after a failed bug or security question. */
  penaltyAmount?: number;
  penaltyReason?: LedgerReason;
}

export interface Auction {
  index: TileIndex;
  /**
   * A team barred from bidding, or null when everyone may bid. The landing
   * team bids like any other, except when a Rate Limit stops it buying.
   */
  excludedTeamId: TeamId | null;
  openingBid: number;
  highestBid: number | null;
  highestBidderId: TeamId | null;
  deadline: number;
}

export interface Debt {
  teamId: TeamId;
  creditorId: TeamId | null;
  amount: number;
  deadline: number;
  reason: LedgerReason;
  /** Rent debt only: the component to unlock once the debt closes. */
  lockedIndex?: TileIndex;
}

// ---------------------------------------------------------------------------
// Trading
// ---------------------------------------------------------------------------

export interface TradeSide {
  cash: number;
  components: TileIndex[];
  cards: PowerCard[];
}

export type TradeStatus =
  | 'open'
  | 'countered'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'expired';

export interface TradeThread {
  id: ThreadId;
  fromTeamId: TeamId;
  toTeamId: TeamId | 'ALL';
  from: TradeSide;
  to: TradeSide;
  note: string;
  status: TradeStatus;
  deadline: number;
  counters: number;
  /** True for a debtor's emergency broadcast. */
  broadcast: boolean;
  /** Responses to a broadcast, keyed by responding team. */
  responses: BroadcastResponse[];
}

export interface BroadcastResponse {
  teamId: TeamId;
  cash: number;
  accepted: boolean;
  at: number;
}

// ---------------------------------------------------------------------------
// Building and judging
// ---------------------------------------------------------------------------

export type SubmissionStatus =
  | 'NOT_STARTED'
  | 'PLAN_DESIGN_SENT'
  | 'APPROVED'
  | 'RETURNED'
  | 'BUILD_SENT'
  | 'SCORED';

export interface Submission {
  teamId: TeamId;
  index: TileIndex;
  status: SubmissionStatus;
  plan: string;
  design: string;
  buildLink: string;
  buildPrompts: string;
  testNormal: string;
  testFailure: string;
  explainMemberId: string | null;
  submittedAt: number | null;
  approvedAt: number | null;
  autoApproved: boolean;
  judgeComment: string;
  marks: Partial<Record<SubmissionStep, number>>;
  passTestYes: boolean;
  scoredByJudgeId: UserId | null;
  history: SubmissionHistoryEntry[];
}

export type SubmissionStep = 'plan' | 'design' | 'build' | 'test' | 'explain';

export interface SubmissionHistoryEntry {
  at: number;
  judgeId: UserId;
  action: string;
  detail: string;
}

export interface Score {
  teamId: TeamId;
  top3: number;
  change: number;
  combos: number;
  twist: number;
  mission: number;
  buildRaw: number;
  build: number;
  netWorth: number;
  wealth: number;
  provisional: number;
  demo: number;
  final: number;
  passedFeatures: number;
}

/** Marks a judge awards outside a single feature. */
export interface TeamScoring {
  changeMarks: number;
  twistsVerified: number;
  combosConfirmed: string[];
  demoMarks: number;
}

export interface Combo {
  id: string;
  name: string;
  components: [TileIndex, TileIndex, TileIndex];
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export type QuestionType = 'buy' | 'bug' | 'security' | 'hackathon';

export interface Question {
  id: QuestionId;
  type: QuestionType;
  componentIndex?: TileIndex;
  room: RoomId | 'any';
  text: string;
  options: [string, string, string, string];
  /** Index into options. Never sent to a client before resolution. */
  answer: number;
}

/** A question as a client may see it: no answer. */
export interface PublicQuestion {
  id: QuestionId;
  type: QuestionType;
  text: string;
  options: string[];
  /** Server-side shuffle mapping is applied before sending. */
  hiddenOptions: number[];
  deadline: number;
}

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------

export type LedgerReason =
  | 'start_bonus'
  | 'buy'
  | 'auction_win'
  | 'mortgage'
  | 'redeem'
  | 'upgrade'
  | 'downgrade'
  | 'rent'
  | 'tax_audit'
  | 'debug_jail'
  | 'hacker_attack'
  | 'hackathon_reward'
  | 'chance'
  | 'bug_bounty'
  | 'mystery_box'
  | 'black_market'
  | 'trade'
  | 'debt_settlement'
  | 'bankruptcy'
  | 'prompt_injection'
  | 'side_quest'
  | 'host_correction';

export interface LedgerEntry {
  seq: number;
  at: number;
  roomId: RoomId;
  teamId: TeamId;
  delta: number;
  balanceAfter: number;
  reason: LedgerReason;
  detail: string;
}

// ---------------------------------------------------------------------------
// Market
// ---------------------------------------------------------------------------

export type MarketMultipliers = Record<Side, number>;

// ---------------------------------------------------------------------------
// Room and event
// ---------------------------------------------------------------------------

export interface ChatMessage {
  id: string;
  roomId: RoomId;
  teamId: TeamId | null;
  authorName: string;
  text: string;
  at: number;
  deleted: boolean;
}

export interface RoomSettings {
  maxTeams: number;
  privateRoom: boolean;
  turnLimitSeconds: number;
  startingCash: number;
  /** A practice room: a short game, left out of the event standings, and hosts may reset it. */
  practice?: boolean;
  /** Rounds before play ends. Unset: rounds continue until the play clock cutoff. */
  maxRounds?: number;
  /**
   * Component upgrade mode. The host switches it on before play starts; it
   * cannot change once a game is running. Off: the classic side-bonus rules.
   */
  upgrades?: boolean;
  /**
   * Maximum total holders (including initial buyer and all past owners) a
   * component may have across the game. Unset uses the default `n - 2` rule
   * (4 holders = 1 buy + 3 trades for a 6-team room).
   */
  maxComponentHolders?: number;
  /**
   * Edge player token placement. True (default): edge tile pins rest along the
   * inner perimeter of the board centre pointing to their tile; corner pins
   * stay inside the corner boxes. False: all pins rest inside the tiles.
   */
  edgePinsInside?: boolean;
}

export type SideQuestStatus = 'open' | 'done' | 'cancelled';

/** A quick challenge the host posts during PLAY. The first team the host approves wins the reward. */
export interface SideQuest {
  id: string;
  text: string;
  reward: number;
  status: SideQuestStatus;
  /** Teams that say they have done it, waiting for the host. */
  claims: TeamId[];
  winnerId: TeamId | null;
  postedAt: number;
}

export interface RoomState {
  id: RoomId;
  eventId: EventId;
  name: string;
  stage: Stage;
  settings: RoomSettings;
  teams: Record<TeamId, Team>;
  turnOrder: TeamId[];
  properties: Record<TileIndex, PropertyState>;
  turn: Turn | null;
  auction: Auction | null;
  debts: Record<TeamId, Debt>;
  trades: TradeThread[];
  market: MarketMultipliers;
  marketShifted: boolean;
  chanceDeck: string[];
  submissions: Record<string, Submission>;
  scoring: Record<TeamId, TeamScoring>;
  chat: ChatMessage[];
  ledger: LedgerEntry[];
  /** Epoch ms when PLAY started, or null. */
  playStartedAt: number | null;
  /** Accumulated paused milliseconds, excluded from the play clock. */
  pausedMs: number;
  pausedAt: number | null;
  paused: boolean;
  netWorthFrozen: Record<TeamId, number> | null;
  hackathon: HackathonState | null;
  /** The room's question bank. Answers are stripped before anything is sent to a client. */
  questions: Question[];
  /** Question ids already used in this room; the pool resets once exhausted. */
  usedQuestionIds: QuestionId[];
  /** Number of random draws taken, so a restored room resumes the same sequence. */
  rngCalls: number;
  changeRequest: string | null;
  seed: string;
  /** Host-posted side quests. Missing in rooms saved before side quests existed. */
  sideQuests?: SideQuest[];
  /** How many games this room has played, counting the one in progress. */
  gameNumber?: number;
}

export interface HackathonState {
  questionId: QuestionId;
  deadline: number;
  attempted: TeamId[];
  winnerId: TeamId | null;
}

export interface EventState {
  id: EventId;
  name: string;
  stage: Stage;
  rooms: RoomId[];
  changeRequest: string | null;
}
