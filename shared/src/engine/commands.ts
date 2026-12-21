import type {
  LedgerReason,
  SubmissionStep,
  PowerCard,
  Question,
  Side,
  TeamId,
  ThreadId,
  TileIndex,
  TradeSide,
  UserId,
} from '../types.js';

/** Everything a client may ask the engine to do. */
export type Command =
  // Lobby and stage control
  | { type: 'ADD_TEAM'; teamId: TeamId; name: string; members?: string[] }
  | { type: 'REMOVE_TEAM'; teamId: TeamId }
  | { type: 'READMIT_TEAM'; teamId: TeamId }
  | { type: 'SET_CONNECTED'; teamId: TeamId; connected: boolean }
  /** restart: after a game has ended, wipe the room and start a fresh game with the same teams. */
  | { type: 'START_PLAY'; restart?: boolean }
  | { type: 'END_PLAY' }
  /** Back to LOBBY with the same teams: money, tiles, cards, judging and scores all cleared. */
  | { type: 'RESET_ROOM' }
  | { type: 'SET_MAX_TEAMS'; maxTeams: number }
  | { type: 'SET_MAX_COMPONENT_HOLDERS'; maxHolders: number | null }
  | { type: 'SET_EDGE_PINS_INSIDE'; enabled: boolean }
  | { type: 'SET_UPGRADE_MODE'; enabled: boolean }
  | { type: 'UPGRADE_COMPONENT'; teamId: TeamId; index: TileIndex }
  | { type: 'DOWNGRADE_COMPONENT'; teamId: TeamId; index: TileIndex }
  /** Replaces the room's question bank. The server validates it first. */
  | { type: 'LOAD_QUESTIONS'; questions: Question[] }
  | { type: 'SET_STAGE'; stage: 'BRIEFING' | 'PLANNING' | 'CHANGE' | 'DEMO' | 'RESULTS' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  // Turn flow
  | { type: 'ROLL'; teamId: TeamId }
  | { type: 'USE_REROLL'; teamId: TeamId }
  | { type: 'KEEP_ROLL'; teamId: TeamId }
  | { type: 'USE_HINT'; teamId: TeamId }
  | { type: 'ANSWER'; teamId: TeamId; option: number }
  | { type: 'BUY'; teamId: TeamId }
  /** Correct answer, enough cash: hand the component to an auction instead of buying it. */
  | { type: 'PASS_BUY'; teamId: TeamId }
  /** Correct answer but not enough cash: end the turn with no auction. */
  | { type: 'SKIP_BUY'; teamId: TeamId }
  | { type: 'BID'; teamId: TeamId; amount: number }
  | { type: 'RENT_CHOICE'; teamId: TeamId; choice: 'pay' | 'duel' | 'shield' }
  | { type: 'MYSTERY_CHOICE'; teamId: TeamId; accept: boolean }
  | { type: 'DISCARD_CARD'; teamId: TeamId; card: PowerCard }
  | { type: 'HACKATHON_ANSWER'; teamId: TeamId; option: number }
  | { type: 'END_TURN'; teamId: TeamId }
  // Property management
  | { type: 'MORTGAGE'; teamId: TeamId; index: TileIndex }
  | { type: 'REDEEM'; teamId: TeamId; index: TileIndex }
  | { type: 'ARM_DOUBLE_RENT'; teamId: TeamId }
  | { type: 'USE_JAIL_PASS'; teamId: TeamId }
  | { type: 'DECLARE_BANKRUPTCY'; teamId: TeamId }
  | { type: 'SET_TEAM_COLOUR'; teamId: TeamId; colour: string }
  // Trading
  | { type: 'SEND_TRADE'; teamId: TeamId; toTeamId: TeamId; from: TradeSide; to: TradeSide; note?: string }
  | { type: 'CANCEL_TRADE'; teamId: TeamId; threadId: ThreadId }
  | { type: 'ACCEPT_TRADE'; teamId: TeamId; threadId: ThreadId }
  | { type: 'REJECT_TRADE'; teamId: TeamId; threadId: ThreadId }
  | { type: 'COUNTER_TRADE'; teamId: TeamId; threadId: ThreadId; from: TradeSide; to: TradeSide; note?: string }
  | { type: 'BROADCAST_OFFER'; teamId: TeamId; items: TradeSide; askingCash: number; note?: string }
  | { type: 'BROADCAST_RESPOND'; teamId: TeamId; threadId: ThreadId; cash: number; accepted: boolean }
  | { type: 'BROADCAST_PICK'; teamId: TeamId; threadId: ThreadId; responderId: TeamId }
  // Building and judging
  | { type: 'SUBMIT_PRODUCT_PLAN'; teamId: TeamId; plan: string }
  | { type: 'SUBMIT_PLAN_DESIGN'; teamId: TeamId; index: TileIndex; plan: string; design: string }
  | { type: 'SUBMIT_BUILD'; teamId: TeamId; index: TileIndex; buildLink: string; buildPrompts: string; testNormal: string; testFailure: string }
  | { type: 'SET_EXPLAIN_MEMBER'; teamId: TeamId; index: TileIndex; memberId: string }
  | { type: 'JUDGE_APPROVE'; judgeId: UserId; teamId: TeamId; index: TileIndex }
  | { type: 'JUDGE_RETURN'; judgeId: UserId; teamId: TeamId; index: TileIndex; comment: string }
  | { type: 'JUDGE_SCORE'; judgeId: UserId; teamId: TeamId; index: TileIndex; marks: Partial<Record<SubmissionStep, number>>; passTestYes: boolean }
  | { type: 'JUDGE_CHANGE_SCORE'; judgeId: UserId; teamId: TeamId; marks: number }
  | { type: 'JUDGE_VERIFY_TWIST'; judgeId: UserId; teamId: TeamId; count: number }
  | { type: 'JUDGE_CONFIRM_COMBO'; judgeId: UserId; teamId: TeamId; comboId: string; confirmed: boolean }
  | { type: 'JUDGE_DEMO_SCORE'; judgeId: UserId; teamId: TeamId; marks: number }
  | { type: 'SET_CHANGE_REQUEST'; text: string }
  // Side quests
  | { type: 'POST_QUEST'; text: string; reward: number }
  | { type: 'CLAIM_QUEST'; teamId: TeamId; questId: string }
  | { type: 'AWARD_QUEST'; questId: string; teamId: TeamId }
  | { type: 'REJECT_QUEST_CLAIM'; questId: string; teamId: TeamId }
  | { type: 'CANCEL_QUEST'; questId: string }
  // Host corrections
  | { type: 'HOST_ADJUST_CASH'; teamId: TeamId; delta: number; detail: string }
  // Time
  | { type: 'TICK' };

export type CommandType = Command['type'];

/** The wrapper the transport layer adds around every command. */
export interface Envelope {
  commandId: string;
  token: string;
  roomId: string;
  command: Command;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export type GameEvent =
  | { type: 'TEAM_ADDED'; teamId: TeamId; name: string }
  | { type: 'TEAM_REMOVED'; teamId: TeamId }
  | { type: 'TEAM_READMITTED'; teamId: TeamId }
  | { type: 'PLAY_STARTED'; order: TeamId[] }
  | { type: 'PLAY_ENDED' }
  | { type: 'STAGE_CHANGED'; stage: string }
  | { type: 'PAUSED' }
  | { type: 'RESUMED' }
  | { type: 'ROUND_STARTED'; round: number }
  | { type: 'TURN_STARTED'; teamId: TeamId; round: number }
  | { type: 'TURN_ENDED'; teamId: TeamId }
  | { type: 'DICE_ROLLED'; teamId: TeamId; dice: [number, number]; rerolled: boolean }
  | { type: 'MOVED'; teamId: TeamId; from: TileIndex; to: TileIndex; passedStart: boolean }
  | { type: 'CASH_CHANGED'; teamId: TeamId; delta: number; reason: LedgerReason; detail: string }
  | { type: 'QUESTION_ASKED'; teamId: TeamId; kind: string; index: TileIndex }
  | { type: 'ANSWERED'; teamId: TeamId; correct: boolean }
  | { type: 'HINT_USED'; teamId: TeamId; removed: number }
  | { type: 'BOUGHT'; teamId: TeamId; index: TileIndex; price: number }
  | { type: 'AUCTION_STARTED'; index: TileIndex; openingBid: number; excluded: TeamId | null }
  | { type: 'BUY_SKIPPED'; teamId: TeamId; index: TileIndex }
  | { type: 'BID_PLACED'; teamId: TeamId; amount: number }
  | { type: 'AUCTION_WON'; teamId: TeamId; index: TileIndex; amount: number }
  | { type: 'AUCTION_PASSED'; index: TileIndex }
  | { type: 'RENT_DUE'; teamId: TeamId; creditorId: TeamId; index: TileIndex; amount: number }
  | { type: 'RENT_PAID'; teamId: TeamId; creditorId: TeamId; amount: number }
  | { type: 'SHIELD_USED'; teamId: TeamId }
  | { type: 'DUEL_RESULT'; teamId: TeamId; won: boolean }
  | { type: 'MORTGAGED'; teamId: TeamId; index: TileIndex; received: number }
  | { type: 'REDEEMED'; teamId: TeamId; index: TileIndex; cost: number }
  | { type: 'UPGRADED'; teamId: TeamId; index: TileIndex; level: number; cost: number }
  | {
      type: 'DOWNGRADED';
      teamId: TeamId;
      index: TileIndex;
      level: number;
      refund: number;
      /** True when a debt settlement sold the tier off rather than the owner. */
      forced: boolean;
    }
  | { type: 'CARD_DRAWN'; teamId: TeamId; card: PowerCard }
  | { type: 'CARD_USED'; teamId: TeamId; card: PowerCard }
  | { type: 'CARD_DISCARDED'; teamId: TeamId; card: PowerCard }
  | { type: 'DOUBLE_RENT_ARMED'; teamId: TeamId }
  | { type: 'CHANCE_DRAWN'; teamId: TeamId; cardId: string }
  | { type: 'MYSTERY_RESULT'; teamId: TeamId; mystery: string; detail: string }
  | { type: 'TWIST_RECEIVED'; teamId: TeamId; twist: string }
  | { type: 'MISSION_ASSIGNED'; teamId: TeamId }
  | { type: 'GLITCH_JUMP'; teamId: TeamId; to: TileIndex }
  | { type: 'HACKATHON_STARTED'; questionId: string }
  | { type: 'HACKATHON_WON'; teamId: TeamId; amount: number }
  | { type: 'HACKATHON_ENDED'; winnerId: TeamId | null }
  | { type: 'DEBT_OPENED'; teamId: TeamId; amount: number; creditorId: TeamId | null }
  | { type: 'DEBT_SETTLED'; teamId: TeamId; paid: number; shortfall: number }
  | { type: 'BANKRUPT'; teamId: TeamId }
  | { type: 'TRADE_SENT'; threadId: ThreadId; fromTeamId: TeamId; toTeamId: TeamId | 'ALL' }
  | { type: 'TRADE_COUNTERED'; threadId: ThreadId; teamId: TeamId }
  | { type: 'TRADE_ACCEPTED'; threadId: ThreadId }
  | { type: 'TRADE_REJECTED'; threadId: ThreadId }
  | { type: 'TRADE_CANCELLED'; threadId: ThreadId; reason: string }
  | { type: 'TRADE_EXPIRED'; threadId: ThreadId }
  | { type: 'BROADCAST_RESPONDED'; threadId: ThreadId; teamId: TeamId; cash: number }
  | { type: 'MARKET_SHIFTED'; high: Side; low: Side }
  | { type: 'NET_WORTH_FROZEN'; values: Record<TeamId, number> }
  | { type: 'MISSION_CHECKED'; teamId: TeamId; achieved: boolean }
  | { type: 'HOST_CORRECTION'; teamId: TeamId; delta: number; detail: string; by?: UserId }
  | { type: 'SUBMISSION_SENT'; teamId: TeamId; index: TileIndex; step: string }
  | { type: 'SUBMISSION_APPROVED'; teamId: TeamId; index: TileIndex; auto: boolean }
  | { type: 'SUBMISSION_RETURNED'; teamId: TeamId; index: TileIndex; comment: string }
  | { type: 'SUBMISSION_SCORED'; teamId: TeamId; index: TileIndex; total: number; passed: boolean }
  | { type: 'CHANGE_REQUEST_SET'; text: string }
  | { type: 'PRODUCT_PLAN_SENT'; teamId: TeamId }
  | { type: 'ROOM_RESET'; gameNumber: number }
  | { type: 'MAX_TEAMS_SET'; maxTeams: number }
  | { type: 'MAX_COMPONENT_HOLDERS_SET'; maxHolders: number | null }
  | { type: 'EDGE_PINS_INSIDE_SET'; enabled: boolean }
  | { type: 'UPGRADE_MODE_SET'; enabled: boolean }
  | { type: 'QUESTIONS_LOADED'; count: number }
  | { type: 'RATE_LIMITED'; teamId: TeamId; turns: number }
  | { type: 'RATE_LIMIT_BLOCKED'; teamId: TeamId; index: TileIndex }
  | { type: 'COMPONENT_RETIRED'; teamId: TeamId; index: TileIndex }
  | { type: 'RENT_WAIVED'; teamId: TeamId; creditorId: TeamId; index: TileIndex }
  | { type: 'PROMPT_INJECTION'; teamId: TeamId; attackerId: TeamId }
  | { type: 'OPEN_SOURCE_PAID'; teamId: TeamId; amount: number; sides: number }
  | { type: 'PREMIUM_PLAN_PAID'; teamId: TeamId; total: number }
  | { type: 'QUEST_POSTED'; questId: string; text: string; reward: number }
  | { type: 'QUEST_CLAIMED'; questId: string; teamId: TeamId }
  | { type: 'QUEST_CLAIM_REJECTED'; questId: string; teamId: TeamId }
  | { type: 'QUEST_COMPLETED'; questId: string; teamId: TeamId; reward: number }
  | { type: 'QUEST_CANCELLED'; questId: string }
  | { type: 'JUDGE_MARKS_SET'; teamId: TeamId; detail: string };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type EngineErrorCode =
  | 'WRONG_STAGE'
  | 'WRONG_PHASE'
  | 'NOT_YOUR_TURN'
  | 'UNKNOWN_TEAM'
  | 'TEAM_REMOVED'
  | 'NOT_A_COMPONENT'
  | 'NOT_OWNED'
  | 'NOT_YOURS'
  | 'ALREADY_OWNED'
  | 'ALREADY_MORTGAGED'
  | 'NOT_MORTGAGED'
  | 'UPGRADES_OFF'
  | 'MAX_LEVEL'
  | 'NOT_UPGRADED'
  | 'MUST_DOWNGRADE'
  | 'LOCKED'
  | 'INSUFFICIENT_FUNDS'
  | 'NO_SUCH_CARD'
  | 'CARD_LIMIT'
  | 'ALREADY_ARMED'
  | 'BID_TOO_LOW'
  | 'CANNOT_BID'
  | 'NO_AUCTION'
  | 'HAS_BUILD_RIGHT'
  | 'ROOM_FULL'
  | 'NOT_ENOUGH_TEAMS'
  | 'DUPLICATE_TEAM'
  | 'PAUSED'
  | 'IN_DEBT'
  | 'NO_DEBT'
  | 'TRADE_NOT_FOUND'
  | 'TRADE_INVALID'
  | 'TRADE_SLOT_TAKEN'
  | 'ALREADY_COUNTERED'
  | 'ALREADY_RESPONDED'
  | 'ALREADY_ATTEMPTED'
  | 'HOLDS_HIGHEST_BID'
  | 'INVALID_INPUT'
  | 'NO_BUILD_RIGHT'
  | 'SUBMISSIONS_LOCKED'
  | 'NEEDS_APPROVAL'
  | 'INVALID_COLOUR'
  | 'COLOUR_TAKEN'
  | 'RATE_LIMITED'
  | 'MUST_ROLL_AGAIN'
  | 'CAN_AFFORD'
  | 'NOT_FOUND';

export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

export type ApplyResult =
  | { ok: true; state: import('../types.js').RoomState; events: GameEvent[] }
  | { ok: false; error: EngineError };
