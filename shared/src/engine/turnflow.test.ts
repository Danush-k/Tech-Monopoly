import { describe, expect, it } from 'vitest';
import { LAST_ROUND_START_SECONDS, PASS_START_BONUS, PHASE_SECONDS, STARTING_CASH } from '../config.js';
import { CORRECT, MAX_MOVE_ALLOWANCE_SECONDS, WRONG, harness } from './testing.js';

describe('movement', () => {
  it('moves by the dice sum and resolves the tile', () => {
    const h = harness();
    h.dice(3, 4);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(7);
    expect(h.state.turn!.resolve!.kind).toBe('buy_question');
  });

  it('wraps past 39 and pays the Start bonus', () => {
    const h = harness();
    h.state.teams['A']!.position = 37;
    h.dice(4, 3);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(4);
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS);
  });

  it('pays the bonus for landing exactly on Start', () => {
    const h = harness();
    h.state.teams['A']!.position = 36;
    h.dice(2, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(0);
    expect(h.cash('A')).toBe(STARTING_CASH + PASS_START_BONUS);
  });

  it('pays no bonus for a Server Glitch jump across Start', () => {
    const h = harness();
    h.state.teams['A']!.position = 30;
    h.dice(1, 1); // land on 32, Server Glitch
    h.rng.queuePick(1); // jump target: first candidate other than 32 is index 0... use index 1
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).not.toBe(32);
    expect(h.cash('A')).toBe(STARTING_CASH);
  });

  it('auto-rolls when the roll timer runs out', () => {
    const h = harness();
    h.dice(2, 2);
    h.advance(PHASE_SECONDS.roll + 1);
    expect(h.state.teams['A']!.position).toBe(4);
  });

  it('allows one bonus roll when both dice show the same number', () => {
    const h = harness();
    h.dice(3, 3);
    h.dice(1, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + 1);
    expect(h.state.turn?.phase).toBe('TURN_END');
    expect(h.tryRun({ type: 'END_TURN', teamId: 'A' })).toBe('MUST_ROLL_AGAIN');
    const prevDeadline = h.state.turn!.deadline;
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.turn?.teamId).toBe('A');
    expect(h.state.turn?.bonusRollUsed).toBe(true);
    expect(h.state.turn!.deadline).toBeGreaterThanOrEqual(prevDeadline);
  });

  it('auto-rolls instead of ending turn when TURN_END times out after doubles (6,6 / 5,5 / 4,4)', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.state.teams['A']!.position = 1; // + (6,6) = 13 (Form Validation, component)
    h.dice(6, 6);
    h.dice(2, 3);
    h.run({ type: 'ROLL', teamId: 'A' });
    // Advance past buy question/auction so turn reaches TURN_END still holding (6,6)
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.state.turn?.teamId).toBe('A');
    expect(h.state.turn?.phase).toBe('TURN_END');
    expect(h.tryRun({ type: 'END_TURN', teamId: 'A' })).toBe('MUST_ROLL_AGAIN');
    // Timeout on TURN_END must auto-roll for A instead of passing to B
    h.advance(PHASE_SECONDS.turnEnd + 60);
    expect(h.state.turn?.teamId).toBe('A');
    expect(h.state.turn?.bonusRollUsed).toBe(true);
    expect(h.state.teams['A']!.position).toBe(18); // 13 + 5
  });

  it('preserves owned components and strict circular turn order across doubles and rounds', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    const seenOrder: string[] = [];
    // Start at tile 1 -> (1,1) doubles lands on tile 3 (Student Profile, component) -> bonus (2,1) lands on tile 6 (Organiser Role, component)
    h.state.teams['A']!.position = 1;
    h.dice(1, 1);
    h.dice(2, 1);
    seenOrder.push(h.state.turn!.teamId);
    h.run({ type: 'ROLL', teamId: 'A' });
    h.run({ type: 'ANSWER', teamId: 'A', option: WRONG });
    h.advance(PHASE_SECONDS.auction + MAX_MOVE_ALLOWANCE_SECONDS + 1);
    expect(h.tryRun({ type: 'END_TURN', teamId: 'A' })).toBe('MUST_ROLL_AGAIN');
    h.run({ type: 'ROLL', teamId: 'A' });
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'BUY', teamId: 'A' });
    expect(h.state.properties[6]!.ownerId).toBe('A');
    h.run({ type: 'END_TURN', teamId: 'A' });

    // B then C then back to A in strict circular order; A's component stays owned by A
    for (let i = 0; i < 4; i++) {
      const tid = h.state.turn!.teamId;
      seenOrder.push(tid);
      h.dice(1, 2);
      h.run({ type: 'ROLL', teamId: tid });
      for (let guard = 0; guard < 4 && h.state.turn?.phase === 'RESOLVE'; guard++) {
        h.advance(PHASE_SECONDS.buyQuestion + MAX_MOVE_ALLOWANCE_SECONDS + 1);
      }
      if (h.state.turn?.phase === 'TURN_END') {
        h.run({ type: 'END_TURN', teamId: tid });
      }
      expect(h.state.properties[6]!.ownerId).toBe('A');
    }
    expect(seenOrder).toEqual(['A', 'B', 'C', 'A', 'B']);
    expect(h.state.turnOrder).toEqual(['A', 'B', 'C']);
  });
});

describe('turn order and rounds', () => {
  it('passes the turn to the next team and starts a new round', () => {
    const h = harness({ teams: ['A', 'B'] });
    expect(h.state.turn!.teamId).toBe('A');
    expect(h.state.turn!.round).toBe(1);
    h.dice(1, 2);
    h.run({ type: 'ROLL', teamId: 'A' });
    h.run({ type: 'ANSWER', teamId: 'A', option: CORRECT });
    h.run({ type: 'BUY', teamId: 'A' });
    h.run({ type: 'END_TURN', teamId: 'A' });
    expect(h.state.turn!.teamId).toBe('B');
    expect(h.state.turn!.round).toBe(1);
  });

  it('refuses a command from a team whose turn it is not', () => {
    const h = harness();
    expect(h.tryRun({ type: 'ROLL', teamId: 'B' })).toBe('NOT_YOUR_TURN');
  });

  it('keeps starting rounds while the play clock allows, with no round cap', () => {
    const h = harness({ teams: ['A', 'B'] });
    let highest = 0;
    for (let i = 0; i < 4000 && h.state.stage === 'PLAY'; i++) {
      h.dice(1, 2);
      if (h.state.turn?.phase === 'ROLL') {
        h.run({ type: 'ROLL', teamId: h.state.turn.teamId });
      }
      if (h.state.turn?.phase === 'RESOLVE') {
        h.advance(PHASE_SECONDS.buyQuestion + MAX_MOVE_ALLOWANCE_SECONDS + 1);
      }
      if (h.state.turn?.phase === 'TURN_END') {
        h.run({ type: 'END_TURN', teamId: h.state.turn.teamId });
      }
      highest = Math.max(highest, h.state.turn?.round ?? 0);
    }
    expect(highest).toBeGreaterThan(6);
    expect(h.state.stage).not.toBe('PLAY');
    expect(h.now - h.state.playStartedAt!).toBeGreaterThan(LAST_ROUND_START_SECONDS * 1000);
  });

  it('stops at its round cap when a room sets one', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.state.settings.maxRounds = 3;
    let highest = 0;
    for (let i = 0; i < 400 && h.state.stage === 'PLAY'; i++) {
      h.dice(1, 2);
      if (h.state.turn?.phase === 'ROLL') {
        h.run({ type: 'ROLL', teamId: h.state.turn.teamId });
      }
      if (h.state.turn?.phase === 'RESOLVE') {
        h.advance(PHASE_SECONDS.buyQuestion + MAX_MOVE_ALLOWANCE_SECONDS + 1);
      }
      if (h.state.turn?.phase === 'TURN_END') {
        h.run({ type: 'END_TURN', teamId: h.state.turn.teamId });
      }
      highest = Math.max(highest, h.state.turn?.round ?? 0);
    }
    expect(highest).toBe(3);
    expect(h.state.stage).not.toBe('PLAY');
  });

  it('starts no new round once the play clock passes 54 minutes', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.now += 55 * 60 * 1000;
    // Finish the round that is already running.
    for (let i = 0; i < 40 && h.state.stage === 'PLAY'; i++) {
      h.dice(1, 1);
      h.advance(PHASE_SECONDS.buyQuestion + 1);
    }
    expect(h.state.stage).toBe('CHANGE');
    expect(h.state.turn).toBeNull();
  });
});

describe('re-roll card', () => {
  it('offers a prompt and replaces the roll', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['reroll'];
    h.dice(1, 1);
    h.dice(5, 5);
    h.run({ type: 'ROLL', teamId: 'A' });
    expect(h.state.turn!.phase).toBe('REROLL_PROMPT');
    h.run({ type: 'USE_REROLL', teamId: 'A' });
    expect(h.state.teams['A']!.position).toBe(10);
    expect(h.state.teams['A']!.cards).toEqual([]);
  });

  it('keeps the first roll on timeout', () => {
    const h = harness();
    h.state.teams['A']!.cards = ['reroll'];
    h.dice(1, 1);
    h.run({ type: 'ROLL', teamId: 'A' });
    h.advance(PHASE_SECONDS.rerollPrompt + 1);
    expect(h.state.teams['A']!.position).toBe(2);
    expect(h.state.teams['A']!.cards).toEqual(['reroll']);
  });
});

describe('mid-turn team removal and host cash corrections', () => {
  it('advances to the next team in turnOrder when the active team is removed mid-turn', () => {
    const h = harness({ teams: ['A', 'B', 'C'] });
    h.state.turnOrder = ['A', 'B', 'C'];
    h.state.turn!.teamId = 'B';
    h.run({ type: 'REMOVE_TEAM', teamId: 'B' });
    expect(h.state.turn?.teamId).toBe('C');
  });

  it('refuses a host cash correction that would take cash below zero', () => {
    const h = harness();
    const err = h.tryRun({
      type: 'HOST_ADJUST_CASH',
      teamId: 'A',
      delta: -(h.state.teams['A']!.cash + 1),
      detail: 'overdraw test',
    });
    expect(err).toBe('INSUFFICIENT_FUNDS');
  });

  it('syncs unique team colors on the server and rejects duplicates or invalid hex', () => {
    const h = harness({ teams: ['A', 'B'] });
    h.run({ type: 'SET_TEAM_COLOUR', teamId: 'A', colour: '#60A5FA' });
    expect(h.state.teams['A']!.colour).toBe('#60a5fa');
    expect(h.tryRun({ type: 'SET_TEAM_COLOUR', teamId: 'B', colour: '#60a5fa' })).toBe('COLOUR_TAKEN');
    expect(h.tryRun({ type: 'SET_TEAM_COLOUR', teamId: 'B', colour: 'red' })).toBe('INVALID_COLOUR');
    h.run({ type: 'SET_TEAM_COLOUR', teamId: 'B', colour: '#4ade80' });
    expect(h.state.teams['B']!.colour).toBe('#4ade80');
  });
});
