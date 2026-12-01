/**
 * Building and judging. A team may submit work only for components it has a
 * build right to at submission time; work already sent stays valid if the
 * component is later traded. Code and marks never move with a trade.
 */
import { componentAt } from '../board.js';
import { AUTO_APPROVE_SECONDS, STEP_MARKS } from '../config.js';
import type {
  RoomState,
  Submission,
  SubmissionStep,
  TeamId,
  TileIndex,
  UserId,
} from '../types.js';
import { EngineError, type EngineErrorCode, type GameEvent } from './commands.js';
import { EMPTY_SCORING, featureScore, submissionKey } from './scoring.js';
import { hasBuildRight } from './state.js';

function fail(code: EngineErrorCode, message: string): never {
  throw new EngineError(code, message);
}

/** Submissions stay open during PLAY and CHANGE, and lock when CHANGE ends. */
export function submissionsOpen(state: RoomState): boolean {
  return state.stage === 'PLAY' || state.stage === 'CHANGE';
}

export function emptySubmission(teamId: TeamId, index: TileIndex): Submission {
  return {
    teamId,
    index,
    status: 'NOT_STARTED',
    plan: '',
    design: '',
    buildLink: '',
    buildPrompts: '',
    testNormal: '',
    testFailure: '',
    explainMemberId: null,
    submittedAt: null,
    approvedAt: null,
    autoApproved: false,
    judgeComment: '',
    marks: {},
    passTestYes: false,
    scoredByJudgeId: null,
    history: [],
  };
}

function get(state: RoomState, teamId: TeamId, index: TileIndex): Submission {
  const key = submissionKey(teamId, index);
  const existing = state.submissions[key];
  if (existing) return existing;
  const fresh = emptySubmission(teamId, index);
  state.submissions[key] = fresh;
  return fresh;
}

function requireBuildable(state: RoomState, teamId: TeamId, index: TileIndex): void {
  if (!state.teams[teamId]) fail('UNKNOWN_TEAM', 'No such team');
  if (!componentAt(index)) fail('NOT_A_COMPONENT', 'That tile is not a component');
  if (!submissionsOpen(state)) fail('SUBMISSIONS_LOCKED', 'Submissions are closed');
  if (!hasBuildRight(state, teamId, index)) {
    fail('NO_BUILD_RIGHT', 'You need to own this component or hold a licence for it');
  }
}

export function submitPlanDesign(
  state: RoomState,
  teamId: TeamId,
  index: TileIndex,
  plan: string,
  design: string,
  now: number,
  events: GameEvent[],
): void {
  requireBuildable(state, teamId, index);
  if (plan.trim().length === 0 || design.trim().length === 0) {
    fail('INVALID_INPUT', 'Both the plan and the design are needed');
  }
  const submission = get(state, teamId, index);
  submission.plan = plan;
  submission.design = design;
  submission.status = 'PLAN_DESIGN_SENT';
  submission.submittedAt = now;
  submission.judgeComment = '';
  events.push({ type: 'SUBMISSION_SENT', teamId, index, step: 'plan_design' });
}

export function submitBuild(
  state: RoomState,
  teamId: TeamId,
  index: TileIndex,
  fields: { buildLink: string; buildPrompts: string; testNormal: string; testFailure: string },
  now: number,
  events: GameEvent[],
): void {
  requireBuildable(state, teamId, index);
  const submission = get(state, teamId, index);
  if (submission.status !== 'APPROVED' && submission.status !== 'BUILD_SENT' && submission.status !== 'SCORED') {
    fail('NEEDS_APPROVAL', 'A judge must approve the plan and design first');
  }
  submission.buildLink = fields.buildLink;
  submission.buildPrompts = fields.buildPrompts;
  submission.testNormal = fields.testNormal;
  submission.testFailure = fields.testFailure;
  submission.status = 'BUILD_SENT';
  submission.submittedAt = now;
  events.push({ type: 'SUBMISSION_SENT', teamId, index, step: 'build' });
}

export function setExplainMember(
  state: RoomState,
  teamId: TeamId,
  index: TileIndex,
  memberId: string,
): void {
  const submission = get(state, teamId, index);
  submission.explainMemberId = memberId;
}

export function judgeApprove(
  state: RoomState,
  judgeId: UserId,
  teamId: TeamId,
  index: TileIndex,
  now: number,
  events: GameEvent[],
  auto = false,
): void {
  const submission = get(state, teamId, index);
  if (submission.status !== 'PLAN_DESIGN_SENT' && submission.status !== 'RETURNED') {
    fail('WRONG_PHASE', 'There is nothing waiting for approval');
  }
  submission.status = 'APPROVED';
  submission.approvedAt = now;
  submission.autoApproved = auto;
  submission.history.push({ at: now, judgeId, action: auto ? 'auto-approved' : 'approved', detail: '' });
  events.push({ type: 'SUBMISSION_APPROVED', teamId, index, auto });
}

export function judgeReturn(
  state: RoomState,
  judgeId: UserId,
  teamId: TeamId,
  index: TileIndex,
  comment: string,
  now: number,
  events: GameEvent[],
): void {
  const submission = get(state, teamId, index);
  if (submission.status !== 'PLAN_DESIGN_SENT') fail('WRONG_PHASE', 'There is nothing to return');
  submission.status = 'RETURNED';
  submission.judgeComment = comment;
  submission.history.push({ at: now, judgeId, action: 'returned', detail: comment });
  events.push({ type: 'SUBMISSION_RETURNED', teamId, index, comment });
}

export function judgeScore(
  state: RoomState,
  judgeId: UserId,
  teamId: TeamId,
  index: TileIndex,
  marks: Partial<Record<SubmissionStep, number>>,
  passTestYes: boolean,
  now: number,
  events: GameEvent[],
): void {
  const submission = get(state, teamId, index);
  for (const [step, value] of Object.entries(marks) as [SubmissionStep, number][]) {
    const maximum = STEP_MARKS[step];
    if (maximum === undefined) fail('INVALID_INPUT', `Unknown step ${step}`);
    if (!Number.isInteger(value) || value < 0 || value > maximum) {
      fail('INVALID_INPUT', `${step} marks must be between 0 and ${maximum}`);
    }
    submission.marks[step] = value;
  }
  submission.passTestYes = passTestYes;
  submission.status = 'SCORED';
  submission.scoredByJudgeId = judgeId;
  // A judge may edit until the final lock; every edit is kept.
  submission.history.push({
    at: now,
    judgeId,
    action: 'scored',
    detail: `${JSON.stringify(marks)} pass=${passTestYes}`,
  });
  events.push({
    type: 'SUBMISSION_SCORED',
    teamId,
    index,
    total: featureScore(submission),
    passed: passTestYes,
  });
}

function scoringFor(state: RoomState, teamId: TeamId) {
  state.scoring[teamId] ??= { ...EMPTY_SCORING, combosConfirmed: [] };
  return state.scoring[teamId]!;
}

export function judgeChangeScore(state: RoomState, teamId: TeamId, marks: number, events: GameEvent[]): void {
  if (!Number.isInteger(marks) || marks < 0 || marks > 20) {
    fail('INVALID_INPUT', 'Change request marks run from 0 to 20');
  }
  scoringFor(state, teamId).changeMarks = marks;
  events.push({ type: 'JUDGE_MARKS_SET', teamId, detail: `change request ${marks}` });
}

export function judgeVerifyTwist(state: RoomState, teamId: TeamId, count: number, events: GameEvent[]): void {
  const team = state.teams[teamId];
  if (!team) fail('UNKNOWN_TEAM', 'No such team');
  if (!Number.isInteger(count) || count < 0 || count > team.twists.length) {
    fail('INVALID_INPUT', `This team received ${team.twists.length} twists`);
  }
  scoringFor(state, teamId).twistsVerified = count;
  events.push({ type: 'JUDGE_MARKS_SET', teamId, detail: `twists verified ${count}` });
}

export function judgeConfirmCombo(
  state: RoomState,
  teamId: TeamId,
  comboId: string,
  confirmed: boolean,
  events: GameEvent[],
): void {
  const scoring = scoringFor(state, teamId);
  const already = scoring.combosConfirmed.includes(comboId);
  if (confirmed && !already) scoring.combosConfirmed.push(comboId);
  if (!confirmed && already) {
    scoring.combosConfirmed = scoring.combosConfirmed.filter((id) => id !== comboId);
  }
  events.push({ type: 'JUDGE_MARKS_SET', teamId, detail: `combo ${comboId} ${confirmed ? 'confirmed' : 'withdrawn'}` });
}

export function judgeDemoScore(state: RoomState, teamId: TeamId, marks: number, events: GameEvent[]): void {
  if (!Number.isInteger(marks) || marks < 0 || marks > 10) {
    fail('INVALID_INPUT', 'Demo marks run from 0 to 10');
  }
  scoringFor(state, teamId).demoMarks = marks;
  events.push({ type: 'JUDGE_MARKS_SET', teamId, detail: `demo ${marks}` });
}

/** Plan and design auto-approve if no judge answers within three minutes. */
export function autoApproveDue(state: RoomState, now: number, events: GameEvent[]): void {
  for (const submission of Object.values(state.submissions)) {
    if (submission.status !== 'PLAN_DESIGN_SENT') continue;
    if (submission.submittedAt === null) continue;
    if (now - submission.submittedAt < AUTO_APPROVE_SECONDS * 1000) continue;
    judgeApprove(state, 'system', submission.teamId, submission.index, now, events, true);
  }
}
