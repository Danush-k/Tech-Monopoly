/**
 * Client projections. A client is only ever sent its own secrets:
 * never an answer, never another team's cards, mission or questions.
 */
import {
  DEFAULT_CHANGE_REQUEST,
  DEMO_FINALISTS,
  coverageWarnings,
  poolFor,
  LAST_ROUND_START_SECONDS,
  playElapsedMs,
  QUESTION_OPTION_COUNT,
  type PublicQuestion,
  type Role,
  type RoomState,
  type Submission,
  type TeamId,
  findQuestion,
  rank,
  round2,
} from '@tm/shared';

export interface PublicTeam {
  id: TeamId;
  name: string;
  members: string[];
  cash: number;
  position: number;
  status: string;
  order: number;
  colour?: string;
  connected: boolean;
  cardCount: number;
  armedDouble: boolean;
  twistCount: number;
  hasMission: boolean;
  duelsWon: number;
  tradesCompleted: number;
  /** Whether the team sent its product plan in PLANNING. The text itself is not public. */
  hasProductPlan: boolean;
  /** API Rate Limit: own turns left on which the team cannot buy. */
  rateLimitTurns: number;
  protectedTurns: number;
}

export interface ClientView {
  room: {
    id: string;
    name: string;
    stage: string;
    settings: RoomState['settings'];
    paused: boolean;
    serverTime: number;
    playStartedAt: number | null;
    /** Server time after which no new round starts (pauses push it back). Null before play. */
    lastRoundBy: number | null;
    changeRequest: string | null;
    /** Which game this is in the room: it goes up each time the room is reset. */
    gameNumber: number;
  };
  teams: PublicTeam[];
  turnOrder: TeamId[];
  properties: RoomState['properties'];
  licences: RoomState['licences'];
  turn: PublicTurn | null;
  auction: RoomState['auction'];
  debts: RoomState['debts'];
  trades: RoomState['trades'];
  market: RoomState['market'];
  marketShifted: boolean;
  chat: RoomState['chat'];
  hackathon: { deadline: number; attempted: TeamId[]; winnerId: TeamId | null } | null;
  netWorthFrozen: Record<TeamId, number> | null;
  /** Only present for the team that is being asked. */
  question: PublicQuestion | null;
  /** Only present for the viewing team. */
  me: MeView | null;
  /** Every team's product plan, for judges and hosts only; empty for everyone else. */
  productPlans: Record<TeamId, string>;
  ledgerTail: RoomState['ledger'];
  /** A team sees only its own submissions; judges, hosts and organisers see all. */
  submissions: Submission[];
  scoring: RoomState['scoring'];
  /** Side quests: public, so the projector and every team see them. */
  sideQuests: NonNullable<RoomState['sideQuests']>;
  /** Hosts and the organiser see how complete the room's question bank is. Never the questions. */
  questionBank: QuestionBankSummary | null;
  /** Live standings, so every screen shows the same numbers. */
  standings: {
    teamId: TeamId;
    provisional: number;
    final: number;
    passedFeatures: number;
    netWorth: number;
    tied: boolean;
    /** Position across every room in the event (1 = best). */
    eventRank: number;
    /** In the top DEMO_FINALISTS across every room. */
    finalist: boolean;
  }[];
}

export interface PublicTurn {
  round: number;
  teamId: TeamId;
  phase: string;
  deadline: number;
  dice: [number, number] | null;
  bonusRollUsed?: boolean;
  rateLimited: boolean;
  resolveKind: string | null;
  resolveIndex: number | null;
  rentAmount: number | null;
}

export interface MeView {
  id: TeamId;
  cards: RoomState['teams'][string]['cards'];
  mission: string | null;
  twists: string[];
  correctAnswers: number;
  productPlan: string | null;
}

const LEDGER_TAIL = 50;

function publicTeam(team: RoomState['teams'][string]): PublicTeam {
  return {
    id: team.id,
    name: team.name,
    members: team.members,
    cash: team.cash,
    position: team.position,
    status: team.status,
    order: team.order,
    ...(team.colour ? { colour: team.colour } : {}),
    connected: team.connected,
    cardCount: team.cards.length,
    armedDouble: team.armedDouble,
    twistCount: team.twists.length,
    hasMission: team.mission !== null,
    duelsWon: team.duelsWon,
    tradesCompleted: team.tradesCompleted,
    hasProductPlan: Boolean(team.productPlan),
    rateLimitTurns: team.rateLimitTurns ?? 0,
    protectedTurns: team.protectedTurns ?? 0,
  };
}

/** Judges and hosts read every product plan; a team only ever sees its own (in `me`). */
function productPlansFor(state: RoomState, role: Role): Record<TeamId, string> {
  if (role !== 'judge' && role !== 'host' && role !== 'organiser') return {};
  const plans: Record<TeamId, string> = {};
  for (const team of Object.values(state.teams)) {
    if (team.productPlan) plans[team.id] = team.productPlan;
  }
  return plans;
}

function publicTurn(state: RoomState): PublicTurn | null {
  const turn = state.turn;
  if (!turn) return null;
  return {
    round: turn.round,
    teamId: turn.teamId,
    phase: turn.phase,
    deadline: turn.deadline,
    dice: turn.dice,
    bonusRollUsed: Boolean(turn.bonusRollUsed),
    rateLimited: Boolean(turn.rateLimited),
    resolveKind: turn.resolve?.kind ?? null,
    resolveIndex: turn.resolve?.index ?? null,
    rentAmount: turn.resolve?.rentAmount ?? null,
  };
}

/**
 * Builds the question a team may see. The answer is never included, and the
 * options are reordered server side so the position of the right answer
 * cannot be inferred from the bank.
 */
function questionFor(state: RoomState, teamId: TeamId | undefined): PublicQuestion | null {
  const turn = state.turn;
  const resolve = turn?.resolve;
  if (!turn || !resolve || !resolve.questionId || !resolve.optionOrder) return null;

  const isHackathon = resolve.kind === 'hackathon';
  // Only the active team sees its own question; a hackathon goes to everyone.
  if (!isHackathon && turn.teamId !== teamId) return null;

  const question = findQuestion(state, resolve.questionId);
  if (!question) return null;

  const options = resolve.optionOrder.map((original) => question.options[original] ?? '');
  if (options.length !== QUESTION_OPTION_COUNT) return null;

  return {
    id: question.id,
    type: question.type,
    text: question.text,
    options,
    hiddenOptions: resolve.hiddenOptions ?? [],
    deadline: turn.deadline,
  };
}

export function viewFor(
  state: RoomState,
  role: Role,
  teamId: TeamId | undefined,
  now: number,
  allRooms: RoomState[] = [state],
): ClientView {
  const me = teamId ? state.teams[teamId] : undefined;
  return {
    room: {
      id: state.id,
      name: state.name,
      stage: state.stage,
      settings: state.settings,
      paused: state.paused,
      serverTime: now,
      playStartedAt: state.playStartedAt,
      lastRoundBy:
        state.playStartedAt === null
          ? null
          : now + (LAST_ROUND_START_SECONDS * 1000 - playElapsedMs(state, now)),
      changeRequest: changeRequestFor(state, role),
      gameNumber: state.gameNumber ?? 1,
    },
    teams: Object.values(state.teams).map(publicTeam),
    turnOrder: state.turnOrder,
    properties: state.properties,
    licences: state.licences,
    turn: publicTurn(state),
    auction: state.auction,
    debts: state.debts,
    trades: tradesFor(state, role, teamId),
    market: state.market,
    marketShifted: state.marketShifted,
    chat: state.chat.filter((m) => !m.deleted || role === 'host' || role === 'organiser'),
    hackathon: state.hackathon
      ? {
          deadline: state.hackathon.deadline,
          attempted: state.hackathon.attempted,
          winnerId: state.hackathon.winnerId,
        }
      : null,
    netWorthFrozen: state.netWorthFrozen,
    question: questionFor(state, teamId),
    me: me
      ? {
          id: me.id,
          cards: me.cards,
          mission: me.mission,
          twists: me.twists,
          correctAnswers: me.correctAnswers,
          productPlan: me.productPlan ?? null,
        }
      : null,
    productPlans: productPlansFor(state, role),
    ledgerTail: state.ledger.slice(-LEDGER_TAIL),
    submissions: submissionsFor(state, role, teamId),
    scoring: state.scoring,
    sideQuests: state.sideQuests ?? [],
    questionBank: role === 'host' || role === 'organiser' ? questionBankSummary(state) : null,
    // Ranked across the event, then narrowed to this room. Team ids repeat
    // between rooms (both have a T1), so match on the room, not the id.
    standings: rank(standingsPool(state, allRooms))
      .map((row, i) => ({ ...row, eventRank: i + 1 }))
      .filter((row) => row.roomId === state.id)
      .map((row) => ({
        teamId: row.score.teamId,
        provisional: round2(row.score.provisional),
        final: round2(row.score.final),
        passedFeatures: row.score.passedFeatures,
        netWorth: row.score.netWorth,
        tied: row.tied,
        eventRank: row.eventRank,
        finalist: row.eventRank <= DEMO_FINALISTS,
      })),
  };
}

/**
 * The change request is a surprise: teams and the projector see it only
 * during the CHANGE stage, when they build it. It is hidden again once the
 * host moves on, so the next group at the table never sees it, and the
 * practice room never shows it. Hosts, judges and the organiser always see it.
 * With none set, the event's default request is used.
 */
function changeRequestFor(state: RoomState, role: Role): string | null {
  const text = state.changeRequest ?? DEFAULT_CHANGE_REQUEST;
  if (role === 'host' || role === 'organiser' || role === 'judge') return text;
  const revealed = state.stage === 'CHANGE' && !state.settings.practice;
  return revealed ? text : null;
}

export interface QuestionBankSummary {
  buy: number;
  bug: number;
  security: number;
  hackathon: number;
  /** What is missing against the event minimums; empty when the room is ready. */
  warnings: string[];
}

function questionBankSummary(state: RoomState): QuestionBankSummary {
  const count = (type: string) => poolFor(state.questions, state.id, type as never).length;
  return {
    buy: count('buy'),
    bug: count('bug'),
    security: count('security'),
    hackathon: count('hackathon'),
    // The practice room plays 3 rounds: the event minimums do not apply to it.
    warnings: state.settings.practice ? [] : coverageWarnings(state.questions, state.id),
  };
}

/**
 * A practice room ranks only its own teams, and never appears in the event
 * standings: practice scores must not move the real leaderboard.
 */
function standingsPool(state: RoomState, allRooms: RoomState[]): RoomState[] {
  if (state.settings.practice) return [state];
  return allRooms.filter((room) => !room.settings.practice);
}

function tradesFor(state: RoomState, role: Role, teamId: TeamId | undefined): RoomState['trades'] {
  if (role === 'host' || role === 'organiser') return state.trades;
  if (role === 'team' && teamId) {
    return state.trades.filter((t) => t.broadcast || t.fromTeamId === teamId || t.toTeamId === teamId);
  }
  return state.trades.filter((t) => t.broadcast);
}

/** A team never sees another team's work. */
function submissionsFor(state: RoomState, role: Role, teamId: TeamId | undefined): Submission[] {
  const all = Object.values(state.submissions);
  if (role === 'judge' || role === 'host' || role === 'organiser') return all;
  if (!teamId) return [];
  return all.filter((submission) => submission.teamId === teamId);
}

/** A hard guarantee, asserted in tests: no payload ever carries an answer. */
export function containsSecret(payload: unknown, state: RoomState): string | null {
  const text = JSON.stringify(payload);
  if (text.includes('"answer"')) return 'payload contains an answer field';
  for (const question of state.questions) {
    if (text.includes(`"${question.id}"`) && text.includes('"questions"')) {
      return 'payload contains the question bank';
    }
  }
  return null;
}
