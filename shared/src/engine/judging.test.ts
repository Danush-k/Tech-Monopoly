import { describe, expect, it } from 'vitest';
import { AUTO_APPROVE_SECONDS } from '../config.js';
import { submissionKey } from './scoring.js';
import { harness } from './testing.js';

function withBuildRight() {
  const h = harness({ teams: ['A', 'B'] });
  h.state.properties[11]!.ownerId = 'A';
  h.state.licences.push({ teamId: 'A', index: 1 });
  return h;
}

const planDesign = (teamId: string, index: number) =>
  ({ type: 'SUBMIT_PLAN_DESIGN', teamId, index, plan: 'Students need to sign up', design: 'One form, two fields' }) as const;

const build = (teamId: string, index: number) =>
  ({
    type: 'SUBMIT_BUILD',
    teamId,
    index,
    buildLink: 'https://example.com/app',
    buildPrompts: 'Asked for a sign-up form',
    testNormal: 'A new student signs up',
    testFailure: 'A blank email is refused',
  }) as const;

describe('submissions', () => {
  it('accepts work for a component the team owns', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    expect(h.state.submissions[submissionKey('A', 11)]!.status).toBe('PLAN_DESIGN_SENT');
  });

  it('accepts work for a component the team only holds a licence for', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 1));
    expect(h.state.submissions[submissionKey('A', 1)]!.status).toBe('PLAN_DESIGN_SENT');
  });

  it('refuses work without a build right', () => {
    const h = withBuildRight();
    expect(h.tryRun(planDesign('A', 19))).toBe('NO_BUILD_RIGHT');
  });

  it('refuses a build before the plan and design are approved', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    expect(h.tryRun(build('A', 11))).toBe('NEEDS_APPROVAL');
    h.run({ type: 'JUDGE_APPROVE', judgeId: 'j1', teamId: 'A', index: 11 });
    expect(h.tryRun(build('A', 11))).toBeNull();
  });

  it('keeps work valid when the component is traded away', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    h.state.properties[11]!.ownerId = 'B';
    const submission = h.state.submissions[submissionKey('A', 11)]!;
    expect(submission.status).toBe('PLAN_DESIGN_SENT');
    expect(submission.plan).toContain('Students need');
  });

  it('locks submissions once CHANGE ends', () => {
    const h = withBuildRight();
    h.run({ type: 'SET_STAGE', stage: 'DEMO' });
    expect(h.tryRun(planDesign('A', 11))).toBe('SUBMISSIONS_LOCKED');
  });

  it('stays open during CHANGE', () => {
    const h = withBuildRight();
    h.state.stage = 'CHANGE';
    h.state.turn = null;
    expect(h.tryRun(planDesign('A', 11))).toBeNull();
  });
});

describe('judging', () => {
  it('returns work with a comment, then approves the resubmission', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    h.run({ type: 'JUDGE_RETURN', judgeId: 'j1', teamId: 'A', index: 11, comment: 'Name the inputs' });
    const returned = h.state.submissions[submissionKey('A', 11)]!;
    expect(returned.status).toBe('RETURNED');
    expect(returned.judgeComment).toBe('Name the inputs');
    h.run(planDesign('A', 11));
    h.run({ type: 'JUDGE_APPROVE', judgeId: 'j1', teamId: 'A', index: 11 });
    expect(h.state.submissions[submissionKey('A', 11)]!.status).toBe('APPROVED');
  });

  it('auto-approves after three minutes without a judge', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    h.advance(AUTO_APPROVE_SECONDS - 10);
    expect(h.state.submissions[submissionKey('A', 11)]!.status).toBe('PLAN_DESIGN_SENT');
    h.advance(20);
    const submission = h.state.submissions[submissionKey('A', 11)]!;
    expect(submission.status).toBe('APPROVED');
    expect(submission.autoApproved).toBe(true);
  });

  it('records marks, the pass test and which judge scored it', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    h.run({ type: 'JUDGE_APPROVE', judgeId: 'j1', teamId: 'A', index: 11 });
    h.run(build('A', 11));
    h.run({
      type: 'JUDGE_SCORE',
      judgeId: 'j2',
      teamId: 'A',
      index: 11,
      marks: { plan: 18, design: 15, build: 20, test: 16, explain: 12 },
      passTestYes: true,
    });
    const submission = h.state.submissions[submissionKey('A', 11)]!;
    expect(submission.status).toBe('SCORED');
    expect(submission.passTestYes).toBe(true);
    expect(submission.scoredByJudgeId).toBe('j2');
    expect(submission.history.filter((entry) => entry.action === 'scored')).toHaveLength(1);
  });

  it('keeps a history when a judge edits a score', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    h.run({ type: 'JUDGE_SCORE', judgeId: 'j1', teamId: 'A', index: 11, marks: { plan: 10 }, passTestYes: false });
    h.run({ type: 'JUDGE_SCORE', judgeId: 'j1', teamId: 'A', index: 11, marks: { plan: 20 }, passTestYes: true });
    const submission = h.state.submissions[submissionKey('A', 11)]!;
    expect(submission.marks.plan).toBe(20);
    expect(submission.history).toHaveLength(2);
  });

  it('refuses marks above a step maximum', () => {
    const h = withBuildRight();
    h.run(planDesign('A', 11));
    expect(
      h.tryRun({ type: 'JUDGE_SCORE', judgeId: 'j1', teamId: 'A', index: 11, marks: { plan: 21 }, passTestYes: false }),
    ).toBe('INVALID_INPUT');
  });

  it('records change request, twist, combo and demo marks', () => {
    const h = withBuildRight();
    h.state.teams['A']!.twists = ['one', 'two'];
    h.run({ type: 'SET_CHANGE_REQUEST', text: 'Limit each student to 2 event bookings' });
    h.run({ type: 'JUDGE_CHANGE_SCORE', judgeId: 'j1', teamId: 'A', marks: 18 });
    h.run({ type: 'JUDGE_VERIFY_TWIST', judgeId: 'j1', teamId: 'A', count: 2 });
    h.run({ type: 'JUDGE_CONFIRM_COMBO', judgeId: 'j1', teamId: 'A', comboId: 'secure_gate', confirmed: true });
    h.run({ type: 'JUDGE_DEMO_SCORE', judgeId: 'j1', teamId: 'A', marks: 9 });
    expect(h.state.changeRequest).toBe('Limit each student to 2 event bookings');
    expect(h.state.scoring['A']).toMatchObject({
      changeMarks: 18,
      twistsVerified: 2,
      combosConfirmed: ['secure_gate'],
      demoMarks: 9,
    });
  });

  it('refuses to verify more twists than a team received', () => {
    const h = withBuildRight();
    h.state.teams['A']!.twists = ['one'];
    expect(h.tryRun({ type: 'JUDGE_VERIFY_TWIST', judgeId: 'j1', teamId: 'A', count: 2 })).toBe('INVALID_INPUT');
  });
});
