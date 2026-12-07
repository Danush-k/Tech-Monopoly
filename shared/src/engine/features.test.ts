import { describe, expect, it } from 'vitest';
import {
  BANKRUPTCY_PROTECTION_TURNS,
  MAX_TEAMS_LIMIT,
  MOVE_ALLOWANCE_BASE_MS,
  MOVE_ALLOWANCE_PER_SQUARE_MS,
  OPEN_SOURCE_PER_SIDE,
  PASS_START_BONUS,
  PHASE_SECONDS,
  PREMIUM_PLAN_FEE,
  PROMPT_INJECTION_PENALTY,
  RATE_LIMIT_TURNS,
  SIDE_QUEST_MAX_OPEN,
  STARTING_CASH,
} from '../config.js';
import { CORRECT, WRONG, harness } from './testing.js';
import { beginTurn } from './turn.js';

type H = ReturnType<typeof harness>;

/** Puts `teamId` on turn and lands it on the Chance tile (2) holding `cardId`. Passes Start. */
function drawChance(h: H, teamId: string, cardId: string): void {
  h.state.chanceDeck = [cardId];
  const turn = h.state.turn!;
  turn.teamId = teamId;
  turn.phase = 'ROLL';
  turn.resolve = null;
  h.state.teams[teamId]!.position = 39;
  h.dice(1, 2);
  h.run({ type: 'ROLL', teamId });
  expect(h.state.teams[teamId]!.position).toBe(2);
}

describe('restart and reset', () => {
  it('restarts a finished game from a clean slate when asked', () => {
    const h = harness();
    h.state.teams['A']!.colour = '#123456';
    h.run({ type: 'HOST_ADJUST_CASH', teamId: 'A', delta: 300, detail: 'test' });
    h.state.properties[1]!.ownerId = 'B';
    h.run({ type: 'END_PLAY' });
    expect(h.state.netWorthFrozen).not.toBeNull();

    expect(h.tryRun({ type: 'START_PLAY' })).toBe('WRONG_STAGE');
    h.run({ type: 'START_PLAY', restart: true });

    expect(h.state.stage).toBe('PLAY');
    expect(h.state.turn?.round).toBe(1);
    expect(h.cash('A')).toBe(STARTING_CASH);
    expect(h.state.properties[1]!.ownerId).toBeNull();
    expect(h.state.netWorthFrozen).toBeNull();
    expect(h.state.ledger).toEqual([]);
    expect(h.state.gameNumber).toBe(2);
    expect(h.state.teams['A']!.colour).toBe('#123456');
    expect(h.state.teams['A']!.name).toBe('Team A');
  });

  it('resets a room back to the lobby, even mid-game and paused', () => {
    const h = harness();
    h.run({ type: 'PAUSE' });
    h.run({ type: 'RESET_ROOM' });
    expect(h.state.stage).toBe('LOBBY');
    expect(h.state.paused).toBe(false);
    expect(h.state.turn).toBeNull();
    expect(h.state.playStartedAt).toBeNull();
    expect(Object.keys(h.state.teams)).toEqual(['A', 'B']);
    // Teams can join again and a normal start works.
    h.run({ type: 'ADD_TEAM', teamId: 'C', name: 'Team C' });
    h.run({ type: 'START_PLAY' });
    expect(h.state.stage).toBe('PLAY');
  });

  it('keeps removed teams out after a reset', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.run({ type: 'REMOVE_TEAM', teamId: 'C' });
    h.run({ type: 'RESET_ROOM' });
    expect(h.state.teams['C']!.status).toBe('removed');
  });
});

describe('team limit', () => {
  it('lets the organiser raise and lower the limit within bounds', () => {
    const h = harness({ start: false });
    h.run({ type: 'SET_MAX_TEAMS', maxTeams: 3 });
    h.run({ type: 'ADD_TEAM', teamId: 'C', name: 'Team C' });
    expect(h.tryRun({ type: 'ADD_TEAM', teamId: 'D', name: 'Team D' })).toBe('ROOM_FULL');
    h.run({ type: 'SET_MAX_TEAMS', maxTeams: MAX_TEAMS_LIMIT });
    h.run({ type: 'ADD_TEAM', teamId: 'D', name: 'Team D' });
    expect(h.tryRun({ type: 'SET_MAX_TEAMS', maxTeams: MAX_TEAMS_LIMIT + 1 })).toBe('INVALID_INPUT');
    expect(h.tryRun({ type: 'SET_MAX_TEAMS', maxTeams: 3 })).toBe('INVALID_INPUT');
  });
});

describe('practice length', () => {
  it('ends play after the room’s own round count', () => {
    const h = harness();
    h.state.settings.maxRounds = 1;
    for (let i = 0; i < 400 && h.state.stage === 'PLAY'; i++) h.advance(30);
    expect(h.state.stage).toBe('CHANGE');
    expect(h.events.filter((e) => e.type === 'ROUND_STARTED').map((e) => (e as { round: number }).round)).toEqual([1]);
  });
});

describe('AI cards', () => {
  it('Token Crash costs 75', () => {
    const h = harness();
    drawChance(h, 'A', 'token_crash');
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS - 75);
  });

  it('Free Tier Boost pays 100', () => {
    const h = harness();
    drawChance(h, 'A', 'free_tier_boost');
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS + 100);
  });

  it('API Rate Limit blocks buying on the next two turns only', () => {
    const h = harness();
    drawChance(h, 'A', 'api_rate_limit');
    expect(h.state.teams['A']!.rateLimitTurns).toBe(RATE_LIMIT_TURNS);
    // Hand the turn to B and back so A's next turn begins.
    h.run({ type: 'END_TURN', teamId: 'A' });
    h.state.turn!.phase = 'TURN_END';
    h.run({ type: 'END_TURN', teamId: 'B' });
    expect(h.state.turn!.teamId).toBe('A');
    expect(h.state.turn!.rateLimited).toBe(true);
    expect(h.tryRun({ type: 'BUY_LICENCE', teamId: 'A', index: 1 })).toBe('RATE_LIMITED');
    expect(h.state.teams['A']!.rateLimitTurns).toBe(1);
    // Landing on an unowned component skips the buy question and auctions it.
    h.state.teams['A']!.position = 0;
    h.dice(1, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(3);
    expect(h.events.some((e) => e.type === 'RATE_LIMIT_BLOCKED')).toBe(true);
    expect(h.state.auction?.index).toBe(3);
  });

  it('Prompt Injection: a wrong answer pays the attacker', () => {
    const h = harness();
    drawChance(h, 'A', 'prompt_injection');
    expect(h.state.turn!.resolve!.penaltyReason).toBe('prompt_injection');
    expect(h.state.turn!.resolve!.creditorId).toBe('B');
    const b = h.cash('B');
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS - PROMPT_INJECTION_PENALTY);
    expect(h.cash('B')).toBe(b + PROMPT_INJECTION_PENALTY);
  });

  it('Prompt Injection: a right answer blocks it', () => {
    const h = harness();
    drawChance(h, 'A', 'prompt_injection');
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS);
  });

  it('Open Source Release pays per side owned', () => {
    const h = harness();
    h.state.properties[1]!.ownerId = 'A'; // ACCESS
    h.state.properties[11]!.ownerId = 'A'; // CORE side
    drawChance(h, 'A', 'open_source_release');
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS + 2 * OPEN_SOURCE_PER_SIDE);
  });

  it('Premium Plan collects from every other team, never more than they have', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.run({ type: 'HOST_ADJUST_CASH', teamId: 'C', delta: 10 - STARTING_CASH, detail: 'test' });
    drawChance(h, 'A', 'premium_plan');
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS + PREMIUM_PLAN_FEE + 10);
    expect(h.cash('B')).toBe(STARTING_CASH - PREMIUM_PLAN_FEE);
    expect(h.cash('C')).toBe(0);
    expect(h.state.debts['C']).toBeUndefined();
  });
});

describe('side quests', () => {
  it('runs a quest from post to reward', () => {
    const h = harness();
    h.run({ type: 'POST_QUEST', text: 'First working login', reward: 150 });
    const id = h.state.sideQuests![0]!.id;
    h.run({ type: 'CLAIM_QUEST', teamId: 'A', questId: id });
    h.run({ type: 'CLAIM_QUEST', teamId: 'B', questId: id });
    expect(h.tryRun({ type: 'CLAIM_QUEST', teamId: 'B', questId: id })).toBe('ALREADY_ATTEMPTED');
    h.run({ type: 'REJECT_QUEST_CLAIM', questId: id, teamId: 'A' });
    expect(h.state.sideQuests![0]!.claims).toEqual(['B']);
    h.run({ type: 'AWARD_QUEST', questId: id, teamId: 'B' });
    expect(h.cash('B')).toBe(STARTING_CASH + 150);
    expect(h.state.sideQuests![0]!.status).toBe('done');
    expect(h.tryRun({ type: 'AWARD_QUEST', questId: id, teamId: 'A' })).toBe('WRONG_PHASE');
  });

  it('validates quests and closes open ones when play ends', () => {
    const lobby = harness({ start: false });
    expect(lobby.tryRun({ type: 'POST_QUEST', text: 'x', reward: 50 })).toBe('WRONG_STAGE');

    const h = harness();
    expect(h.tryRun({ type: 'POST_QUEST', text: '  ', reward: 50 })).toBe('INVALID_INPUT');
    expect(h.tryRun({ type: 'POST_QUEST', text: 'x', reward: 5000 })).toBe('INVALID_INPUT');
    for (let i = 0; i < SIDE_QUEST_MAX_OPEN; i++) h.run({ type: 'POST_QUEST', text: `q ${i}`, reward: 50 });
    expect(h.tryRun({ type: 'POST_QUEST', text: 'one more', reward: 50 })).toBe('INVALID_INPUT');
    h.run({ type: 'CANCEL_QUEST', questId: 'q1' });
    h.run({ type: 'END_PLAY' });
    expect(h.state.sideQuests!.every((q) => q.status === 'cancelled')).toBe(true);
  });
});

describe('time to decide after a roll', () => {
  /** Team A, starting at Start, rolls a + b; returns the moment of the roll. */
  function rollFromStart(h: H, a: number, b: number): number {
    const turn = h.state.turn!;
    turn.teamId = 'A';
    turn.phase = 'ROLL';
    turn.resolve = null;
    h.state.teams['A']!.position = 0;
    h.dice(a, b);
    const at = h.now;
    h.run({ type: 'ROLL', teamId: 'A' });
    return at;
  }

  it('gives the rent choice its full window after the token has walked', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    const rolledAt = rollFromStart(h, 5, 6);
    const walk = MOVE_ALLOWANCE_BASE_MS + 11 * MOVE_ALLOWANCE_PER_SQUARE_MS;
    expect(h.state.turn!.resolve!.kind).toBe('rent_choice');
    expect(h.state.turn!.deadline).toBe(rolledAt + PHASE_SECONDS.rentChoice * 1000 + walk);

    // Still open just before the deadline, paid by default just after.
    h.now = h.state.turn!.deadline - 1;
    h.run({ type: 'TICK' });
    expect(h.state.turn!.resolve!.kind).toBe('rent_choice');
    h.now += 2;
    h.run({ type: 'TICK' });
    expect(h.cash('A')).toBe(STARTING_CASH - 60);
  });

  it('gives at least ten seconds to decide every short choice', () => {
    for (const key of ['rerollPrompt', 'buyOrPass', 'rentChoice', 'mysteryChoice', 'cardDiscard'] as const) {
      expect(PHASE_SECONDS[key], key).toBeGreaterThanOrEqual(key === 'rerollPrompt' ? 8 : 10);
    }
  });

  it('adds no walking time to a choice that does not follow a roll', () => {
    const h = harness();
    rollFromStart(h, 5, 6); // lands on Create Event (11), unowned: buy question
    expect(h.state.turn!.resolve!.kind).toBe('buy_question');
    const answeredAt = h.now;
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.state.turn!.resolve!.kind).toBe('buy_or_pass');
    expect(h.state.turn!.deadline).toBe(answeredAt + PHASE_SECONDS.buyOrPass * 1000);
  });

  it('holds an auction opened by a roll until the token has stopped', () => {
    const h = harness();
    h.state.teams['A']!.rateLimitTurns = 0;
    const turn = h.state.turn!;
    turn.rateLimited = true;
    const rolledAt = rollFromStart(h, 5, 6);
    expect(h.state.auction).not.toBeNull();
    const walk = MOVE_ALLOWANCE_BASE_MS + 11 * MOVE_ALLOWANCE_PER_SQUARE_MS;
    expect(h.state.auction!.deadline).toBe(rolledAt + PHASE_SECONDS.auction * 1000 + walk);
  });
});

describe('bankruptcy protection', () => {
  it('waives rent on the next turns after a bankruptcy, then charges again', () => {
    const h = harness();
    h.state.properties[11]!.ownerId = 'B';
    // A goes bankrupt; protection covers its next BANKRUPTCY_PROTECTION_TURNS turns.
    h.run({ type: 'DECLARE_BANKRUPTCY', teamId: 'A' });
    expect(h.state.teams['A']!.protectedTurns).toBe(BANKRUPTCY_PROTECTION_TURNS);

    for (let turn = 0; turn <= BANKRUPTCY_PROTECTION_TURNS; turn++) {
      const t = h.state.turn!;
      t.teamId = 'A';
      t.phase = 'ROLL';
      t.resolve = null;
      h.state.teams['A']!.position = 0;
      const top = 500 - h.cash('A');
      if (top !== 0) h.run({ type: 'HOST_ADJUST_CASH', teamId: 'A', delta: top, detail: 'test' });
      // A new turn for A: the engine starts it through beginTurn.
      beginTurn(h.state, 'A', t.round, h.now, []);
      h.dice(5, 6);
      h.run({ type: 'ROLL', teamId: 'A' });
      if (turn < BANKRUPTCY_PROTECTION_TURNS) {
        expect(h.state.turn!.phase, `turn ${turn + 1} is protected`).toBe('TURN_END');
        expect(h.cash('A')).toBe(500);
      } else {
        expect(h.state.turn!.resolve!.kind, 'protection has run out').toBe('rent_choice');
      }
    }
  });
});
