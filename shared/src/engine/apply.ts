import { BOARD, COMPONENTS, componentAt, tileAt } from '../board.js';
import {
  AUCTION_BID_INCREMENT,
  BOARD_SIZE,
  BUG_BOUNTY_REWARD,
  CHANCE_DECK,
  DEBUG_JAIL_PENALTY,
  DICE_FACES,
  HACKATHON_REWARD,
  HACKATHON_SECONDS,
  HACKER_ATTACK_PENALTY,
  MAX_CARDS_PER_TEAM,
  MAX_COMPONENT_HOLDERS,
  MAX_TEAMS_LIMIT,
  MIN_COMPONENT_HOLDERS,
  MIN_TEAMS_TO_START,
  OPEN_SOURCE_PER_SIDE,
  PREMIUM_PLAN_FEE,
  PROMPT_INJECTION_PENALTY,
  RATE_LIMIT_TURNS,
  SIDE_QUEST_MAX_OPEN,
  SIDE_QUEST_MAX_REWARD,
  SIDE_QUEST_MIN_REWARD,
  SIDE_QUEST_TEXT_MAX_LENGTH,
  MYSTERY_BOX_CASH_LARGE,
  MYSTERY_BOX_CASH_SMALL,
  MYSTERY_BOX_COST,
  MYSTERY_BOX_ODDS,
  PASS_START_BONUS,
  PHASE_SECONDS,
  MOVE_ALLOWANCE_BASE_MS,
  MOVE_ALLOWANCE_PER_SQUARE_MS,
  POWER_CARDS,
  TAX_AUDIT_AMOUNT,
  PRODUCT_PLAN_MAX_LENGTH,
  STAGE_ORDER,
  TRADE_OFFER_SECONDS,
  TURN_BUDGET_SECONDS,
  UPGRADE_MAX_LEVEL,
  auctionOpeningBid,
  upgradeCost,
  upgradeRefund,
  upgradeTierName,
  redeemCost,
} from '../config.js';
import type {
  LedgerReason,
  MissionId,
  PowerCard,
  RoomState,
  TeamId,
  TileIndex,
  TradeSide,
} from '../types.js';
import { MISSIONS } from './content.js';
import {
  EngineError,
  type ApplyResult,
  type Command,
  type EngineErrorCode,
  type GameEvent,
} from './commands.js';
import {
  autoSettleDebt,
  canRaiseFunds,
  charge,
  forceSettleDebt,
  isInDebt,
  markBankrupt,
  mortgage,
} from './payments.js';
import { drawQuestion, findQuestion, isCorrect, wrongPositions } from './questions.js';
import { loadQuestions } from '../questions.js';
import { computeRent } from './rent.js';
import { createRng, weightedPick, type Rng } from './rng.js';
import {
  activeTeams,
  availableCash,
  createTeam,
  credit,
  isComponentTradeLocked,
  netWorth,
  neutralMarket,
  ownedBy,
  property,
  recordComponentHolder,
  refillChanceDeck,
  componentLevel,
  setComponentLevel,
  stripUpgrades,
  setOwner,
  sidesOwned,
  sidesWithBuildRight,
  team,
  upgradesOn,
} from './state.js';
import {
  autoApproveDue,
  judgeApprove,
  judgeChangeScore,
  judgeConfirmCombo,
  judgeDemoScore,
  judgeReturn,
  judgeScore,
  judgeVerifyTwist,
  setExplainMember,
  submitBuild,
  submitPlanDesign,
} from './judging.js';
import { emptySide, executeTrade, validateTrade } from './trading.js';
import {
  applyMarketShift,
  beginTurn,
  canStartRound,
  mustRollAgain,
  nextTeamInRound,
  playElapsedMs,
  setPhase,
} from './turn.js';

function fail(code: EngineErrorCode, message: string): never {
  throw new EngineError(code, message);
}

/**
 * The single entry point into the game rules.
 * Pure: it clones the state, never performs I/O, and takes its clock and
 * randomness from the caller so a seed replays a game exactly.
 */
/**
 * Guard against a rules cycle looping forever inside one command. Resolving a
 * tile can legitimately chain (a Server Glitch resolves another tile, a rent
 * can end a turn), but never thousands of times.
 */
const MAX_RESOLUTION_STEPS = 500;
let resolutionSteps = 0;

class ResolutionLoop extends Error {
  constructor(detail: string) {
    super(`The rules looped without settling: ${detail}`);
    this.name = 'ResolutionLoop';
  }
}

function step(detail: string): void {
  resolutionSteps += 1;
  if (resolutionSteps > MAX_RESOLUTION_STEPS) throw new ResolutionLoop(detail);
}

export function apply(state: RoomState, command: Command, now: number, rng?: Rng): ApplyResult {
  const next: RoomState = structuredClone(state);
  const random = rng ?? createRng(next.seed, next.rngCalls);
  const drawnBefore = random.calls;
  const events: GameEvent[] = [];
  resolutionSteps = 0;
  try {
    handle(next, command, now, random, events);
  } catch (error) {
    if (error instanceof EngineError) return { ok: false, error };
    throw error;
  }
  // Count only this command's draws, so a caller may reuse one generator for
  // the whole room instead of rebuilding it from the seed every time.
  next.rngCalls = state.rngCalls + (random.calls - drawnBefore);
  return { ok: true, state: next, events };
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

function handle(s: RoomState, c: Command, now: number, rng: Rng, ev: GameEvent[]): void {
  // A reset clears the pause along with everything else, and host/organiser
  // admin controls (removing/re-admitting teams, cash adjustments, ending play)
  // should still work while the room is paused.
  const allowedWhilePaused =
    c.type === 'RESUME' ||
    c.type === 'PAUSE' ||
    c.type === 'RESET_ROOM' ||
    c.type === 'REMOVE_TEAM' ||
    c.type === 'READMIT_TEAM' ||
    c.type === 'HOST_ADJUST_CASH' ||
    c.type === 'SET_MAX_COMPONENT_HOLDERS' ||
    c.type === 'SET_EDGE_PINS_INSIDE' ||
    c.type === 'END_PLAY' ||
    c.type === 'SET_STAGE';
  if (s.paused && !allowedWhilePaused) {
    fail('PAUSED', 'The room is paused');
  }

  switch (c.type) {
    case 'ADD_TEAM':
      return addTeam(s, c.teamId, c.name, c.members ?? [], ev);
    case 'REMOVE_TEAM':
      return removeTeam(s, c.teamId, now, rng, ev);
    case 'READMIT_TEAM':
      return readmitTeam(s, c.teamId, ev);
    case 'SET_CONNECTED':
      requireTeam(s, c.teamId).connected = c.connected;
      return;
    case 'START_PLAY':
      return startPlay(s, c.restart === true, now, rng, ev);
    case 'END_PLAY':
      return endPlay(s, now, ev);
    case 'RESET_ROOM':
      return resetRoom(s, ev);
    case 'SET_MAX_TEAMS':
      return setMaxTeams(s, c.maxTeams, ev);
    case 'SET_MAX_COMPONENT_HOLDERS':
      return setMaxComponentHolders(s, c.maxHolders, ev);
    case 'SET_EDGE_PINS_INSIDE':
      s.settings.edgePinsInside = c.enabled;
      ev.push({ type: 'EDGE_PINS_INSIDE_SET', enabled: c.enabled });
      return;
    case 'SET_UPGRADE_MODE':
      return setUpgradeMode(s, c.enabled, ev);
    case 'UPGRADE_COMPONENT':
      return upgradeComponent(s, c.teamId, c.index, now, ev);
    case 'DOWNGRADE_COMPONENT':
      return downgradeComponent(s, c.teamId, c.index, now, ev);
    case 'LOAD_QUESTIONS':
      return loadQuestionBank(s, c.questions, ev);
    case 'SET_STAGE':
      // Stages only move forward, and nothing after PLAY opens before play has run.
      // A stray click can then never rewind the event or skip the board game.
      if (STAGE_ORDER.indexOf(c.stage) <= STAGE_ORDER.indexOf(s.stage)) {
        fail('WRONG_STAGE', `The room is already at ${s.stage}; stages only move forward`);
      }
      if (STAGE_ORDER.indexOf(c.stage) > STAGE_ORDER.indexOf('PLAY') && s.playStartedAt === null) {
        fail('WRONG_STAGE', 'Start play before moving past it');
      }
      // Moving on from PLAY always runs the end-of-play settlement first.
      if (s.stage === 'PLAY' && c.stage !== 'CHANGE') endPlay(s, now, ev);
      if (s.stage === 'PLAY' && c.stage === 'CHANGE') {
        endPlay(s, now, ev);
        return;
      }
      s.turn = null;
      s.stage = c.stage;
      ev.push({ type: 'STAGE_CHANGED', stage: c.stage });
      return;
    case 'PAUSE':
      if (s.paused) return;
      s.paused = true;
      s.pausedAt = now;
      ev.push({ type: 'PAUSED' });
      return;
    case 'RESUME':
      return resume(s, now, ev);
    case 'ROLL':
      return roll(s, c.teamId, now, rng, ev);
    case 'USE_REROLL':
      return useReroll(s, c.teamId, now, rng, ev);
    case 'KEEP_ROLL':
      requirePhase(s, c.teamId, 'REROLL_PROMPT');
      return moveAndResolve(s, now, rng, ev);
    case 'USE_HINT':
      return useHint(s, c.teamId, ev);
    case 'ANSWER':
      return answer(s, c.teamId, c.option, now, rng, ev);
    case 'BUY':
      return buy(s, c.teamId, now, rng, ev);
    case 'PASS_BUY':
      return passBuy(s, c.teamId, now, rng, ev);
    case 'SKIP_BUY':
      return skipBuy(s, c.teamId, now, rng, ev);
    case 'BID':
      return bid(s, c.teamId, c.amount, now, ev);
    case 'RENT_CHOICE':
      return rentChoice(s, c.teamId, c.choice, now, rng, ev);
    case 'MYSTERY_CHOICE':
      return mysteryChoice(s, c.teamId, c.accept, now, rng, ev);
    case 'DISCARD_CARD':
      return discardCard(s, c.teamId, c.card, now, rng, ev);
    case 'USE_JAIL_PASS':
      return useJailPass(s, c.teamId, now, rng, ev);
    case 'HACKATHON_ANSWER':
      return hackathonAnswer(s, c.teamId, c.option, now, rng, ev);
    case 'END_TURN':
      requirePhase(s, c.teamId, 'TURN_END');
      if (mustRollAgain(s.turn)) {
        fail('MUST_ROLL_AGAIN', 'You rolled doubles — you must roll again');
      }
      return endTurn(s, now, rng, ev);
    case 'MORTGAGE':
      return mortgageCommand(s, c.teamId, c.index, now, ev);
    case 'REDEEM':
      return redeem(s, c.teamId, c.index, now, ev);
    case 'ARM_DOUBLE_RENT':
      return armDoubleRent(s, c.teamId, ev);
    case 'DECLARE_BANKRUPTCY':
      return declareBankruptcy(s, c.teamId, now, ev);
    case 'SET_TEAM_COLOUR':
      return setTeamColour(s, c.teamId, c.colour);
    case 'SEND_TRADE':
      return sendTrade(s, c.teamId, c.toTeamId, c.from, c.to, c.note ?? '', now, rng, ev);
    case 'CANCEL_TRADE':
      return cancelTrade(s, c.teamId, c.threadId, ev);
    case 'ACCEPT_TRADE':
      return acceptTrade(s, c.teamId, c.threadId, now, ev);
    case 'REJECT_TRADE':
      return rejectTrade(s, c.teamId, c.threadId, ev);
    case 'COUNTER_TRADE':
      return counterTrade(s, c.teamId, c.threadId, c.from, c.to, c.note ?? '', now, ev);
    case 'BROADCAST_OFFER':
      return broadcastOffer(s, c.teamId, c.items, c.askingCash, c.note ?? '', now, rng, ev);
    case 'BROADCAST_RESPOND':
      return broadcastRespond(s, c.teamId, c.threadId, c.cash, c.accepted, now, ev);
    case 'BROADCAST_PICK':
      return broadcastPick(s, c.teamId, c.threadId, c.responderId, now, ev);
    case 'SUBMIT_PLAN_DESIGN':
      submitPlanDesign(s, c.teamId, c.index, c.plan, c.design, now, ev);
      return;
    case 'SUBMIT_BUILD':
      submitBuild(s, c.teamId, c.index, c, now, ev);
      return;
    case 'SET_EXPLAIN_MEMBER':
      setExplainMember(s, c.teamId, c.index, c.memberId);
      return;
    case 'JUDGE_APPROVE':
      judgeApprove(s, c.judgeId, c.teamId, c.index, now, ev);
      return;
    case 'JUDGE_RETURN':
      judgeReturn(s, c.judgeId, c.teamId, c.index, c.comment, now, ev);
      return;
    case 'JUDGE_SCORE':
      judgeScore(s, c.judgeId, c.teamId, c.index, c.marks, c.passTestYes, now, ev);
      return;
    case 'JUDGE_CHANGE_SCORE':
      judgeChangeScore(s, c.teamId, c.marks, ev);
      return;
    case 'JUDGE_VERIFY_TWIST':
      judgeVerifyTwist(s, c.teamId, c.count, ev);
      return;
    case 'JUDGE_CONFIRM_COMBO':
      judgeConfirmCombo(s, c.teamId, c.comboId, c.confirmed, ev);
      return;
    case 'JUDGE_DEMO_SCORE':
      judgeDemoScore(s, c.teamId, c.marks, ev);
      return;
    case 'SET_CHANGE_REQUEST':
      s.changeRequest = c.text;
      ev.push({ type: 'CHANGE_REQUEST_SET', text: c.text });
      return;
    case 'SUBMIT_PRODUCT_PLAN':
      return submitProductPlan(s, c.teamId, c.plan, ev);
    case 'HOST_ADJUST_CASH':
      return hostAdjustCash(s, c.teamId, c.delta, c.detail, now, ev);
    case 'POST_QUEST':
      return postQuest(s, c.text, c.reward, now, ev);
    case 'CLAIM_QUEST':
      return claimQuest(s, c.teamId, c.questId, ev);
    case 'AWARD_QUEST':
      return awardQuest(s, c.questId, c.teamId, now, ev);
    case 'REJECT_QUEST_CLAIM':
      return rejectQuestClaim(s, c.questId, c.teamId, ev);
    case 'CANCEL_QUEST':
      return cancelQuest(s, c.questId, ev);
    case 'TICK':
      return tick(s, now, rng, ev);
    default: {
      const never: never = c;
      throw new Error(`Unhandled command ${JSON.stringify(never)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

function requireTeam(s: RoomState, teamId: TeamId) {
  const t = s.teams[teamId];
  if (!t) fail('UNKNOWN_TEAM', `No team ${teamId} in this room`);
  if (t.status === 'removed') fail('TEAM_REMOVED', `${t.name} has been removed`);
  return t;
}

function requireTurn(s: RoomState, teamId: TeamId) {
  requireTeam(s, teamId);
  if (s.stage !== 'PLAY') fail('WRONG_STAGE', 'The board is only live during PLAY');
  if (!s.turn) fail('WRONG_PHASE', 'No turn is active');
  if (s.turn.teamId !== teamId) fail('NOT_YOUR_TURN', 'It is not your turn');
  return s.turn;
}

function requirePhase(s: RoomState, teamId: TeamId, phase: RoomState['turn'] extends null ? never : NonNullable<RoomState['turn']>['phase']) {
  const turn = requireTurn(s, teamId);
  if (turn.phase !== phase) fail('WRONG_PHASE', `Expected ${phase}, the turn is at ${turn.phase}`);
  return turn;
}

function requireResolve(s: RoomState, teamId: TeamId, kind: NonNullable<NonNullable<RoomState['turn']>['resolve']>['kind']) {
  const turn = requireTurn(s, teamId);
  if (turn.phase !== 'RESOLVE' || !turn.resolve || turn.resolve.kind !== kind) {
    fail('WRONG_PHASE', `Expected ${kind}, the turn is at ${turn.resolve?.kind ?? turn.phase}`);
  }
  return turn.resolve;
}

function requireNotInDebt(s: RoomState, teamId: TeamId): void {
  if (isInDebt(s, teamId)) fail('IN_DEBT', 'A team with an open debt may not spend cash');
}

// ---------------------------------------------------------------------------
// Lobby and stages
// ---------------------------------------------------------------------------

function addTeam(s: RoomState, teamId: TeamId, name: string, members: string[], ev: GameEvent[]): void {
  if (s.stage !== 'LOBBY') fail('WRONG_STAGE', 'Teams may only join in the lobby');
  const existing = s.teams[teamId];
  if (existing && existing.status !== 'removed') fail('DUPLICATE_TEAM', 'That team already exists');
  const activeCount = Object.values(s.teams).filter((t) => t.status !== 'removed').length;
  if (activeCount >= s.settings.maxTeams) fail('ROOM_FULL', 'The room is full');
  const t = createTeam(teamId, name, s.settings.startingCash);
  t.members = members;
  t.order = existing ? existing.order : Object.keys(s.teams).length;
  s.teams[teamId] = t;
  if (!s.turnOrder.includes(teamId)) s.turnOrder.push(teamId);
  ev.push({ type: 'TEAM_ADDED', teamId, name });
}

/**
 * Removing a team returns its components to the bank and drops everything it
 * held. Money it owed is not paid.
 */
function removeTeam(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  const t = s.teams[teamId];
  if (!t) fail('UNKNOWN_TEAM', `No team ${teamId} in this room`);
  for (const p of ownedBy(s, teamId)) {
    p.ownerId = null;
    p.mortgaged = false;
    p.locked = false;
    p.level = 0;
  }
  t.cards = [];
  t.armedDouble = false;
  t.status = 'removed';
  delete s.debts[teamId];
  s.trades = s.trades.filter((tr) => tr.fromTeamId !== teamId && tr.toTeamId !== teamId);
  if (s.auction?.highestBidderId === teamId) {
    s.auction.highestBid = null;
    s.auction.highestBidderId = null;
  }
  ev.push({ type: 'TEAM_REMOVED', teamId });
  if (s.turn?.teamId === teamId) endTurn(s, now, rng, ev);
}

function readmitTeam(s: RoomState, teamId: TeamId, ev: GameEvent[]): void {
  const t = s.teams[teamId];
  if (!t) fail('UNKNOWN_TEAM', `No team ${teamId} in this room`);
  t.status = t.cash > 0 ? 'active' : 'bankrupt';
  ev.push({ type: 'TEAM_READMITTED', teamId });
}

function setTeamColour(s: RoomState, teamId: TeamId, colour: string): void {
  const t = s.teams[teamId];
  if (!t) fail('UNKNOWN_TEAM', `No team ${teamId} in this room`);
  const normalized = colour.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(normalized)) {
    fail('INVALID_COLOUR', 'Color must be a 6-digit hex value');
  }
  const taken = Object.values(s.teams).some(
    (other) => other.id !== teamId && other.status !== 'removed' && other.colour?.toLowerCase() === normalized,
  );
  if (taken) {
    fail('COLOUR_TAKEN', 'Another team already chose that color');
  }
  t.colour = normalized;
}

/** PLANNING: each team sends one overall product plan. Sending again replaces it. */
function submitProductPlan(s: RoomState, teamId: TeamId, plan: string, ev: GameEvent[]): void {
  const t = requireTeam(s, teamId);
  if (s.stage !== 'PLANNING') fail('WRONG_STAGE', 'Product plans are sent during PLANNING');
  const text = typeof plan === 'string' ? plan.trim() : '';
  if (text === '') fail('INVALID_INPUT', 'Write a plan before sending it');
  if (text.length > PRODUCT_PLAN_MAX_LENGTH) {
    fail('INVALID_INPUT', `A plan may be at most ${PRODUCT_PLAN_MAX_LENGTH} characters`);
  }
  t.productPlan = text;
  ev.push({ type: 'PRODUCT_PLAN_SENT', teamId });
}

function startPlay(s: RoomState, restart: boolean, now: number, rng: Rng, ev: GameEvent[]): void {
  if (s.stage === 'PLAY') fail('WRONG_STAGE', 'Play has already started');
  // Starting again on top of a finished game would keep last game's money,
  // tiles and frozen net worth. A restart therefore wipes the room first, and
  // must be asked for explicitly so a stray click cannot erase a result.
  if (s.playStartedAt !== null) {
    if (!restart) fail('WRONG_STAGE', 'A game has already been played here. Restart to play a fresh game.');
    const teamsLeft = Object.values(s.teams).filter((t) => t.status !== 'removed').length;
    if (teamsLeft < MIN_TEAMS_TO_START) {
      fail('NOT_ENOUGH_TEAMS', `A room needs at least ${MIN_TEAMS_TO_START} teams`);
    }
    resetRoom(s, ev);
  }
  const teams = Object.values(s.teams).filter((t) => t.status !== 'removed');
  if (teams.length < MIN_TEAMS_TO_START) {
    fail('NOT_ENOUGH_TEAMS', `A room needs at least ${MIN_TEAMS_TO_START} teams`);
  }
  s.stage = 'PLAY';
  s.playStartedAt = now;
  s.turnOrder = rng.shuffle(teams.map((t) => t.id));
  s.turnOrder.forEach((id, i) => {
    const t = s.teams[id];
    if (t) t.order = i;
  });
  refillChanceDeck(s, rng);
  ev.push({ type: 'PLAY_STARTED', order: [...s.turnOrder] });
  ev.push({ type: 'ROUND_STARTED', round: 1 });
  const first = s.turnOrder[0];
  if (first) beginTurn(s, first, 1, now, ev);
}

/**
 * Puts the room back to LOBBY for a fresh game. Teams, their names, members
 * and colours stay (and so do their PINs, which live on the server); money,
 * tiles, cards, trades, judging, scores and side quests are all cleared. The
 * question bank, settings and chat stay too.
 */
function resetRoom(s: RoomState, ev: GameEvent[]): void {
  for (const old of Object.values(s.teams)) {
    const fresh = createTeam(old.id, old.name, s.settings.startingCash);
    fresh.members = old.members;
    fresh.order = old.order;
    fresh.connected = old.connected;
    if (old.colour) fresh.colour = old.colour;
    if (old.status === 'removed') fresh.status = 'removed';
    s.teams[old.id] = fresh;
  }
  for (const p of Object.values(s.properties)) {
    p.ownerId = null;
    p.mortgaged = false;
    p.locked = false;
    p.level = 0;
    p.holdersUsed = 0;
    p.ownerHistory = [];
  }
  s.stage = 'LOBBY';
  s.turn = null;
  s.auction = null;
  s.debts = {};
  s.trades = [];
  s.market = neutralMarket();
  s.marketShifted = false;
  s.chanceDeck = [];
  s.submissions = {};
  s.scoring = {};
  // Cash restarts at the starting amount, so the ledger that explains it does too.
  s.ledger = [];
  s.playStartedAt = null;
  s.pausedMs = 0;
  s.pausedAt = null;
  s.paused = false;
  s.netWorthFrozen = null;
  s.hackathon = null;
  s.changeRequest = null;
  s.usedQuestionIds = [];
  s.sideQuests = [];
  s.gameNumber = (s.gameNumber ?? 1) + 1;
  ev.push({ type: 'ROOM_RESET', gameNumber: s.gameNumber });
}

/** The organiser sets how many teams a room takes, up to one per token colour. */
function setMaxTeams(s: RoomState, maxTeams: number, ev: GameEvent[]): void {
  if (!Number.isInteger(maxTeams) || maxTeams < MIN_TEAMS_TO_START || maxTeams > MAX_TEAMS_LIMIT) {
    fail('INVALID_INPUT', `The team limit must be a whole number from ${MIN_TEAMS_TO_START} to ${MAX_TEAMS_LIMIT}`);
  }
  const current = Object.keys(s.teams).length;
  if (maxTeams < current) fail('INVALID_INPUT', `The room already has ${current} teams`);
  s.settings.maxTeams = maxTeams;
  ev.push({ type: 'MAX_TEAMS_SET', maxTeams });
}

/**
 * Sets the max total holders (including initial buy and past owners) allowed
 * for any component. Passing null reverts to the default n - 2 rule.
 */
function setMaxComponentHolders(s: RoomState, maxHolders: number | null, ev: GameEvent[]): void {
  if (maxHolders === null) {
    delete s.settings.maxComponentHolders;
  } else {
    if (!Number.isInteger(maxHolders) || maxHolders < MIN_COMPONENT_HOLDERS || maxHolders > MAX_COMPONENT_HOLDERS) {
      fail(
        'INVALID_INPUT',
        `Max component holders must be a whole number from ${MIN_COMPONENT_HOLDERS} to ${MAX_COMPONENT_HOLDERS}`,
      );
    }
    s.settings.maxComponentHolders = maxHolders;
  }
  ev.push({ type: 'MAX_COMPONENT_HOLDERS_SET', maxHolders });
  const locked = Object.values(s.properties)
    .filter((p) => isComponentTradeLocked(s, p.index))
    .map((p) => p.index);
  cancelTradesForProperties(s, locked, 'component reached its max holder limit', ev);
}

/**
 * Switches component upgrades on or off. Only before a game has been played
 * here: the tier a component sits on changes what it charges, so flipping the
 * rule mid-game would rewrite rents teams have already planned around.
 */
function setUpgradeMode(s: RoomState, enabled: boolean, ev: GameEvent[]): void {
  if (s.stage === 'PLAY' || s.playStartedAt !== null) {
    fail('WRONG_STAGE', 'Upgrade mode can only change before play starts');
  }
  if (s.settings.upgrades === enabled) return;
  s.settings.upgrades = enabled;
  // Nothing can be upgraded yet at this point, but clearing is cheap insurance
  // against a room that was reset while tiers were still standing.
  for (const p of Object.values(s.properties)) p.level = 0;
  ev.push({ type: 'UPGRADE_MODE_SET', enabled });
}

/**
 * Swaps in a new question bank. Not while the board game is running: an open
 * question would lose its answer mid-turn.
 */
function loadQuestionBank(s: RoomState, raw: unknown, ev: GameEvent[]): void {
  if (s.stage === 'PLAY') fail('WRONG_STAGE', 'Load questions before play starts or after it ends');
  const result = loadQuestions(raw);
  if (result.errors.length > 0) fail('INVALID_INPUT', result.errors.slice(0, 3).join('; '));
  if (result.questions.length === 0) fail('INVALID_INPUT', 'The question bank is empty');
  s.questions = result.questions;
  s.usedQuestionIds = [];
  ev.push({ type: 'QUESTIONS_LOADED', count: result.questions.length });
}

function resume(s: RoomState, now: number, ev: GameEvent[]): void {
  if (!s.paused) return;
  const pausedFor = s.pausedAt === null ? 0 : now - s.pausedAt;
  s.pausedMs += pausedFor;
  s.paused = false;
  s.pausedAt = null;
  // Every timer continues with the time it had left.
  if (s.turn) s.turn.deadline += pausedFor;
  if (s.auction) s.auction.deadline += pausedFor;
  for (const debt of Object.values(s.debts)) debt.deadline += pausedFor;
  for (const trade of s.trades) trade.deadline += pausedFor;
  if (s.hackathon) s.hackathon.deadline += pausedFor;
  ev.push({ type: 'RESUMED' });
}

/** End of PLAY, in the order the specification gives. */
function endPlay(s: RoomState, now: number, ev: GameEvent[]): void {
  if (s.stage !== 'PLAY') return;
  if (s.auction) closeAuction(s, now, ev);
  for (const teamId of Object.keys(s.debts)) forceSettleDebt(s, teamId, now, ev);
  for (const trade of s.trades) {
    if (trade.status === 'open' || trade.status === 'countered') {
      trade.status = 'cancelled';
      ev.push({ type: 'TRADE_CANCELLED', threadId: trade.id, reason: 'PLAY ended' });
    }
  }
  // Rewards only count while cash still matters, so open quests close with play.
  for (const quest of s.sideQuests ?? []) {
    if (quest.status === 'open') {
      quest.status = 'cancelled';
      quest.claims = [];
      ev.push({ type: 'QUEST_CANCELLED', questId: quest.id });
    }
  }
  const frozen: Record<TeamId, number> = {};
  for (const t of Object.values(s.teams)) frozen[t.id] = netWorth(s, t.id);
  s.netWorthFrozen = frozen;
  ev.push({ type: 'NET_WORTH_FROZEN', values: frozen });
  for (const t of Object.values(s.teams)) {
    if (!t.mission) continue;
    const achieved = checkMission(s, t.id, t.mission);
    if (achieved !== null) {
      t.missionAchieved = achieved;
      ev.push({ type: 'MISSION_CHECKED', teamId: t.id, achieved });
    }
  }
  s.turn = null;
  s.stage = 'CHANGE';
  ev.push({ type: 'PLAY_ENDED' });
}

/** Missions 1-5 resolve now; mission 6 waits for judging to close. */
export function checkMission(s: RoomState, teamId: TeamId, mission: MissionId): boolean | null {
  switch (mission) {
    case 'own_three_sides':
      return sidesOwned(s, teamId).length >= 3;
    case 'build_rights_all_sides':
      return sidesWithBuildRight(s, teamId).length === 4;
    case 'cash_500':
      return team(s, teamId).cash >= 500;
    case 'completed_trade':
      return team(s, teamId).tradesCompleted > 0;
    case 'won_two_duels':
      return team(s, teamId).duelsWon >= 2;
    case 'two_passed_features':
      return null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Rolling and movement
// ---------------------------------------------------------------------------

function rollDice(rng: Rng): [number, number] {
  return [rng.int(1, DICE_FACES), rng.int(1, DICE_FACES)];
}

function roll(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  let turn = s.turn;
  if (turn && turn.teamId === teamId && mustRollAgain(turn)) {
    turn.bonusRollUsed = true;
    turn.rerolled = false;
    turn.resolve = null;
    turn.pendingCard = null;
    turn.phase = 'ROLL';
    turn.deadline = now + TURN_BUDGET_SECONDS * 1000;
  } else {
    turn = requirePhase(s, teamId, 'ROLL');
  }
  turn.dice = rollDice(rng);
  ev.push({ type: 'DICE_ROLLED', teamId, dice: turn.dice, rerolled: false });
  if (team(s, teamId).cards.includes('reroll')) {
    setPhase(s, 'REROLL_PROMPT', PHASE_SECONDS.rerollPrompt, now);
    return;
  }
  moveAndResolve(s, now, rng, ev);
}

function useReroll(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = requirePhase(s, teamId, 'REROLL_PROMPT');
  const t = team(s, teamId);
  const at = t.cards.indexOf('reroll');
  if (at === -1) fail('NO_SUCH_CARD', 'You do not hold a Re-roll card');
  t.cards.splice(at, 1);
  turn.rerolled = true;
  turn.dice = rollDice(rng);
  ev.push({ type: 'CARD_USED', teamId, card: 'reroll' });
  ev.push({ type: 'DICE_ROLLED', teamId, dice: turn.dice, rerolled: true });
  moveAndResolve(s, now, rng, ev);
}

function moveAndResolve(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn || !turn.dice) throw new Error('Cannot move without a roll');
  const t = team(s, turn.teamId);
  const from = t.position;
  const sum = turn.dice[0] + turn.dice[1];
  const to = (from + sum) % BOARD_SIZE;
  const passedStart = from + sum >= BOARD_SIZE;
  t.position = to;
  turn.phase = 'MOVE';
  ev.push({ type: 'MOVED', teamId: t.id, from, to, passedStart });
  if (passedStart) {
    credit(s, t.id, PASS_START_BONUS, 'start_bonus', 'passed Start', now);
    ev.push({
      type: 'CASH_CHANGED',
      teamId: t.id,
      delta: PASS_START_BONUS,
      reason: 'start_bonus',
      detail: 'passed Start',
    });
    autoSettleDebt(s, t.id, now, ev);
  }
  const auctionBefore = s.auction;
  resolveTile(s, to, now, rng, ev);
  // Whatever the landing opened is not visible until the token stops walking.
  const allowance = MOVE_ALLOWANCE_BASE_MS + sum * MOVE_ALLOWANCE_PER_SQUARE_MS;
  if (s.turn && s.turn.deadline > now) s.turn.deadline += allowance;
  if (s.auction && s.auction !== auctionBefore) s.auction.deadline += allowance;
  if (s.hackathon && s.hackathon.deadline > now) s.hackathon.deadline += allowance;
}

// ---------------------------------------------------------------------------
// Landing
// ---------------------------------------------------------------------------

function resolveTile(s: RoomState, index: TileIndex, now: number, rng: Rng, ev: GameEvent[]): void {
  step(`resolving tile ${index}`);
  const turn = s.turn;
  if (!turn) return;
  turn.phase = 'RESOLVE';
  const tile = tileAt(index);
  const teamId = turn.teamId;

  if (tile.kind === 'component') {
    const p = property(s, index);
    if (p.ownerId === null) {
      // Retired from market after hitting its holder limit (e.g. former owner was removed).
      if (isComponentTradeLocked(s, index)) {
        ev.push({ type: 'COMPONENT_RETIRED', teamId, index });
        return openTurnEnd(s, now, rng, ev);
      }
      // Rate limited: the team cannot buy, so the component goes straight to the others.
      if (turn.rateLimited) {
        ev.push({ type: 'RATE_LIMIT_BLOCKED', teamId, index });
        // The team may not buy this turn, so it stays out of the bidding too.
        return startAuction(s, index, teamId, now, rng, ev);
      }
      return askBuyQuestion(s, index, now, rng, ev);
    }
    if (p.ownerId === teamId) return openTurnEnd(s, now, rng, ev);
    if (p.mortgaged) return openTurnEnd(s, now, rng, ev);
    if (turn.protected) {
      ev.push({ type: 'RENT_WAIVED', teamId, creditorId: p.ownerId, index });
      return openTurnEnd(s, now, rng, ev);
    }
    const amount = computeRent(s, index, { applyArmedDouble: true }).amount;
    ev.push({ type: 'RENT_DUE', teamId, creditorId: p.ownerId, index, amount });
    return payRent(s, teamId, index, p.ownerId, amount, now, rng, ev);
  }

  if (tile.kind === 'corner') {
    switch (tile.corner) {
      case 'start':
        return openTurnEnd(s, now, rng, ev);
      case 'tax_audit':
        payPenalty(s, teamId, TAX_AUDIT_AMOUNT, 'tax_audit', 'Tax Audit', now, rng, ev);
        return;
      case 'debug_jail':
        return askPenaltyQuestion(s, index, 'bug', DEBUG_JAIL_PENALTY, 'debug_jail', now, rng, ev);
      case 'hackathon':
        return startHackathon(s, now, rng, ev);
      default:
        return openTurnEnd(s, now, rng, ev);
    }
  }

  return resolveMystery(s, tile.mystery, index, now, rng, ev);
}

function askBuyQuestion(s: RoomState, index: TileIndex, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  const drawn = drawQuestion(s, rng, 'buy', index);
  if (!drawn) {
    // No question available: fall back to an auction rather than a free buy.
    return startAuction(s, index, turn.teamId, now, rng, ev);
  }
  turn.resolve = {
    kind: 'buy_question',
    index,
    questionId: drawn.question.id,
    optionOrder: drawn.optionOrder,
    hiddenOptions: [],
    hintUsed: false,
  };
  setPhase(s, 'RESOLVE', PHASE_SECONDS.buyQuestion, now);
  ev.push({ type: 'QUESTION_ASKED', teamId: turn.teamId, kind: 'buy', index });
}

function askRentChoice(s: RoomState, index: TileIndex, ownerId: TeamId, now: number, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  property(s, index).locked = true;
  const amount = computeRent(s, index, { applyArmedDouble: true }).amount;
  turn.resolve = { kind: 'rent_choice', index, creditorId: ownerId, rentAmount: amount };
  setPhase(s, 'RESOLVE', PHASE_SECONDS.rentChoice, now);
  ev.push({ type: 'RENT_DUE', teamId: turn.teamId, creditorId: ownerId, index, amount });
}

function askPenaltyQuestion(
  s: RoomState,
  index: TileIndex,
  type: 'bug' | 'security',
  penalty: number,
  reason: LedgerReason,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  const turn = s.turn;
  if (!turn) return;
  const drawn = drawQuestion(s, rng, type);
  if (!drawn) return openTurnEnd(s, now, rng, ev);
  turn.resolve = {
    kind: 'penalty_question',
    index,
    questionId: drawn.question.id,
    optionOrder: drawn.optionOrder,
    hiddenOptions: [],
    penaltyAmount: penalty,
    penaltyReason: reason,
  };
  setPhase(s, 'RESOLVE', PHASE_SECONDS.penaltyQuestion, now);
  ev.push({ type: 'QUESTION_ASKED', teamId: turn.teamId, kind: type, index });
}

// ---------------------------------------------------------------------------
// Mystery tiles
// ---------------------------------------------------------------------------

function resolveMystery(
  s: RoomState,
  mystery: string,
  index: TileIndex,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  const turn = s.turn;
  if (!turn) return;
  const teamId = turn.teamId;
  const t = team(s, teamId);

  switch (mystery) {
    case 'chance': {
      const cardId = drawChanceCard(s, rng);
      ev.push({ type: 'CHANCE_DRAWN', teamId, cardId });
      const card = CHANCE_DECK.find((x) => x.id === cardId);
      if (!card) return openTurnEnd(s, now, rng, ev);
      switch (card.effect) {
        case 'bug_bounty':
          return askBountyQuestion(s, index, now, rng, ev);
        case 'rate_limit':
          t.rateLimitTurns = RATE_LIMIT_TURNS;
          ev.push({ type: 'RATE_LIMITED', teamId, turns: RATE_LIMIT_TURNS });
          return openTurnEnd(s, now, rng, ev);
        case 'prompt_injection':
          return promptInjection(s, index, now, rng, ev);
        case 'open_source':
          return openSourceRelease(s, now, rng, ev);
        case 'premium_plan':
          return premiumPlan(s, now, rng, ev);
        default:
          break;
      }
      if (card.amount === 0) return openTurnEnd(s, now, rng, ev);
      if (card.amount > 0) {
        credit(s, teamId, card.amount, 'chance', card.label, now);
        ev.push({ type: 'CASH_CHANGED', teamId, delta: card.amount, reason: 'chance', detail: card.label });
        autoSettleDebt(s, teamId, now, ev);
        return openTurnEnd(s, now, rng, ev);
      }
      payPenalty(s, teamId, -card.amount, 'chance', card.label, now, rng, ev);
      return;
    }

    case 'treasure': {
      giveCard(s, teamId, randomCard(rng), now, rng, ev);
      return;
    }

    case 'mystery_box':
      if (t.cash < MYSTERY_BOX_COST) return openTurnEnd(s, now, rng, ev);
      turn.resolve = { kind: 'mystery_choice', index, mystery: 'mystery_box', cost: MYSTERY_BOX_COST };
      setPhase(s, 'RESOLVE', PHASE_SECONDS.mysteryChoice, now);
      return;

    case 'hacker_attack':
      return askPenaltyQuestion(s, index, 'security', HACKER_ATTACK_PENALTY, 'hacker_attack', now, rng, ev);

    case 'server_glitch': {
      // Never jump onto a Server Glitch tile: with two on the board that would
      // chain into a second random jump.
      const targets = BOARD.filter((x) => !(x.kind === 'mystery' && x.mystery === 'server_glitch')).map(
        (x) => x.index,
      );
      const to = rng.pick(targets) ?? 0;
      t.position = to;
      ev.push({ type: 'GLITCH_JUMP', teamId, to });
      ev.push({ type: 'MOVED', teamId, from: index, to, passedStart: false });
      return resolveTile(s, to, now, rng, ev);
    }

    case 'secret_mission': {
      if (t.mission === null) {
        const mission = rng.pick(MISSIONS);
        if (mission) {
          t.mission = mission;
          ev.push({ type: 'MISSION_ASSIGNED', teamId });
        }
      }
      return openTurnEnd(s, now, rng, ev);
    }

    default:
      return openTurnEnd(s, now, rng, ev);
  }
}

function drawChanceCard(s: RoomState, rng: Rng): string {
  if (s.chanceDeck.length === 0) refillChanceDeck(s, rng);
  return s.chanceDeck.shift() ?? CHANCE_DECK[0]?.id ?? 'referral';
}

/**
 * Prompt Injection Attack: a random other team is the attacker. The drawing
 * team defends with a security question; a wrong answer pays the attacker.
 */
function promptInjection(s: RoomState, index: TileIndex, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  const teamId = turn.teamId;
  const attacker = rng.pick(activeTeams(s).filter((x) => x.id !== teamId));
  if (!attacker) return openTurnEnd(s, now, rng, ev);
  ev.push({ type: 'PROMPT_INJECTION', teamId, attackerId: attacker.id });
  askPenaltyQuestion(s, index, 'security', PROMPT_INJECTION_PENALTY, 'prompt_injection', now, rng, ev);
  if (s.turn?.resolve?.kind === 'penalty_question') s.turn.resolve.creditorId = attacker.id;
}

/** Open Source Release: 50 for every side the team owns a component on. */
function openSourceRelease(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  const teamId = turn.teamId;
  const sides = sidesOwned(s, teamId).length;
  const amount = sides * OPEN_SOURCE_PER_SIDE;
  if (amount > 0) {
    credit(s, teamId, amount, 'chance', 'Open Source Release', now);
    ev.push({ type: 'CASH_CHANGED', teamId, delta: amount, reason: 'chance', detail: 'Open Source Release' });
    autoSettleDebt(s, teamId, now, ev);
  }
  ev.push({ type: 'OPEN_SOURCE_PAID', teamId, amount, sides });
  openTurnEnd(s, now, rng, ev);
}

/**
 * Premium Plan: every other team pays a subscription. A team short of cash
 * pays what it has; it never falls into debt over it.
 */
function premiumPlan(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  const teamId = turn.teamId;
  let total = 0;
  for (const other of activeTeams(s)) {
    if (other.id === teamId) continue;
    const paid = Math.min(other.cash, PREMIUM_PLAN_FEE);
    if (paid <= 0) continue;
    credit(s, other.id, -paid, 'chance', 'Premium Plan subscription', now);
    ev.push({ type: 'CASH_CHANGED', teamId: other.id, delta: -paid, reason: 'chance', detail: 'Premium Plan' });
    total += paid;
  }
  if (total > 0) {
    credit(s, teamId, total, 'chance', 'Premium Plan subscriptions', now);
    ev.push({ type: 'CASH_CHANGED', teamId, delta: total, reason: 'chance', detail: 'Premium Plan' });
    autoSettleDebt(s, teamId, now, ev);
  }
  ev.push({ type: 'PREMIUM_PLAN_PAID', teamId, total });
  openTurnEnd(s, now, rng, ev);
}

function askBountyQuestion(s: RoomState, index: TileIndex, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  const drawn = drawQuestion(s, rng, 'bug');
  if (!drawn) return openTurnEnd(s, now, rng, ev);
  turn.resolve = {
    kind: 'penalty_question',
    index,
    questionId: drawn.question.id,
    optionOrder: drawn.optionOrder,
    hiddenOptions: [],
    penaltyAmount: 0,
    penaltyReason: 'bug_bounty',
  };
  setPhase(s, 'RESOLVE', PHASE_SECONDS.penaltyQuestion, now);
  ev.push({ type: 'QUESTION_ASKED', teamId: turn.teamId, kind: 'bug_bounty', index });
}

function mysteryChoice(s: RoomState, teamId: TeamId, accept: boolean, now: number, rng: Rng, ev: GameEvent[]): void {
  const r = requireResolve(s, teamId, 'mystery_choice');
  if (!accept) return openTurnEnd(s, now, rng, ev);
  requireNotInDebt(s, teamId);
  const cost = r.cost ?? 0;
  const t = team(s, teamId);
  if (availableCash(s, teamId) < cost) fail('INSUFFICIENT_FUNDS', 'Not enough free cash');

  credit(s, teamId, -cost, 'mystery_box', 'Mystery Box', now);
  ev.push({ type: 'CASH_CHANGED', teamId, delta: -cost, reason: 'mystery_box', detail: 'Mystery Box' });
  const outcome = weightedPick(rng, { ...MYSTERY_BOX_ODDS });
  switch (outcome) {
    case 'nothing':
      ev.push({ type: 'MYSTERY_RESULT', teamId, mystery: 'mystery_box', detail: 'nothing' });
      return openTurnEnd(s, now, rng, ev);
    case 'cash150':
    case 'cash300': {
      const amount = outcome === 'cash150' ? MYSTERY_BOX_CASH_SMALL : MYSTERY_BOX_CASH_LARGE;
      credit(s, teamId, amount, 'mystery_box', 'Mystery Box prize', now);
      ev.push({ type: 'CASH_CHANGED', teamId, delta: amount, reason: 'mystery_box', detail: 'prize' });
      ev.push({ type: 'MYSTERY_RESULT', teamId, mystery: 'mystery_box', detail: `+${amount}` });
      autoSettleDebt(s, teamId, now, ev);
      return openTurnEnd(s, now, rng, ev);
    }
    case 'card':
      ev.push({ type: 'MYSTERY_RESULT', teamId, mystery: 'mystery_box', detail: 'power card' });
      return giveCard(s, teamId, randomCard(rng), now, rng, ev);
    default:
      void t;
      return openTurnEnd(s, now, rng, ev);
  }
}

// ---------------------------------------------------------------------------
// Power cards
// ---------------------------------------------------------------------------

function randomCard(rng: Rng): PowerCard {
  return rng.pick(POWER_CARDS) ?? 'shield';
}

/** A third card forces a discard choice before the turn can end. */
function giveCard(s: RoomState, teamId: TeamId, card: PowerCard, now: number, rng: Rng, ev: GameEvent[]): void {
  const t = team(s, teamId);
  ev.push({ type: 'CARD_DRAWN', teamId, card });
  if (t.cards.length < MAX_CARDS_PER_TEAM) {
    t.cards.push(card);
    return openTurnEnd(s, now, rng, ev);
  }
  if (!s.turn) {
    // Outside a turn there is no discard window: the card is simply lost.
    return;
  }
  s.turn.pendingCard = card;
  t.cards.push(card);
  setPhase(s, 'CARD_DISCARD', PHASE_SECONDS.cardDiscard, now);
}

function discardCard(s: RoomState, teamId: TeamId, card: PowerCard, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = requirePhase(s, teamId, 'CARD_DISCARD');
  const t = team(s, teamId);
  const at = t.cards.indexOf(card);
  if (at === -1) fail('NO_SUCH_CARD', 'You do not hold that card');
  t.cards.splice(at, 1);
  if (card === 'double_rent' && t.cards.every((x) => x !== 'double_rent')) t.armedDouble = t.armedDouble;
  turn.pendingCard = null;
  ev.push({ type: 'CARD_DISCARDED', teamId, card });
  openTurnEnd(s, now, rng, ev);
}

function armDoubleRent(s: RoomState, teamId: TeamId, ev: GameEvent[]): void {
  const t = requireTeam(s, teamId);
  if (s.stage !== 'PLAY') fail('WRONG_STAGE', 'Cards may only be used during PLAY');
  if (t.armedDouble) fail('ALREADY_ARMED', 'A Double Rent card is already armed');
  const at = t.cards.indexOf('double_rent');
  if (at === -1) fail('NO_SUCH_CARD', 'You do not hold a Double Rent card');
  t.cards.splice(at, 1);
  t.armedDouble = true;
  ev.push({ type: 'CARD_USED', teamId, card: 'double_rent' });
  ev.push({ type: 'DOUBLE_RENT_ARMED', teamId });
}

function useJailPass(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  const r = requireResolve(s, teamId, 'penalty_question');
  if (r.penaltyReason !== 'debug_jail') fail('WRONG_PHASE', 'A Jail Pass only works at Debug Jail');
  const t = team(s, teamId);
  const at = t.cards.indexOf('jail_pass');
  if (at === -1) fail('NO_SUCH_CARD', 'You do not hold a Jail Pass');
  t.cards.splice(at, 1);
  ev.push({ type: 'CARD_USED', teamId, card: 'jail_pass' });
  openTurnEnd(s, now, rng, ev);
}

function useHint(s: RoomState, teamId: TeamId, ev: GameEvent[]): void {
  const r = requireResolve(s, teamId, 'buy_question');
  if (r.hintUsed) fail('WRONG_PHASE', 'A Hint has already been used on this question');
  const t = team(s, teamId);
  const at = t.cards.indexOf('hint');
  if (at === -1) fail('NO_SUCH_CARD', 'You do not hold a Hint card');
  const question = r.questionId ? findQuestion(s, r.questionId) : null;
  if (!question || !r.optionOrder) fail('WRONG_PHASE', 'No question is open');
  const candidates = wrongPositions(question, r.optionOrder, r.hiddenOptions ?? []);
  const removed = candidates[0];
  if (removed === undefined) fail('WRONG_PHASE', 'Nothing left to remove');
  t.cards.splice(at, 1);
  r.hiddenOptions = [...(r.hiddenOptions ?? []), removed];
  r.hintUsed = true;
  ev.push({ type: 'CARD_USED', teamId, card: 'hint' });
  ev.push({ type: 'HINT_USED', teamId, removed });
}

// ---------------------------------------------------------------------------
// Answering
// ---------------------------------------------------------------------------

function answer(s: RoomState, teamId: TeamId, option: number, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = requireTurn(s, teamId);
  const r = turn.resolve;
  if (turn.phase !== 'RESOLVE' || !r) fail('WRONG_PHASE', 'No question is open');
  if (r.kind !== 'buy_question' && r.kind !== 'duel_question' && r.kind !== 'penalty_question') {
    fail('WRONG_PHASE', 'No question is open');
  }
  const question = r.questionId ? findQuestion(s, r.questionId) : null;
  if (!question || !r.optionOrder) fail('WRONG_PHASE', 'No question is open');
  const correct = isCorrect(question, r.optionOrder, option);
  if (correct) team(s, teamId).correctAnswers += 1;
  ev.push({ type: 'ANSWERED', teamId, correct });
  settleQuestion(s, teamId, correct, now, rng, ev);
}

function settleQuestion(s: RoomState, teamId: TeamId, correct: boolean, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  const r = turn?.resolve;
  if (!turn || !r) return;

  if (r.kind === 'buy_question') {
    const c = componentAt(r.index);
    if (!c) return openTurnEnd(s, now, rng, ev);
    // A wrong answer (or no answer in time) sends the component to auction
    // without the team that missed it: only a right answer earns a bid.
    if (!correct) return startAuction(s, r.index, teamId, now, rng, ev);
    // A right answer always opens the buy window. A team that cannot pay yet
    // (short of cash, or in debt) uses it to mortgage or trade, then buys, or
    // ends its turn: it never hands the component to an auction by default.
    turn.resolve = { kind: 'buy_or_pass', index: r.index };
    setPhase(s, 'RESOLVE', PHASE_SECONDS.buyOrPass, now);
    return;
  }

  if (r.kind === 'duel_question') {
    ev.push({ type: 'DUEL_RESULT', teamId, won: correct });
    const index = r.index;
    const creditorId = r.creditorId ?? null;
    if (correct) {
      team(s, teamId).duelsWon += 1;
      property(s, index).locked = false;
      return openTurnEnd(s, now, rng, ev);
    }
    const amount = computeRent(s, index, { duelFailed: true, applyArmedDouble: true }).amount;
    return payRent(s, teamId, index, creditorId, amount, now, rng, ev);
  }

  // penalty_question
  if (r.penaltyReason === 'bug_bounty') {
    if (correct) {
      credit(s, teamId, BUG_BOUNTY_REWARD, 'bug_bounty', 'Bug Bounty', now);
      ev.push({ type: 'CASH_CHANGED', teamId, delta: BUG_BOUNTY_REWARD, reason: 'bug_bounty', detail: 'Bug Bounty' });
      autoSettleDebt(s, teamId, now, ev);
    }
    return openTurnEnd(s, now, rng, ev);
  }
  if (correct) return openTurnEnd(s, now, rng, ev);
  const amount = r.penaltyAmount ?? 0;
  const reason = r.penaltyReason ?? 'tax_audit';
  // A Prompt Injection Attack pays the attacking team; every other penalty goes to the bank.
  payPenalty(s, teamId, amount, reason, reason, now, rng, ev, r.creditorId ?? null);
}

// ---------------------------------------------------------------------------
// Buying, auctions, rent
// ---------------------------------------------------------------------------

function buy(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  const r = requireResolve(s, teamId, 'buy_or_pass');
  requireNotInDebt(s, teamId);
  const c = componentAt(r.index);
  if (!c) fail('NOT_A_COMPONENT', 'That tile cannot be bought');
  if (property(s, r.index).ownerId !== null) fail('ALREADY_OWNED', 'That component already has an owner');
  if (availableCash(s, teamId) < c.price) fail('INSUFFICIENT_FUNDS', 'Not enough free cash');
  credit(s, teamId, -c.price, 'buy', `bought ${c.name}`, now);
  setOwner(s, r.index, teamId);
  recordComponentHolder(s, r.index, teamId, 'buy', now);
  ev.push({ type: 'BOUGHT', teamId, index: r.index, price: c.price });
  ev.push({ type: 'CASH_CHANGED', teamId, delta: -c.price, reason: 'buy', detail: c.name });
  openTurnEnd(s, now, rng, ev);
}

/** A team can pay now only with no open debt and enough free (unreserved) cash. */
function canAffordComponent(s: RoomState, teamId: TeamId, price: number): boolean {
  return !isInDebt(s, teamId) && availableCash(s, teamId) >= price;
}

/**
 * Right answer, enough cash: the team gives the component up to an auction,
 * which it may bid in too.
 * A team that cannot pay is not offered this: it raises cash and buys, or
 * ends its turn with SKIP_BUY.
 */
function passBuy(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  const r = requireResolve(s, teamId, 'buy_or_pass');
  const c = componentAt(r.index);
  if (!c) return openTurnEnd(s, now, rng, ev);
  if (!canAffordComponent(s, teamId, c.price)) {
    fail('INSUFFICIENT_FUNDS', 'Not enough free cash to buy it or auction it. Mortgage or trade to raise cash, or end your turn');
  }
  startAuction(s, r.index, null, now, rng, ev);
}

/**
 * Right answer but short of cash: the team ends its turn and the component
 * stays on the market, with no auction. Only for a team that cannot buy it.
 */
function skipBuy(s: RoomState, teamId: TeamId, now: number, rng: Rng, ev: GameEvent[]): void {
  const r = requireResolve(s, teamId, 'buy_or_pass');
  const c = componentAt(r.index);
  if (c && canAffordComponent(s, teamId, c.price)) {
    fail('CAN_AFFORD', 'You can afford this component: buy it or pass it to auction');
  }
  ev.push({ type: 'BUY_SKIPPED', teamId, index: r.index });
  openTurnEnd(s, now, rng, ev);
}

function startAuction(
  s: RoomState,
  index: TileIndex,
  /** A team barred from bidding, or null when every team may bid. */
  excluded: TeamId | null,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  const c = componentAt(index);
  if (!c) return openTurnEnd(s, now, rng, ev);
  const bidders = activeTeams(s).filter((t) => t.id !== excluded);
  if (bidders.length === 0) {
    ev.push({ type: 'AUCTION_PASSED', index });
    return openTurnEnd(s, now, rng, ev);
  }
  const openingBid = auctionOpeningBid(c.price);
  s.auction = {
    index,
    excludedTeamId: excluded,
    openingBid,
    highestBid: null,
    highestBidderId: null,
    deadline: now + PHASE_SECONDS.auction * 1000,
  };
  if (s.turn) {
    s.turn.resolve = { kind: 'auction', index };
    setPhase(s, 'RESOLVE', PHASE_SECONDS.auction, now);
    if (s.turn.deadline < s.auction.deadline + 1000) {
      s.turn.deadline = s.auction.deadline + 1000;
    }
  }
  ev.push({ type: 'AUCTION_STARTED', index, openingBid, excluded });
}

function bid(s: RoomState, teamId: TeamId, amount: number, now: number, ev: GameEvent[]): void {
  const auction = s.auction;
  if (!auction) fail('NO_AUCTION', 'No auction is running');
  const t = requireTeam(s, teamId);
  if (teamId === auction.excludedTeamId) fail('CANNOT_BID', 'The landing team cannot bid');
  requireNotInDebt(s, teamId);
  if (!Number.isInteger(amount) || amount <= 0) fail('INVALID_INPUT', 'A bid must be a whole number of credits');
  const minimum = auction.highestBid === null ? auction.openingBid : auction.highestBid + AUCTION_BID_INCREMENT;
  if (amount < minimum) fail('BID_TOO_LOW', `The next bid must be at least ${minimum}`);
  if (amount > t.cash) fail('INSUFFICIENT_FUNDS', 'A bid may not exceed your cash');
  auction.highestBid = amount;
  auction.highestBidderId = teamId;
  auction.deadline = now + PHASE_SECONDS.auctionExtend * 1000;
  if (s.turn && s.turn.resolve?.kind === 'auction' && s.turn.deadline < auction.deadline + 1000) {
    s.turn.deadline = auction.deadline + 1000;
  }
  ev.push({ type: 'BID_PLACED', teamId, amount });
}

function closeAuction(s: RoomState, now: number, ev: GameEvent[]): void {
  const auction = s.auction;
  if (!auction) return;
  s.auction = null;
  const { index, highestBid, highestBidderId } = auction;
  if (highestBidderId === null || highestBid === null) {
    ev.push({ type: 'AUCTION_PASSED', index });
    return;
  }
  const c = componentAt(index);
  credit(s, highestBidderId, -highestBid, 'auction_win', `won ${c?.name ?? index}`, now);
  setOwner(s, index, highestBidderId);
  recordComponentHolder(s, index, highestBidderId, 'auction', now);
  ev.push({ type: 'AUCTION_WON', teamId: highestBidderId, index, amount: highestBid });
  ev.push({
    type: 'CASH_CHANGED',
    teamId: highestBidderId,
    delta: -highestBid,
    reason: 'auction_win',
    detail: c?.name ?? String(index),
  });
}

function rentChoice(
  s: RoomState,
  teamId: TeamId,
  choice: 'pay' | 'duel' | 'shield',
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  const r = requireResolve(s, teamId, 'rent_choice');
  const index = r.index;
  const creditorId = r.creditorId ?? null;
  const t = team(s, teamId);

  if (choice === 'shield') {
    const at = t.cards.indexOf('shield');
    if (at === -1) fail('NO_SUCH_CARD', 'You do not hold a Shield card');
    t.cards.splice(at, 1);
    property(s, index).locked = false;
    ev.push({ type: 'CARD_USED', teamId, card: 'shield' });
    ev.push({ type: 'SHIELD_USED', teamId });
    return openTurnEnd(s, now, rng, ev);
  }

  if (choice === 'duel') {
    const drawn = drawQuestion(s, rng, 'buy', index);
    if (!drawn) {
      const amount = computeRent(s, index, { applyArmedDouble: true }).amount;
      return payRent(s, teamId, index, creditorId, amount, now, rng, ev);
    }
    if (!s.turn) return;
    s.turn.resolve = {
      kind: 'duel_question',
      index,
      creditorId: creditorId ?? undefined,
      questionId: drawn.question.id,
      optionOrder: drawn.optionOrder,
      hiddenOptions: [],
    };
    setPhase(s, 'RESOLVE', PHASE_SECONDS.duelQuestion, now);
    ev.push({ type: 'QUESTION_ASKED', teamId, kind: 'duel', index });
    return;
  }

  const amount = computeRent(s, index, { applyArmedDouble: true }).amount;
  payRent(s, teamId, index, creditorId, amount, now, rng, ev);
}

/** Rent is paid and the property unlocks. */
function payRent(
  s: RoomState,
  teamId: TeamId,
  index: TileIndex,
  creditorId: TeamId | null,
  amount: number,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  const c = componentAt(index);
  const owner = creditorId ? s.teams[creditorId] : undefined;
  // An armed Double Rent card is consumed only when rent is actually charged.
  if (owner?.armedDouble) owner.armedDouble = false;

  const outcome = charge(s, teamId, amount, 'rent', `rent for ${c?.name ?? index}`, now, creditorId, ev);

  if (outcome.kind === 'paid') {
    property(s, index).locked = false;
    ev.push({ type: 'RENT_PAID', teamId, creditorId: creditorId ?? teamId, amount });
    return openTurnEnd(s, now, rng, ev);
  }

  if (outcome.kind === 'debt') {
    const debt = s.debts[teamId];
    if (debt) {
      debt.lockedIndex = index;
    }
    // The turn moves on while the debt window runs.
    return endTurn(s, now, rng, ev);
  }

  property(s, index).locked = false;
  ev.push({ type: 'RENT_PAID', teamId, creditorId: creditorId ?? teamId, amount: outcome.paid });
  return endTurn(s, now, rng, ev);
}

function payPenalty(
  s: RoomState,
  teamId: TeamId,
  amount: number,
  reason: LedgerReason,
  detail: string,
  now: number,
  rng: Rng,
  ev: GameEvent[],
  creditorId: TeamId | null = null,
): void {
  const outcome = charge(s, teamId, amount, reason, detail, now, creditorId, ev);
  if (outcome.kind === 'debt') return endTurn(s, now, rng, ev);
  openTurnEnd(s, now, rng, ev);
}

// ---------------------------------------------------------------------------
// Hackathon
// ---------------------------------------------------------------------------

function startHackathon(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  const drawn = drawQuestion(s, rng, 'hackathon');
  if (!drawn) return openTurnEnd(s, now, rng, ev);
  s.hackathon = {
    questionId: drawn.question.id,
    deadline: now + HACKATHON_SECONDS * 1000,
    attempted: [],
    winnerId: null,
  };
  if (s.turn) {
    s.turn.resolve = { kind: 'hackathon', index: 20, questionId: drawn.question.id, optionOrder: drawn.optionOrder };
    setPhase(s, 'RESOLVE', HACKATHON_SECONDS, now);
  }
  ev.push({ type: 'HACKATHON_STARTED', questionId: drawn.question.id });
}

function hackathonAnswer(
  s: RoomState,
  teamId: TeamId,
  option: number,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  const h = s.hackathon;
  if (!h) fail('WRONG_PHASE', 'No hackathon is running');
  requireTeam(s, teamId);
  if (h.attempted.includes(teamId)) fail('ALREADY_ATTEMPTED', 'One attempt per team');
  h.attempted.push(teamId);
  if (h.winnerId === null) awardHackathon(s, h, teamId, option, now, ev);
  // Nothing is left to decide once someone has won or every team has tried,
  // so the board moves on instead of holding every team for the full timer.
  const everyoneTried = activeTeams(s).every((t) => h.attempted.includes(t.id));
  if (h.winnerId !== null || everyoneTried) closeHackathon(s, now, rng, ev);
}

function awardHackathon(
  s: RoomState,
  h: NonNullable<RoomState['hackathon']>,
  teamId: TeamId,
  option: number,
  now: number,
  ev: GameEvent[],
): void {
  const question = findQuestion(s, h.questionId);
  const order = s.turn?.resolve?.optionOrder;
  if (!question || !order) return;
  if (!isCorrect(question, order, option)) return;
  h.winnerId = teamId;
  team(s, teamId).correctAnswers += 1;
  credit(s, teamId, HACKATHON_REWARD, 'hackathon_reward', 'first correct hackathon answer', now);
  ev.push({ type: 'HACKATHON_WON', teamId, amount: HACKATHON_REWARD });
  ev.push({
    type: 'CASH_CHANGED',
    teamId,
    delta: HACKATHON_REWARD,
    reason: 'hackathon_reward',
    detail: 'hackathon',
  });
  autoSettleDebt(s, teamId, now, ev);
}

function closeHackathon(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  if (!s.hackathon) return;
  const winnerId = s.hackathon.winnerId;
  s.hackathon = null;
  ev.push({ type: 'HACKATHON_ENDED', winnerId });
  openTurnEnd(s, now, rng, ev);
}

// ---------------------------------------------------------------------------
// Turn end
// ---------------------------------------------------------------------------

/** Opens the short window for mortgages and redemptions. */
function openTurnEnd(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  if (!turn) return;
  turn.resolve = null;
  if (isInDebt(s, turn.teamId)) return endTurn(s, now, rng, ev);
  setPhase(s, 'TURN_END', PHASE_SECONDS.turnEnd, now);
}

function endTurn(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  step('ending a turn');
  const turn = s.turn;
  if (!turn) return;
  const finished = turn.teamId;
  ev.push({ type: 'TURN_ENDED', teamId: finished });

  const nextId = nextTeamInRound(s, finished);
  if (nextId !== null) {
    return startTurnFor(s, nextId, turn.round, now, rng, ev);
  }

  const nextRound = turn.round + 1;
  if (!canStartRound(s, nextRound, now)) {
    s.turn = null;
    return endPlay(s, now, ev);
  }
  applyMarketShift(s, now, rng, ev);
  ev.push({ type: 'ROUND_STARTED', round: nextRound });
  const first = activeTeams(s)[0];
  if (!first) {
    s.turn = null;
    return endPlay(s, now, ev);
  }
  startTurnFor(s, first.id, nextRound, now, rng, ev);
}

/** A debtor whose own turn arrives must settle first. */
function startTurnFor(s: RoomState, teamId: TeamId, round: number, now: number, rng: Rng, ev: GameEvent[]): void {
  if (isInDebt(s, teamId)) resolveDebtNow(s, teamId, now, ev);
  beginTurn(s, teamId, round, now, ev);
  void rng;
}

// ---------------------------------------------------------------------------
// Property management
// ---------------------------------------------------------------------------

function mortgageCommand(s: RoomState, teamId: TeamId, index: TileIndex, now: number, ev: GameEvent[]): void {
  const t = requireTeam(s, teamId);
  const ownTurn = s.turn?.teamId === teamId;
  const inDebt = isInDebt(s, teamId);
  if (!ownTurn && !inDebt) fail('WRONG_PHASE', 'Mortgage during your own turn or your debt window');
  // Raising cash to buy is the whole point of the buy window, so it stays open there.
  if (ownTurn && !inDebt && s.turn?.phase === 'RESOLVE' && s.turn.resolve && s.turn.resolve.kind !== 'buy_or_pass') {
    fail('WRONG_PHASE', 'A component cannot be mortgaged while your question is open');
  }
  const p = property(s, index);
  if (p.ownerId !== teamId) fail('NOT_YOURS', 'You do not own that component');
  if (p.mortgaged) fail('ALREADY_MORTGAGED', 'That component is already mortgaged');
  if (p.locked) fail('LOCKED', 'That component is locked while rent is being resolved');
  if (upgradesOn(s) && componentLevel(s, index) > 0) {
    fail('MUST_DOWNGRADE', `Take ${componentAt(index)?.name ?? 'it'} back to Base before mortgaging it`);
  }
  mortgage(s, teamId, index, now, ev);
  void t;
  autoSettleDebt(s, teamId, now, ev);
}

// ---------------------------------------------------------------------------
// Component upgrades
// ---------------------------------------------------------------------------

/**
 * Shared guards for both directions. Upgrading spends, so it is limited to the
 * owner's own turn; downgrading raises cash, so it is also allowed inside a
 * debt window, exactly like mortgaging.
 */
function requireUpgradable(s: RoomState, teamId: TeamId, index: TileIndex, spending: boolean) {
  requireTeam(s, teamId);
  if (!upgradesOn(s)) fail('UPGRADES_OFF', 'This room is not playing with component upgrades');
  if (s.stage !== 'PLAY') fail('WRONG_STAGE', 'Components can only be upgraded during PLAY');
  const ownTurn = s.turn?.teamId === teamId;
  const inDebt = isInDebt(s, teamId);
  if (spending) {
    requireTurn(s, teamId);
    requireNotInDebt(s, teamId);
  } else if (!ownTurn && !inDebt) {
    fail('WRONG_PHASE', 'Downgrade during your own turn or your debt window');
  }
  // Never mid-question: the team is looking at a timer, not at the board. The
  // buy window is the exception for a downgrade, which only raises cash to buy.
  const raisingCashToBuy = !spending && s.turn?.resolve?.kind === 'buy_or_pass';
  if (ownTurn && !inDebt && s.turn?.phase === 'RESOLVE' && s.turn.resolve && !raisingCashToBuy) {
    fail('WRONG_PHASE', 'A component cannot be changed while your question is open');
  }
  const component = componentAt(index);
  if (!component) fail('NOT_A_COMPONENT', 'That tile cannot be upgraded');
  const p = property(s, index);
  if (p.ownerId !== teamId) fail('NOT_YOURS', 'You do not own that component');
  if (p.locked) fail('LOCKED', 'That component is locked while rent is being resolved');
  return { component, p };
}

/** Buys the next tier: Base to Beta, Beta to Pro, Pro to Enterprise. */
function upgradeComponent(s: RoomState, teamId: TeamId, index: TileIndex, now: number, ev: GameEvent[]): void {
  const { component, p } = requireUpgradable(s, teamId, index, true);
  if (p.mortgaged) fail('ALREADY_MORTGAGED', 'Redeem the mortgage before upgrading');
  const level = componentLevel(s, index);
  if (level >= UPGRADE_MAX_LEVEL) {
    fail('MAX_LEVEL', `${component.name} is already at ${upgradeTierName(UPGRADE_MAX_LEVEL)}`);
  }
  const cost = upgradeCost(component.price);
  if (availableCash(s, teamId) < cost) fail('INSUFFICIENT_FUNDS', 'Not enough free cash');
  const next = level + 1;
  credit(s, teamId, -cost, 'upgrade', `${component.name} to ${upgradeTierName(next)}`, now);
  setComponentLevel(s, index, next);
  // An open offer that includes this component can no longer go through, so it
  // closes now with a reason rather than failing silently when it is accepted.
  cancelTradesForProperties(s, [index], `${component.name} was upgraded`, ev);
  ev.push({ type: 'UPGRADED', teamId, index, level: next, cost });
  ev.push({
    type: 'CASH_CHANGED',
    teamId,
    delta: -cost,
    reason: 'upgrade',
    detail: `${component.name} \u2192 ${upgradeTierName(next)}`,
  });
}

/** Sells one tier back, for half of what that tier cost. */
function downgradeComponent(s: RoomState, teamId: TeamId, index: TileIndex, now: number, ev: GameEvent[]): void {
  const { component } = requireUpgradable(s, teamId, index, false);
  const level = componentLevel(s, index);
  if (level <= 0) fail('NOT_UPGRADED', `${component.name} is already at ${upgradeTierName(0)}`);
  const refund = upgradeRefund(component.price);
  const next = level - 1;
  setComponentLevel(s, index, next);
  credit(s, teamId, refund, 'downgrade', `${component.name} to ${upgradeTierName(next)}`, now);
  ev.push({ type: 'DOWNGRADED', teamId, index, level: next, refund, forced: false });
  ev.push({
    type: 'CASH_CHANGED',
    teamId,
    delta: refund,
    reason: 'downgrade',
    detail: `${component.name} \u2192 ${upgradeTierName(next)}`,
  });
  autoSettleDebt(s, teamId, now, ev);
}

function redeem(s: RoomState, teamId: TeamId, index: TileIndex, now: number, ev: GameEvent[]): void {
  requireTurn(s, teamId);
  requireNotInDebt(s, teamId);
  if (s.turn?.phase === 'RESOLVE' && s.turn.resolve) {
    fail('WRONG_PHASE', 'A component cannot be redeemed while your question is open');
  }
  const p = property(s, index);
  const c = componentAt(index);
  if (!c) fail('NOT_A_COMPONENT', 'That tile cannot be redeemed');
  if (p.ownerId !== teamId) fail('NOT_YOURS', 'You do not own that component');
  if (!p.mortgaged) fail('NOT_MORTGAGED', 'That component is not mortgaged');
  const cost = redeemCost(c.price);
  if (availableCash(s, teamId) < cost) fail('INSUFFICIENT_FUNDS', 'Not enough free cash');
  credit(s, teamId, -cost, 'redeem', `redeemed ${c.name}`, now);
  p.mortgaged = false;
  ev.push({ type: 'REDEEMED', teamId, index, cost });
  ev.push({ type: 'CASH_CHANGED', teamId, delta: -cost, reason: 'redeem', detail: c.name });
}

function declareBankruptcy(s: RoomState, teamId: TeamId, now: number, ev: GameEvent[]): void {
  const t = requireTeam(s, teamId);
  if (s.auction?.highestBidderId === teamId) {
    fail('HOLDS_HIGHEST_BID', 'You cannot declare bankruptcy while holding the highest bid');
  }
  for (const trade of s.trades) {
    if (trade.fromTeamId === teamId && (trade.status === 'open' || trade.status === 'countered')) {
      trade.status = 'cancelled';
      ev.push({ type: 'TRADE_CANCELLED', threadId: trade.id, reason: 'bankruptcy declared' });
    }
  }
  for (const p of ownedBy(s, teamId)) {
    if (p.mortgaged || p.locked) continue;
    // Tiers are sold back to the bank before the component is mortgaged, the
    // same order a forced settlement uses.
    if (upgradesOn(s)) {
      const refund = stripUpgrades(s, p.index);
      if (refund > 0) {
        const c = componentAt(p.index);
        credit(s, teamId, refund, 'downgrade', `sold ${c?.name ?? p.index} back to Base`, now);
        ev.push({ type: 'DOWNGRADED', teamId, index: p.index, level: 0, refund, forced: true });
        ev.push({ type: 'CASH_CHANGED', teamId, delta: refund, reason: 'downgrade', detail: 'bankruptcy' });
      }
    }
    mortgage(s, teamId, p.index, now, ev);
  }
  const debt = s.debts[teamId];
  if (debt) {
    const paid = Math.min(t.cash, debt.amount);
    if (paid > 0) {
      credit(s, teamId, -paid, 'debt_settlement', 'bankruptcy settlement', now);
      if (debt.creditorId && s.teams[debt.creditorId]) {
        credit(s, debt.creditorId, paid, 'debt_settlement', 'bankruptcy settlement', now);
      }
    }
    if (debt.lockedIndex !== undefined) property(s, debt.lockedIndex).locked = false;
    delete s.debts[teamId];
    ev.push({ type: 'DEBT_SETTLED', teamId, paid, shortfall: debt.amount - paid });
  }
  if (t.cash > 0) {
    credit(s, teamId, -t.cash, 'bankruptcy', 'declared bankruptcy', now);
  }
  markBankrupt(s, teamId, ev);
}

function hostAdjustCash(s: RoomState, teamId: TeamId, delta: number, detail: string, now: number, ev: GameEvent[]): void {
  const t = requireTeam(s, teamId);
  if (!Number.isInteger(delta)) fail('INVALID_INPUT', 'A correction must be a whole number of credits');
  if (t.cash + delta < 0) fail('INSUFFICIENT_FUNDS', 'Cash cannot go below zero');
  credit(s, teamId, delta, 'host_correction', detail, now);
  ev.push({ type: 'HOST_CORRECTION', teamId, delta, detail });
  ev.push({ type: 'CASH_CHANGED', teamId, delta, reason: 'host_correction', detail });
  autoSettleDebt(s, teamId, now, ev);
}

// ---------------------------------------------------------------------------
// Side quests
// ---------------------------------------------------------------------------

function requireOpenQuest(s: RoomState, questId: string) {
  const quest = (s.sideQuests ?? []).find((q) => q.id === questId);
  if (!quest) fail('NOT_FOUND', 'No such side quest');
  if (quest.status !== 'open') fail('WRONG_PHASE', 'That side quest is already closed');
  return quest;
}

/** The host posts a quick challenge during PLAY; any team can claim it. */
function postQuest(s: RoomState, text: string, reward: number, now: number, ev: GameEvent[]): void {
  if (s.stage !== 'PLAY') fail('WRONG_STAGE', 'Side quests run during PLAY');
  const clean = typeof text === 'string' ? text.trim() : '';
  if (clean === '') fail('INVALID_INPUT', 'Describe the side quest');
  if (clean.length > SIDE_QUEST_TEXT_MAX_LENGTH) {
    fail('INVALID_INPUT', `A side quest may be at most ${SIDE_QUEST_TEXT_MAX_LENGTH} characters`);
  }
  if (!Number.isInteger(reward) || reward < SIDE_QUEST_MIN_REWARD || reward > SIDE_QUEST_MAX_REWARD) {
    fail('INVALID_INPUT', `The reward must be a whole number from ${SIDE_QUEST_MIN_REWARD} to ${SIDE_QUEST_MAX_REWARD}`);
  }
  const quests = (s.sideQuests ??= []);
  if (quests.filter((q) => q.status === 'open').length >= SIDE_QUEST_MAX_OPEN) {
    fail('INVALID_INPUT', `At most ${SIDE_QUEST_MAX_OPEN} side quests can be open at once`);
  }
  const id = `q${quests.length + 1}`;
  quests.push({ id, text: clean, reward, status: 'open', claims: [], winnerId: null, postedAt: now });
  ev.push({ type: 'QUEST_POSTED', questId: id, text: clean, reward });
}

/** A team says it has done the quest; the host checks and decides. */
function claimQuest(s: RoomState, teamId: TeamId, questId: string, ev: GameEvent[]): void {
  requireTeam(s, teamId);
  const quest = requireOpenQuest(s, questId);
  if (quest.claims.includes(teamId)) fail('ALREADY_ATTEMPTED', 'Your claim is already waiting for the host');
  quest.claims.push(teamId);
  ev.push({ type: 'QUEST_CLAIMED', questId, teamId });
}

/** The host pays the reward to one team and closes the quest. A claim is not required. */
function awardQuest(s: RoomState, questId: string, teamId: TeamId, now: number, ev: GameEvent[]): void {
  if (s.stage !== 'PLAY') fail('WRONG_STAGE', 'Side quest rewards are paid during PLAY');
  const quest = requireOpenQuest(s, questId);
  requireTeam(s, teamId);
  quest.status = 'done';
  quest.winnerId = teamId;
  quest.claims = [];
  credit(s, teamId, quest.reward, 'side_quest', `side quest: ${quest.text}`, now);
  ev.push({ type: 'QUEST_COMPLETED', questId, teamId, reward: quest.reward });
  ev.push({ type: 'CASH_CHANGED', teamId, delta: quest.reward, reason: 'side_quest', detail: quest.text });
  autoSettleDebt(s, teamId, now, ev);
}

function rejectQuestClaim(s: RoomState, questId: string, teamId: TeamId, ev: GameEvent[]): void {
  const quest = requireOpenQuest(s, questId);
  if (!quest.claims.includes(teamId)) fail('NOT_FOUND', 'That team has not claimed this quest');
  quest.claims = quest.claims.filter((id) => id !== teamId);
  ev.push({ type: 'QUEST_CLAIM_REJECTED', questId, teamId });
}

function cancelQuest(s: RoomState, questId: string, ev: GameEvent[]): void {
  const quest = requireOpenQuest(s, questId);
  quest.status = 'cancelled';
  quest.claims = [];
  ev.push({ type: 'QUEST_CANCELLED', questId });
}

// ---------------------------------------------------------------------------
// Trading
// ---------------------------------------------------------------------------

/**
 * Thread ids come from the state itself, never a module counter, so a
 * restored room and a replayed seed produce exactly the same ids.
 */
function newThreadId(s: RoomState): string {
  return `${s.id}-t${s.trades.length}`;
}

function liveOutgoing(s: RoomState, teamId: TeamId) {
  return s.trades.find(
    (t) => t.fromTeamId === teamId && (t.status === 'open' || t.status === 'countered'),
  );
}

function findThread(s: RoomState, threadId: string) {
  const thread = s.trades.find((t) => t.id === threadId);
  if (!thread) fail('TRADE_NOT_FOUND', 'That offer no longer exists');
  return thread;
}

function sendTrade(
  s: RoomState,
  teamId: TeamId,
  toTeamId: TeamId,
  from: TradeSide,
  to: TradeSide,
  note: string,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  requireTeam(s, teamId);
  if (s.stage !== 'PLAY') fail('WRONG_STAGE', 'Trading is only open during PLAY');
  if (liveOutgoing(s, teamId)) fail('TRADE_SLOT_TAKEN', 'You already have an open offer');
  if (isInDebt(s, teamId) && from.cash > 0) fail('IN_DEBT', 'A team in debt may not offer cash');
  const problem = validateTrade(s, teamId, toTeamId, from, to, note);
  if (problem) fail('TRADE_INVALID', problem);
  const id = newThreadId(s);
  s.trades.push({
    id,
    fromTeamId: teamId,
    toTeamId,
    from,
    to,
    note,
    status: 'open',
    deadline: now + TRADE_OFFER_SECONDS * 1000,
    counters: 0,
    broadcast: false,
    responses: [],
  });
  ev.push({ type: 'TRADE_SENT', threadId: id, fromTeamId: teamId, toTeamId });
  void rng;
}

function cancelTrade(s: RoomState, teamId: TeamId, threadId: string, ev: GameEvent[]): void {
  const thread = findThread(s, threadId);
  if (thread.fromTeamId !== teamId) fail('NOT_YOURS', 'Only the sender may cancel an offer');
  if (thread.status !== 'open' && thread.status !== 'countered') {
    fail('TRADE_NOT_FOUND', 'That offer is already closed');
  }
  thread.status = 'cancelled';
  ev.push({ type: 'TRADE_CANCELLED', threadId, reason: 'cancelled by sender' });
}

function acceptTrade(s: RoomState, teamId: TeamId, threadId: string, now: number, ev: GameEvent[]): void {
  const thread = findThread(s, threadId);
  if (thread.status !== 'open' && thread.status !== 'countered') {
    fail('TRADE_NOT_FOUND', 'That offer is already closed');
  }
  if (thread.broadcast) fail('TRADE_INVALID', 'Respond to a broadcast with a response, not an accept');
  const responder = thread.counters % 2 === 1 ? thread.fromTeamId : thread.toTeamId;
  if (teamId !== responder) fail('NOT_YOURS', 'That offer is not yours to accept');

  // Re-check atomically: ownership, cash and card limits may have changed.
  const problem = validateTrade(s, thread.fromTeamId, thread.toTeamId as TeamId, thread.from, thread.to, thread.note);
  if (problem) {
    // A failed re-check cancels the offer rather than rejecting the command,
    // so every team sees why the trade fell through.
    thread.status = 'cancelled';
    ev.push({ type: 'TRADE_CANCELLED', threadId, reason: problem });
    return;
  }
  executeTrade(s, thread.fromTeamId, thread.toTeamId as TeamId, thread.from, thread.to, now, ev);
  thread.status = 'accepted';
  ev.push({ type: 'TRADE_ACCEPTED', threadId });
  cancelTradesForProperties(
    s,
    [...thread.from.components, ...thread.to.components],
    'component sold in another trade',
    ev,
  );
  autoSettleDebt(s, thread.fromTeamId, now, ev);
  autoSettleDebt(s, thread.toTeamId as TeamId, now, ev);
}

function rejectTrade(s: RoomState, teamId: TeamId, threadId: string, ev: GameEvent[]): void {
  const thread = findThread(s, threadId);
  if (thread.status !== 'open' && thread.status !== 'countered') {
    fail('TRADE_NOT_FOUND', 'That offer is already closed');
  }
  const responder = thread.counters % 2 === 1 ? thread.fromTeamId : thread.toTeamId;
  if (teamId !== responder) fail('NOT_YOURS', 'That offer is not yours to reject');
  thread.status = 'rejected';
  ev.push({ type: 'TRADE_REJECTED', threadId });
}

function counterTrade(
  s: RoomState,
  teamId: TeamId,
  threadId: string,
  from: TradeSide,
  to: TradeSide,
  note: string,
  now: number,
  ev: GameEvent[],
): void {
  const thread = findThread(s, threadId);
  if (thread.status !== 'open' && thread.status !== 'countered') {
    fail('TRADE_NOT_FOUND', 'That offer cannot be countered');
  }
  if (thread.broadcast) fail('TRADE_INVALID', 'Use a broadcast response instead');
  const responder = thread.counters % 2 === 1 ? thread.fromTeamId : thread.toTeamId;
  if (teamId !== responder) fail('NOT_YOURS', 'Only the responder may counter');
  const problem = validateTrade(s, thread.fromTeamId, thread.toTeamId as TeamId, from, to, note);
  if (problem) fail('TRADE_INVALID', problem);
  thread.from = from;
  thread.to = to;
  thread.note = note;
  thread.counters += 1;
  thread.status = 'countered';
  thread.deadline = now + TRADE_OFFER_SECONDS * 1000;
  ev.push({ type: 'TRADE_COUNTERED', threadId, teamId });
}

/** A debtor's one offer to every team at once. */
function broadcastOffer(
  s: RoomState,
  teamId: TeamId,
  items: TradeSide,
  askingCash: number,
  note: string,
  now: number,
  rng: Rng,
  ev: GameEvent[],
): void {
  requireTeam(s, teamId);
  const debt = s.debts[teamId];
  if (!debt) fail('NO_DEBT', 'Only a team in debt may broadcast an offer');
  if (liveOutgoing(s, teamId)) fail('TRADE_SLOT_TAKEN', 'You already have an open offer');
  if (items.cash > 0) fail('TRADE_INVALID', 'A broadcast offers items for cash, not cash for cash');
  const others = activeTeams(s).filter((t) => t.id !== teamId);
  const sample = others[0];
  if (!sample) fail('TRADE_INVALID', 'There is nobody to offer to');
  const problem = validateTrade(s, teamId, sample.id, items, { ...emptySide(), cash: askingCash }, note);
  if (problem) fail('TRADE_INVALID', problem);
  const id = newThreadId(s);
  s.trades.push({
    id,
    fromTeamId: teamId,
    toTeamId: 'ALL',
    from: items,
    to: { ...emptySide(), cash: askingCash },
    note,
    status: 'open',
    deadline: debt.deadline,
    counters: 0,
    broadcast: true,
    responses: [],
  });
  ev.push({ type: 'TRADE_SENT', threadId: id, fromTeamId: teamId, toTeamId: 'ALL' });
  void rng;
}

function broadcastRespond(
  s: RoomState,
  teamId: TeamId,
  threadId: string,
  cash: number,
  accepted: boolean,
  now: number,
  ev: GameEvent[],
): void {
  const thread = findThread(s, threadId);
  if (!thread.broadcast || thread.status !== 'open') fail('TRADE_NOT_FOUND', 'That broadcast is closed');
  requireTeam(s, teamId);
  if (teamId === thread.fromTeamId) fail('NOT_YOURS', 'You cannot respond to your own broadcast');
  if (thread.responses.some((r) => r.teamId === teamId)) fail('ALREADY_RESPONDED', 'One response per team');
  const amount = accepted ? thread.to.cash : cash;
  if (!Number.isInteger(amount) || amount <= 0) fail('INVALID_INPUT', 'Offer a whole number of credits');
  if (amount > availableCash(s, teamId)) fail('INSUFFICIENT_FUNDS', 'You do not have that much free cash');
  const problem = validateTrade(s, thread.fromTeamId, teamId, thread.from, { ...emptySide(), cash: amount }, thread.note);
  if (problem) fail('TRADE_INVALID', problem);
  thread.responses.push({ teamId, cash: amount, accepted, at: now });
  ev.push({ type: 'BROADCAST_RESPONDED', threadId, teamId, cash: amount });
}

function broadcastPick(
  s: RoomState,
  teamId: TeamId,
  threadId: string,
  responderId: TeamId,
  now: number,
  ev: GameEvent[],
): void {
  const thread = findThread(s, threadId);
  if (!thread.broadcast || thread.status !== 'open') fail('TRADE_NOT_FOUND', 'That broadcast is closed');
  if (teamId !== thread.fromTeamId) fail('NOT_YOURS', 'Only the debtor picks a response');
  const response = thread.responses.find((r) => r.teamId === responderId);
  if (!response) fail('TRADE_NOT_FOUND', 'That team has not responded');
  settleBroadcast(s, thread.id, response.teamId, response.cash, now, ev);
}

function settleBroadcast(
  s: RoomState,
  threadId: string,
  buyerId: TeamId,
  cash: number,
  now: number,
  ev: GameEvent[],
): void {
  const thread = s.trades.find((t) => t.id === threadId);
  if (!thread) return;
  const to: TradeSide = { ...emptySide(), cash };
  const problem = validateTrade(s, thread.fromTeamId, buyerId, thread.from, to, thread.note);
  if (problem) {
    thread.status = 'cancelled';
    ev.push({ type: 'TRADE_CANCELLED', threadId, reason: problem });
    return;
  }
  executeTrade(s, thread.fromTeamId, buyerId, thread.from, to, now, ev);
  thread.status = 'accepted';
  ev.push({ type: 'TRADE_ACCEPTED', threadId });
  cancelTradesForProperties(
    s,
    [...thread.from.components, ...to.components],
    'component sold in another trade',
    ev,
  );
  autoSettleDebt(s, thread.fromTeamId, now, ev);
}

function cancelTradesForProperties(
  s: RoomState,
  indices: readonly TileIndex[],
  reason: string,
  ev: GameEvent[],
): void {
  if (indices.length === 0) return;
  const moved = new Set(indices);
  for (const trade of s.trades) {
    if (trade.status !== 'open' && trade.status !== 'countered') continue;
    const touches =
      trade.from.components.some((i) => moved.has(i)) ||
      trade.to.components.some((i) => moved.has(i));
    if (touches) {
      trade.status = 'cancelled';
      ev.push({ type: 'TRADE_CANCELLED', threadId: trade.id, reason });
    }
  }
}

// ---------------------------------------------------------------------------
// Debt resolution
// ---------------------------------------------------------------------------

/**
 * Closes a debt window: resolve any emergency broadcast, cancel the debtor's
 * other offers, then auto-mortgage cheapest first.
 */
function resolveDebtNow(s: RoomState, teamId: TeamId, now: number, ev: GameEvent[]): void {
  const debt = s.debts[teamId];
  if (!debt) return;

  const broadcast = s.trades.find((t) => t.fromTeamId === teamId && t.broadcast && t.status === 'open');
  if (broadcast) {
    const best = [...broadcast.responses].sort((a, b) => b.cash - a.cash || a.at - b.at)[0];
    if (best) {
      settleBroadcast(s, broadcast.id, best.teamId, best.cash, now, ev);
    } else {
      broadcast.status = 'expired';
      ev.push({ type: 'TRADE_EXPIRED', threadId: broadcast.id });
    }
  }

  for (const trade of s.trades) {
    if (trade.fromTeamId === teamId && (trade.status === 'open' || trade.status === 'countered')) {
      trade.status = 'cancelled';
      ev.push({ type: 'TRADE_CANCELLED', threadId: trade.id, reason: 'debt window closed' });
    }
  }

  if (!s.debts[teamId]) return;
  forceSettleDebt(s, teamId, now, ev);
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

/** Applies every timeout default. Called by the server on a timer. */
function tick(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  // Plan and design auto-approve after three minutes without a judge.
  autoApproveDue(s, now, ev);

  for (const [teamId, debt] of Object.entries(s.debts)) {
    if (now >= debt.deadline) resolveDebtNow(s, teamId, now, ev);
  }

  if (s.auction && now >= s.auction.deadline) {
    closeAuction(s, now, ev);
    if (s.turn?.resolve?.kind === 'auction') openTurnEnd(s, now, rng, ev);
  }

  if (s.hackathon && now >= s.hackathon.deadline) {
    closeHackathon(s, now, rng, ev);
  }

  const turn = s.turn;
  if (!turn || s.stage !== 'PLAY' || now < turn.deadline) return;

  switch (turn.phase) {
    case 'ROLL':
      return roll(s, turn.teamId, now, rng, ev);
    case 'REROLL_PROMPT':
      return moveAndResolve(s, now, rng, ev);
    case 'CARD_DISCARD': {
      const card = turn.pendingCard;
      if (card) {
        const t = team(s, turn.teamId);
        const at = t.cards.lastIndexOf(card);
        if (at !== -1) t.cards.splice(at, 1);
        turn.pendingCard = null;
        ev.push({ type: 'CARD_DISCARDED', teamId: turn.teamId, card });
      }
      return openTurnEnd(s, now, rng, ev);
    }
    case 'TURN_END':
      if (mustRollAgain(turn)) return roll(s, turn.teamId, now, rng, ev);
      return endTurn(s, now, rng, ev);
    case 'RESOLVE':
      return resolveTimeout(s, now, rng, ev);
    default:
      return;
  }
}

function resolveTimeout(s: RoomState, now: number, rng: Rng, ev: GameEvent[]): void {
  const turn = s.turn;
  const r = turn?.resolve;
  if (!turn || !r) return;
  switch (r.kind) {
    case 'buy_question':
    case 'duel_question':
    case 'penalty_question':
      ev.push({ type: 'ANSWERED', teamId: turn.teamId, correct: false });
      return settleQuestion(s, turn.teamId, false, now, rng, ev);
    case 'buy_or_pass': {
      // No choice in time is a pass: to auction if the team could have paid,
      // otherwise the turn simply ends and the component stays on the market.
      const c = componentAt(r.index);
      if (c && canAffordComponent(s, turn.teamId, c.price)) {
        return startAuction(s, r.index, null, now, rng, ev);
      }
      ev.push({ type: 'BUY_SKIPPED', teamId: turn.teamId, index: r.index });
      return openTurnEnd(s, now, rng, ev);
    }
    case 'rent_choice':
      return rentChoice(s, turn.teamId, 'pay', now, rng, ev);
    case 'mystery_choice':
      return openTurnEnd(s, now, rng, ev);
    case 'auction':
      closeAuction(s, now, ev);
      return openTurnEnd(s, now, rng, ev);
    case 'hackathon':
      return closeHackathon(s, now, rng, ev);
    default:
      return openTurnEnd(s, now, rng, ev);
  }
}

export { playElapsedMs };
export const __internals = { closeAuction, resolveDebtNow, COMPONENTS };
