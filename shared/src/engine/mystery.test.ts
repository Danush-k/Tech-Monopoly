import { describe, expect, it } from 'vitest';
import {
  BUG_BOUNTY_REWARD,
  DEBUG_JAIL_PENALTY,
  HACKATHON_REWARD,
  HACKER_ATTACK_PENALTY,
  MARKET_SHIFT_AFTER_SECONDS,
  MARKET_SHIFT_HIGH,
  MARKET_SHIFT_LOW,
  MARKET_SHIFT_NEUTRAL,
  MAX_CARDS_PER_TEAM,
  MYSTERY_BOX_COST,
  PASS_START_BONUS,
  PHASE_SECONDS,
  STARTING_CASH,
  TAX_AUDIT_AMOUNT,
} from '../config.js';
import { BOARD, SIDES } from '../board.js';
import { applyMarketShift } from './turn.js';
import { CORRECT, MAX_MOVE_ALLOWANCE_SECONDS, WRONG, harness, scriptedRng } from './testing.js';

/** Where a Server Glitch can send a team: anywhere except another Server Glitch tile. */
function glitchTargets(): number[] {
  return BOARD.filter((t) => !(t.kind === 'mystery' && t.mystery === 'server_glitch')).map((t) => t.index);
}

/** Puts the team four tiles short of the target and rolls it on. */
function landOn(h: ReturnType<typeof harness>, teamId: string, index: number): number {
  const turn = h.state.turn!;
  turn.teamId = teamId;
  turn.phase = 'ROLL';
  turn.resolve = null;
  h.state.teams[teamId]!.position = index - 4;
  const before = h.cash(teamId);
  h.dice(2, 2);
  h.run({ type: 'ROLL', teamId });
  return before;
}

describe('corners', () => {
  it('charges 100 at Tax Audit', () => {
    const h = harness();
    const before = landOn(h, 'A', 30);
    expect(h.cash('A')).toBe(before - TAX_AUDIT_AMOUNT);
  });

  it('asks a bug question at Debug Jail and charges 100 for a wrong answer', () => {
    const h = harness();
    const before = landOn(h, 'A', 10);
    expect(h.state.turn!.resolve!.kind).toBe('penalty_question');
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.cash('A')).toBe(before - DEBUG_JAIL_PENALTY);
  });

  it('charges nothing at Debug Jail for a correct answer', () => {
    const h = harness();
    const before = landOn(h, 'A', 10);
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.cash('A')).toBe(before);
  });

  it('skips the Debug Jail question with a Jail Pass', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['jail_pass'];
    const before = landOn(h, 'A', 10);
    h.run({ type: 'USE_JAIL_PASS', teamId: 'A' });
    expect(h.cash('A')).toBe(before);
    expect(h.state.teams['A']!.cards).toEqual([]);
  });

  it('never holds a team at Debug Jail', () => {
    const h = harness();
    h.state.teams['A']!.position = 7;
    h.dice(1, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.run({ type: 'END_TURN', teamId: 'A' });
    expect(h.state.turn!.teamId).toBe('B');
  });

  it('awards 200 to the first correct hackathon answer only, then moves on at once', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    const before = landOn(h, 'A', 20);
    expect(h.state.hackathon).not.toBeNull();
    h.run({ type: 'HACKATHON_ANSWER', teamId: 'B', option: CORRECT });
    expect(h.cash('B')).toBe(STARTING_CASH + HACKATHON_REWARD);
    // Nothing is left to win, so the board does not wait out the timer.
    expect(h.state.hackathon).toBeNull();
    expect(h.state.turn!.phase).toBe('TURN_END');
    expect(h.tryRun({ type: 'HACKATHON_ANSWER', teamId: 'C', option: CORRECT })).toBe('WRONG_PHASE');
    expect(h.cash('C')).toBe(STARTING_CASH);
    expect(h.cash('A')).toBe(before);
  });

  it('keeps the hackathon open while a wrong answer leaves teams still to try', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    landOn(h, 'A', 20);
    h.run({ type: 'HACKATHON_ANSWER', teamId: 'B', option: WRONG });
    expect(h.state.hackathon).not.toBeNull();
    expect(h.tryRun({ type: 'HACKATHON_ANSWER', teamId: 'B', option: CORRECT })).toBe('ALREADY_ATTEMPTED');
  });

  it('ends the hackathon as soon as every team has tried, with no winner', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    landOn(h, 'A', 20);
    h.run({ type: 'HACKATHON_ANSWER', teamId: 'A', option: WRONG });
    h.run({ type: 'HACKATHON_ANSWER', teamId: 'B', option: WRONG });
    expect(h.state.hackathon).not.toBeNull();
    h.run({ type: 'HACKATHON_ANSWER', teamId: 'C', option: WRONG });
    expect(h.state.hackathon).toBeNull();
    expect(h.state.turn!.phase).toBe('TURN_END');
    expect(h.cash('C')).toBe(STARTING_CASH);
  });

  it('awards nothing when no hackathon answer is correct', () => {
    const h = harness({ teams: ['A', 'B'] });
    landOn(h, 'A', 20);
    h.run({ type: 'HACKATHON_ANSWER', teamId: 'B', option: WRONG });
    h.advance(120 + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.cash('B')).toBe(STARTING_CASH);
    expect(h.state.hackathon).toBeNull();
  });
});

describe('mystery tiles', () => {
  it('pays out a Chance gain', () => {
    const h = harness();
    h.state.teams['A']!.position = 38;
    h.dice(2, 2); // 38 + 4 = 2, passing Start
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(2);
    // The deck is unshuffled in tests, so Referral (+50) comes first.
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS + 50);
  });

  it('never repeats a Chance card until the deck empties', () => {
    const h = harness();
    const drawn: string[] = [];
    for (let i = 0; i < 8; i++) {
      h.state.chanceDeck.length > 0 && drawn.push(h.state.chanceDeck[0]!);
      h.state.chanceDeck.shift();
    }
    expect(new Set(drawn).size).toBe(8);
  });

  it('gives a free power card at Treasure', () => {
    const h = harness();
    h.rng.queuePick(0); // shield
    landOn(h, 'A', 5);
    expect(h.state.teams['A']!.cards).toEqual(['shield']);
  });

  it('charges 50 for an accepted Mystery Box and nothing for a declined one', () => {
    const declined = harness();
    const beforeDeclined = landOn(declined, 'A', 12);
    expect(declined.state.turn!.resolve!.kind).toBe('mystery_choice');
    declined.run({ type: 'MYSTERY_CHOICE', teamId: 'A', accept: false });
    expect(declined.cash('A')).toBe(beforeDeclined);

    const accepted = harness();
    landOn(accepted, 'A', 12);
    accepted.run({ type: 'MYSTERY_CHOICE', teamId: 'A', accept: true });
    const spent = STARTING_CASH - accepted.cash('A');
    expect([MYSTERY_BOX_COST, MYSTERY_BOX_COST - 150, MYSTERY_BOX_COST - 300]).toContain(spent);
  });

  it('declines the Mystery Box on timeout', () => {
    const h = harness();
    const before = landOn(h, 'A', 12);
    h.advance(PHASE_SECONDS.mysteryChoice + 1);
    expect(h.cash('A')).toBe(before);
  });

  it('offers no Mystery Box below 50 credits', () => {
    const h = harness({ startingCash: 40 });
    landOn(h, 'A', 12);
    expect(h.state.turn!.phase).toBe('TURN_END');
  });

  it('has two Server Glitch and two Secret Mission tiles, and no Black Market or Client Twist', () => {
    const kinds = BOARD.flatMap((t) => (t.kind === 'mystery' ? [t.mystery] : []));
    const at = (kind: string): number[] =>
      BOARD.filter((t) => t.kind === 'mystery' && t.mystery === kind).map((t) => t.index);
    expect(at('server_glitch')).toEqual([22, 32]);
    expect(at('secret_mission')).toEqual([15, 35]);
    expect(kinds).not.toContain('black_market');
    expect(kinds).not.toContain('client_twist');
    expect(BOARD.some((t) => t.name === 'Black Market' || t.name === 'Client Twist')).toBe(false);
  });

  it('charges 100 for a failed Hacker Attack question', () => {
    const h = harness();
    const before = landOn(h, 'A', 25);
    expect(h.state.turn!.resolve!.kind).toBe('penalty_question');
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    expect(h.cash('A')).toBe(before - HACKER_ATTACK_PENALTY);
  });

  it('jumps elsewhere on a Server Glitch and resolves the new tile', () => {
    const h = harness();
    h.rng.queuePick(glitchTargets().indexOf(30)); // land on index 30, Tax Audit
    const before = landOn(h, 'A', 32);
    expect(h.state.teams['A']!.position).not.toBe(32);
    expect(h.cash('A')).toBe(before - TAX_AUDIT_AMOUNT);
  });

  it('jumps elsewhere from the second Server Glitch tile too', () => {
    const h = harness();
    h.rng.queuePick(glitchTargets().indexOf(30)); // land on index 30, Tax Audit
    const before = landOn(h, 'A', 22);
    expect(h.state.teams['A']!.position).toBe(30);
    expect(h.cash('A')).toBe(before - TAX_AUDIT_AMOUNT);
  });

  it('never sends a Server Glitch onto the other Server Glitch tile', () => {
    expect(glitchTargets()).not.toContain(22);
    expect(glitchTargets()).not.toContain(32);
    expect(glitchTargets()).toHaveLength(BOARD.length - 2);
    // Every possible destination, from either glitch tile, ends the jump in one hop.
    for (const from of [22, 32]) {
      for (let pick = 0; pick < glitchTargets().length; pick++) {
        const h = harness();
        h.rng.queuePick(pick);
        const events: string[] = [];
        landOn(h, 'A', from);
        for (const e of h.events) events.push(e.type);
        expect(events.filter((t) => t === 'GLITCH_JUMP')).toHaveLength(1);
      }
    }
  });

  it('gives one secret mission between both Secret Mission tiles', () => {
    const h = harness();
    h.rng.queuePick(2); // cash_500
    landOn(h, 'A', 15);
    expect(h.state.teams['A']!.mission).toBe('cash_500');
    expect(h.state.turn!.phase).toBe('TURN_END');
    landOn(h, 'A', 35);
    expect(h.state.teams['A']!.mission).toBe('cash_500');
    expect(h.state.turn!.phase).toBe('TURN_END');
  });

  it('assigns one secret mission and nothing on a second visit', () => {
    const h = harness();
    h.rng.queuePick(2); // cash_500
    landOn(h, 'A', 35);
    expect(h.state.teams['A']!.mission).toBe('cash_500');
    landOn(h, 'A', 35);
    expect(h.state.teams['A']!.mission).toBe('cash_500');
  });

  it('pays a Bug Bounty for a correct answer', () => {
    const h = harness();
    h.state.chanceDeck = ['bug_bounty'];
    h.state.teams['A']!.position = 38;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.turn!.resolve!.penaltyReason).toBe('bug_bounty');
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS + BUG_BOUNTY_REWARD);
  });
});

describe('power cards', () => {
  it('forces a discard when a third card arrives', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['shield', 'hint'];
    h.rng.queuePick(2); // jail_pass
    landOn(h, 'A', 5);
    expect(h.state.turn!.phase).toBe('CARD_DISCARD');
    expect(h.state.teams['A']!.cards).toHaveLength(3);
    h.run({ type: 'DISCARD_CARD', teamId: 'A', card: 'hint' });
    expect(h.state.teams['A']!.cards).toEqual(['shield', 'jail_pass']);
  });

  it('discards the new card when the discard window times out', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['shield', 'hint'];
    h.rng.queuePick(2);
    landOn(h, 'A', 5);
    h.advance(PHASE_SECONDS.cardDiscard + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.state.teams['A']!.cards).toEqual(['shield', 'hint']);
    expect(h.state.teams['A']!.cards.length).toBeLessThanOrEqual(MAX_CARDS_PER_TEAM);
  });

  it('removes one wrong option with a Hint, once per question', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['hint'];
    landOn(h, 'A', 11);
    h.run({ type: 'USE_HINT', teamId: 'A' });
    expect(h.state.turn!.resolve!.hiddenOptions).toHaveLength(1);
    expect(h.state.turn!.resolve!.hiddenOptions![0]).not.toBe(CORRECT);
    expect(h.tryRun({ type: 'USE_HINT', teamId: 'A' })).toBe('WRONG_PHASE');
  });

  it('arms a Double Rent card and allows only one armed at a time', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['double_rent', 'double_rent'];
    h.run({ type: 'ARM_DOUBLE_RENT', teamId: 'A' });
    expect(h.state.teams['A']!.armedDouble).toBe(true);
    expect(h.state.teams['A']!.cards).toEqual(['double_rent']);
    expect(h.tryRun({ type: 'ARM_DOUBLE_RENT', teamId: 'A' })).toBe('ALREADY_ARMED');
  });

  it('refuses a card the team does not hold', () => {
    const h = harness();
    expect(h.tryRun({ type: 'ARM_DOUBLE_RENT', teamId: 'A' })).toBe('NO_SUCH_CARD');
    expect(h.tryRun({ type: 'USE_REROLL', teamId: 'A' })).toBe('WRONG_PHASE');
  });
});

describe('market shift', () => {
  it('sets one side to 2x and one to 0.5x after half time, once only', () => {
    const h = harness();
    const rng = scriptedRng('shift', { identityShuffle: false });
    const events: never[] = [];
    const halfTime = h.state.playStartedAt! + MARKET_SHIFT_AFTER_SECONDS * 1000;
    applyMarketShift(h.state, halfTime, rng, events as never);
    const values = SIDES.map((s) => h.state.market[s]);
    expect(values.filter((v) => v === MARKET_SHIFT_HIGH)).toHaveLength(1);
    expect(values.filter((v) => v === MARKET_SHIFT_LOW)).toHaveLength(1);
    expect(values.filter((v) => v === MARKET_SHIFT_NEUTRAL)).toHaveLength(2);
    expect(h.state.marketShifted).toBe(true);
    const snapshot = { ...h.state.market };
    applyMarketShift(h.state, halfTime + 60_000, rng, events as never);
    expect(h.state.market).toEqual(snapshot);
  });

  it('does nothing before half time', () => {
    const h = harness();
    applyMarketShift(h.state, h.state.playStartedAt! + MARKET_SHIFT_AFTER_SECONDS * 1000 - 1, h.rng, [] as never);
    expect(h.state.marketShifted).toBe(false);
  });
});
