import { describe, expect, it } from 'vitest';
import { BUILD_RAW_MAX, COMBO_MARKS, MISSION_MARKS, TWIST_MARKS } from '../config.js';
import type { RoomState, SubmissionStep } from '../types.js';
import { emptySubmission } from './judging.js';
import { bestBuilder, featureScore, rank, round2, scoreTeam, submissionKey, topThree } from './scoring.js';
import { harness } from './testing.js';

const FULL: Partial<Record<SubmissionStep, number>> = {
  plan: 20, design: 20, build: 25, test: 20, explain: 15,
};

function withFeature(
  state: RoomState,
  teamId: string,
  index: number,
  marks: Partial<Record<SubmissionStep, number>>,
  passed = true,
  at = 1,
): void {
  const submission = emptySubmission(teamId, index);
  submission.marks = marks;
  submission.passTestYes = passed;
  submission.status = 'SCORED';
  submission.submittedAt = at;
  state.submissions[submissionKey(teamId, index)] = submission;
}

function room() {
  const h = harness({ teams: ['A', 'B'] });
  h.run({ type: 'END_PLAY' });
  return h;
}

describe('feature scores', () => {
  it('adds the five steps to at most 100', () => {
    const submission = emptySubmission('A', 1);
    submission.marks = FULL;
    expect(featureScore(submission)).toBe(100);
  });

  it('caps a step at its maximum', () => {
    const submission = emptySubmission('A', 1);
    submission.marks = { plan: 99 };
    expect(featureScore(submission)).toBe(20);
  });
});

describe('top three features', () => {
  it.each([
    [0, 0],
    [1, 100 / 3],
    [3, 100],
    [5, 100],
  ])('with %i scored features gives %f', (count, expected) => {
    const h = room();
    const indices = [1, 3, 4, 6, 7];
    for (let i = 0; i < count; i++) withFeature(h.state, 'A', indices[i]!, FULL);
    expect(topThree(h.state, 'A')).toBeCloseTo(expected, 5);
  });
});

describe('score composition', () => {
  it('matches the formula from the specification', () => {
    const h = room();
    withFeature(h.state, 'A', 1, FULL);
    withFeature(h.state, 'A', 6, FULL);
    withFeature(h.state, 'A', 31, FULL);
    h.state.scoring['A'] = { changeMarks: 20, twistsVerified: 2, combosConfirmed: ['secure_gate'], demoMarks: 7 };
    h.state.teams['A']!.mission = 'two_passed_features';
    h.state.netWorthFrozen = { A: 1000, B: 2000 };

    const score = scoreTeam(h.state, 'A');
    expect(score.top3).toBe(100);
    expect(score.change).toBe(20);
    expect(score.combos).toBe(COMBO_MARKS);
    expect(score.twist).toBe(2 * TWIST_MARKS);
    expect(score.mission).toBe(MISSION_MARKS);
    expect(score.buildRaw).toBe(100 + 20 + 15 + 20 + 10);
    expect(score.build).toBeCloseTo((165 / BUILD_RAW_MAX) * 100, 5);
    expect(score.wealth).toBe(50);
    expect(score.provisional).toBeCloseTo(0.7 * score.build + 0.3 * 50, 5);
    expect(score.final).toBeCloseTo(score.provisional + 7, 5);
  });

  it('counts at most two combos', () => {
    const h = room();
    for (const index of [1, 6, 31, 18, 26, 23, 11, 36, 34]) withFeature(h.state, 'A', index, FULL);
    h.state.scoring['A'] = {
      changeMarks: 0,
      twistsVerified: 0,
      combosConfirmed: ['secure_gate', 'smooth_entry', 'data_story'],
      demoMarks: 0,
    };
    expect(scoreTeam(h.state, 'A').combos).toBe(2 * COMBO_MARKS);
  });

  it('ignores a confirmed combo whose components have not passed', () => {
    const h = room();
    withFeature(h.state, 'A', 1, FULL, true);
    withFeature(h.state, 'A', 6, FULL, false);
    h.state.scoring['A'] = { changeMarks: 0, twistsVerified: 0, combosConfirmed: ['secure_gate'], demoMarks: 0 };
    expect(scoreTeam(h.state, 'A').combos).toBe(0);
  });

  it('gives a wealth score of 0 when nobody has any net worth', () => {
    const h = room();
    h.state.netWorthFrozen = { A: 0, B: 0 };
    expect(scoreTeam(h.state, 'A').wealth).toBe(0);
  });

  it('awards mission 6 only once two features have passed', () => {
    const h = room();
    h.state.teams['A']!.mission = 'two_passed_features';
    withFeature(h.state, 'A', 1, FULL, true);
    expect(scoreTeam(h.state, 'A').mission).toBe(0);
    withFeature(h.state, 'A', 6, FULL, true);
    expect(scoreTeam(h.state, 'A').mission).toBe(MISSION_MARKS);
  });
});

describe('ranking', () => {
  it('orders by provisional score and flags an unbreakable tie', () => {
    const h = room();
    withFeature(h.state, 'A', 1, FULL);
    h.state.netWorthFrozen = { A: 500, B: 500 };
    const rows = rank([h.state]);
    expect(rows[0]!.score.teamId).toBe('A');
    expect(rows[0]!.tied).toBe(false);

    const tie = room();
    tie.state.netWorthFrozen = { A: 500, B: 500 };
    const tied = rank([tie.state]);
    expect(tied.every((row) => row.tied)).toBe(true);
  });

  it('breaks a tie on passed features, then net worth', () => {
    const h = room();
    withFeature(h.state, 'A', 1, { plan: 10 }, true);
    withFeature(h.state, 'B', 1, { plan: 10 }, false);
    h.state.netWorthFrozen = { A: 100, B: 100 };
    expect(rank([h.state])[0]!.score.teamId).toBe('A');

    const worth = room();
    worth.state.netWorthFrozen = { A: 100, B: 900 };
    expect(rank([worth.state])[0]!.score.teamId).toBe('B');
  });

  it('ranks across both rooms against one highest net worth', () => {
    const a = room();
    const b = harness({ teams: ['C', 'D'], seed: 'other' });
    b.run({ type: 'END_PLAY' });
    a.state.netWorthFrozen = { A: 1000, B: 200 };
    b.state.netWorthFrozen = { C: 2000, D: 100 };
    const rows = rank([a.state, b.state]);
    expect(rows).toHaveLength(4);
    const first = rows.find((row) => row.score.teamId === 'C')!;
    expect(first.score.wealth).toBe(100);
    expect(rows.find((row) => row.score.teamId === 'A')!.score.wealth).toBe(50);
  });
});

describe('best builder', () => {
  it('picks the most passed features, then the earliest last pass', () => {
    const h = room();
    withFeature(h.state, 'A', 1, FULL, true, 500);
    withFeature(h.state, 'A', 3, FULL, true, 900);
    withFeature(h.state, 'B', 1, FULL, true, 100);
    expect(bestBuilder([h.state])).toBe('A');

    const level = room();
    withFeature(level.state, 'A', 1, FULL, true, 900);
    withFeature(level.state, 'B', 1, FULL, true, 100);
    expect(bestBuilder([level.state])).toBe('B');
  });

  it('returns nobody when no feature has passed', () => {
    const h = room();
    expect(bestBuilder([h.state])).toBeNull();
  });
});

describe('presentation', () => {
  it('shows two decimals', () => {
    expect(round2(12.3456)).toBe(12.35);
    expect(round2(12.344)).toBe(12.34);
  });
});
