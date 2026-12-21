/**
 * Seeded game simulator. Drives a room with plausible random play until
 * PLAY ends, asserting the invariants after every accepted command.
 */
import { COMPONENTS } from '../board.js';
import { QUESTION_OPTION_COUNT } from '../config.js';
import type { RoomState, TeamId } from '../types.js';
import { apply } from './apply.js';
import type { Command } from './commands.js';
import { checkInvariants } from './invariants.js';
import { createRng, type Rng } from './rng.js';
import { createRoom } from './state.js';
import { buildQuestions } from './testing.js';

export interface SimulationResult {
  seed: string;
  teams: number;
  steps: number;
  rejected: number;
  accepted: number;
  finalStage: RoomState['stage'];
  state: RoomState;
}

export class SimulationFailure extends Error {
  constructor(
    readonly seed: string,
    readonly step: number,
    readonly command: Command,
    readonly problems: string[],
  ) {
    super(
      `Seed ${seed} broke an invariant at step ${step} after ${command.type}:\n- ${problems.join('\n- ')}`,
    );
    this.name = 'SimulationFailure';
  }
}

/** Candidate commands that make sense in the current state. */
function candidates(state: RoomState, rng: Rng): Command[] {
  const out: Command[] = [];
  const turn = state.turn;
  const option = rng.int(0, QUESTION_OPTION_COUNT - 1);

  if (turn) {
    const teamId = turn.teamId;
    switch (turn.phase) {
      case 'ROLL':
        out.push({ type: 'ROLL', teamId });
        break;
      case 'REROLL_PROMPT':
        out.push({ type: 'USE_REROLL', teamId }, { type: 'KEEP_ROLL', teamId });
        break;
      case 'CARD_DISCARD': {
        const card = state.teams[teamId]?.cards[rng.int(0, Math.max(0, (state.teams[teamId]?.cards.length ?? 1) - 1))];
        if (card) out.push({ type: 'DISCARD_CARD', teamId, card });
        break;
      }
      case 'TURN_END': {
        out.push({ type: 'END_TURN', teamId });
        const component = COMPONENTS[rng.int(0, COMPONENTS.length - 1)];
        if (component) {
          out.push({ type: 'MORTGAGE', teamId, index: component.index });
          out.push({ type: 'REDEEM', teamId, index: component.index });
        }
        out.push({ type: 'ARM_DOUBLE_RENT', teamId });
        // Upgrade mode: push both directions so the fuzzer exercises buying a
        // tier, selling one back, and every rejection in between.
        const owned = COMPONENTS.filter((c) => state.properties[c.index]?.ownerId === teamId);
        const pick = owned[rng.int(0, Math.max(0, owned.length - 1))];
        if (pick) {
          out.push({ type: 'UPGRADE_COMPONENT', teamId, index: pick.index });
          out.push({ type: 'DOWNGRADE_COMPONENT', teamId, index: pick.index });
        }
        if (component) {
          out.push({ type: 'UPGRADE_COMPONENT', teamId, index: component.index });
          out.push({ type: 'DOWNGRADE_COMPONENT', teamId, index: component.index });
        }
        break;
      }
      case 'RESOLVE': {
        const kind = turn.resolve?.kind;
        if (kind === 'buy_question' || kind === 'duel_question' || kind === 'penalty_question') {
          out.push({ type: 'ANSWER', teamId, option });
          out.push({ type: 'USE_HINT', teamId });
          out.push({ type: 'USE_JAIL_PASS', teamId });
        } else if (kind === 'buy_or_pass') {
          out.push({ type: 'BUY', teamId }, { type: 'PASS_BUY', teamId }, { type: 'SKIP_BUY', teamId });
        } else if (kind === 'rent_choice') {
          out.push(
            { type: 'RENT_CHOICE', teamId, choice: 'pay' },
            { type: 'RENT_CHOICE', teamId, choice: 'duel' },
            { type: 'RENT_CHOICE', teamId, choice: 'shield' },
          );
        } else if (kind === 'mystery_choice') {
          out.push({ type: 'MYSTERY_CHOICE', teamId, accept: rng.next() < 0.5 });
        } else if (kind === 'hackathon') {
          for (const t of Object.values(state.teams)) {
            out.push({ type: 'HACKATHON_ANSWER', teamId: t.id, option });
          }
        }
        break;
      }
      default:
        break;
    }
  }

  const live = Object.values(state.teams).filter((t) => t.status !== 'removed');

  if (state.auction) {
    for (const t of live) {
      if (t.id === state.auction.excludedTeamId) continue;
      const base = state.auction.highestBid ?? state.auction.openingBid;
      out.push({ type: 'BID', teamId: t.id, amount: base + rng.int(0, 3) * 10 });
    }
  }

  // Trades and debt actions can happen at any time.
  const a = live[rng.int(0, Math.max(0, live.length - 1))];
  const b = live[rng.int(0, Math.max(0, live.length - 1))];
  if (a && b && a.id !== b.id) {
    const mine = COMPONENTS.filter((c) => state.properties[c.index]?.ownerId === a.id);
    const theirs = COMPONENTS.filter((c) => state.properties[c.index]?.ownerId === b.id);
    const give = mine[rng.int(0, Math.max(0, mine.length - 1))];
    const take = theirs[rng.int(0, Math.max(0, theirs.length - 1))];
    if (give && take) {
      out.push({
        type: 'SEND_TRADE',
        teamId: a.id,
        toTeamId: b.id,
        from: { cash: 0, components: [give.index], cards: [] },
        to: { cash: 0, components: [take.index], cards: [] },
      });
    }
    if (give) {
      out.push({
        type: 'BROADCAST_OFFER',
        teamId: a.id,
        items: { cash: 0, components: [give.index], cards: [] },
        askingCash: give.price,
      });
    }
  }

  for (const trade of state.trades) {
    if (trade.status !== 'open' && trade.status !== 'countered') continue;
    if (trade.broadcast) {
      const responder = live.find((t) => t.id !== trade.fromTeamId);
      if (responder) {
        out.push({
          type: 'BROADCAST_RESPOND',
          teamId: responder.id,
          threadId: trade.id,
          cash: trade.to.cash,
          accepted: true,
        });
        out.push({ type: 'BROADCAST_PICK', teamId: trade.fromTeamId, threadId: trade.id, responderId: responder.id });
      }
    } else {
      const responder = trade.status === 'countered' ? trade.fromTeamId : (trade.toTeamId as TeamId);
      out.push({ type: 'ACCEPT_TRADE', teamId: responder, threadId: trade.id });
      out.push({ type: 'REJECT_TRADE', teamId: responder, threadId: trade.id });
      out.push({ type: 'CANCEL_TRADE', teamId: trade.fromTeamId, threadId: trade.id });
    }
  }

  const debtor = Object.keys(state.debts)[0];
  if (debtor && rng.next() < 0.2) out.push({ type: 'DECLARE_BANKRUPTCY', teamId: debtor });

  return out;
}

let cachedQuestions: ReturnType<typeof buildQuestions> | null = null;

export interface SimulationOptions {
  maxSteps?: number;
  /** Re-add the whole ledger after every command. Off for bulk runs. */
  deepLedger?: boolean;
  /** Play this game with component upgrades. Unset: the seed decides. */
  upgrades?: boolean;
}

export function simulate(seed: string, teamCount: number, options: SimulationOptions = {}): SimulationResult {
  const maxSteps = options.maxSteps ?? 2000;
  const deepLedger = options.deepLedger ?? true;
  // One generator for the whole game: re-seeding per command is quadratic.
  const rng = createRng(seed);
  const engineRng = createRng(`${seed}-engine`);
  cachedQuestions ??= buildQuestions();
  const questions = cachedQuestions;
  let state = createRoom({ id: 'SIM', eventId: 'E', name: 'Simulation', seed, questions });
  let now = 1_000_000;
  let accepted = 0;
  let rejected = 0;

  const run = (command: Command, step: number): void => {
    const result = apply(state, command, now, engineRng);
    if (!result.ok) {
      rejected++;
      return;
    }
    state = result.state;
    accepted++;
    const problems = checkInvariants(state, { ledger: deepLedger });
    if (problems.length > 0) throw new SimulationFailure(seed, step, command, problems);
  };

  // Roughly half of all seeds play with upgrades, so the mode gets the same
  // fuzzing as the classic rules rather than a handful of hand-written cases.
  const upgrades = options.upgrades ?? rng.next() < 0.5;
  if (upgrades) run({ type: 'SET_UPGRADE_MODE', enabled: true }, 0);

  for (let i = 0; i < teamCount; i++) run({ type: 'ADD_TEAM', teamId: `T${i}`, name: `Team ${i}` }, 0);
  run({ type: 'START_PLAY' }, 0);

  let step = 0;
  for (; step < maxSteps && state.stage === 'PLAY'; step++) {
    const options = candidates(state, rng);
    if (options.length > 0 && rng.next() < 0.75) {
      const command = options[rng.int(0, options.length - 1)];
      if (command) run(command, step);
    }
    now += rng.int(1, 4) * 1000;
    run({ type: 'TICK' }, step);
  }

  if (state.stage === 'PLAY') {
    now += 60 * 60 * 1000;
    run({ type: 'END_PLAY' }, step);
  }

  return { seed, teams: teamCount, steps: step, rejected, accepted, finalStage: state.stage, state };
}
