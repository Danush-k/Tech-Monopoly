import { COMBOS, COMPONENTS } from '../board.js';
import {
  BUILD_RAW_MAX,
  CHANGE_REQUEST_MAX_MARKS,
  COMBO_MARKS,
  DEMO_MAX_MARKS,
  FEATURE_MAX_MARKS,
  MAX_COUNTING_COMBOS,
  MAX_TWISTS_PER_TEAM,
  MISSION_MARKS,
  SCORE_WEIGHT_BUILD,
  SCORE_WEIGHT_WEALTH,
  STEP_MARKS,
  TOP_FEATURE_COUNT,
  TWIST_MARKS,
} from '../config.js';
import type { RoomState, Score, Submission, TeamId, TeamScoring } from '../types.js';
import { netWorth } from './state.js';

export const EMPTY_SCORING: TeamScoring = {
  changeMarks: 0,
  twistsVerified: 0,
  combosConfirmed: [],
  demoMarks: 0,
};

export function submissionKey(teamId: TeamId, index: number): string {
  return `${teamId}:${index}`;
}

/** A feature is worth the sum of its five step marks, capped at 100. */
export function featureScore(submission: Submission): number {
  const total = (Object.keys(STEP_MARKS) as (keyof typeof STEP_MARKS)[]).reduce((sum, step) => {
    const awarded = submission.marks[step] ?? 0;
    return sum + Math.min(awarded, STEP_MARKS[step]);
  }, 0);
  return Math.min(total, FEATURE_MAX_MARKS);
}

export function submissionsFor(state: RoomState, teamId: TeamId): Submission[] {
  return COMPONENTS.map((c) => state.submissions[submissionKey(teamId, c.index)]).filter(
    (s): s is Submission => s !== undefined,
  );
}

export function passedFeatures(state: RoomState, teamId: TeamId): number {
  return submissionsFor(state, teamId).filter((s) => s.passTestYes).length;
}

/** The mean of the three highest feature scores. A missing feature counts as 0. */
export function topThree(state: RoomState, teamId: TeamId): number {
  const scores = submissionsFor(state, teamId)
    .map(featureScore)
    .sort((a, b) => b - a)
    .slice(0, TOP_FEATURE_COUNT);
  while (scores.length < TOP_FEATURE_COUNT) scores.push(0);
  return scores.reduce((sum, n) => sum + n, 0) / TOP_FEATURE_COUNT;
}

/** Combos a team has earned: all three components passed and judge-confirmed. */
export function earnedCombos(state: RoomState, teamId: TeamId): string[] {
  const scoring = state.scoring[teamId] ?? EMPTY_SCORING;
  return COMBOS.filter((combo) => {
    if (!scoring.combosConfirmed.includes(combo.id)) return false;
    return combo.components.every((index) => state.submissions[submissionKey(teamId, index)]?.passTestYes === true);
  }).map((combo) => combo.id);
}

export function comboMarks(state: RoomState, teamId: TeamId): number {
  return Math.min(earnedCombos(state, teamId).length, MAX_COUNTING_COMBOS) * COMBO_MARKS;
}

export function twistMarks(state: RoomState, teamId: TeamId): number {
  const scoring = state.scoring[teamId] ?? EMPTY_SCORING;
  return Math.min(scoring.twistsVerified, MAX_TWISTS_PER_TEAM) * TWIST_MARKS;
}

/**
 * Mission 6 is the one that waits for judging; the rest were settled when
 * PLAY ended.
 */
export function missionMarks(state: RoomState, teamId: TeamId): number {
  const team = state.teams[teamId];
  if (!team?.mission) return 0;
  if (team.mission === 'two_passed_features') {
    return passedFeatures(state, teamId) >= 2 ? MISSION_MARKS : 0;
  }
  return team.missionAchieved ? MISSION_MARKS : 0;
}

export interface ScoreOptions {
  /** The highest net worth across BOTH rooms. Pass it in for a combined ranking. */
  highestNetWorth?: number;
}

export function scoreTeam(state: RoomState, teamId: TeamId, options: ScoreOptions = {}): Score {
  const scoring = state.scoring[teamId] ?? EMPTY_SCORING;
  const top3 = topThree(state, teamId);
  const change = Math.min(scoring.changeMarks, CHANGE_REQUEST_MAX_MARKS);
  const combos = comboMarks(state, teamId);
  const twist = twistMarks(state, teamId);
  const mission = missionMarks(state, teamId);

  const buildRaw = top3 + change + combos + twist + mission;
  const build = (buildRaw / BUILD_RAW_MAX) * 100;

  // Net worth is frozen when PLAY ends; before that it is read live.
  const frozen = state.netWorthFrozen?.[teamId];
  const worth = frozen ?? netWorth(state, teamId);
  const highest = options.highestNetWorth ?? highestNetWorthIn(state);
  const wealth = highest > 0 ? (worth / highest) * 100 : 0;

  const provisional = SCORE_WEIGHT_BUILD * build + SCORE_WEIGHT_WEALTH * wealth;
  const demo = Math.min(scoring.demoMarks, DEMO_MAX_MARKS);

  return {
    teamId,
    top3,
    change,
    combos,
    twist,
    mission,
    buildRaw,
    build,
    netWorth: worth,
    wealth,
    provisional,
    demo,
    final: provisional + demo,
    passedFeatures: passedFeatures(state, teamId),
  };
}

export function highestNetWorthIn(...states: RoomState[]): number {
  let highest = 0;
  for (const state of states) {
    for (const team of Object.values(state.teams)) {
      if (team.status === 'removed') continue;
      const worth = state.netWorthFrozen?.[team.id] ?? netWorth(state, team.id);
      if (worth > highest) highest = worth;
    }
  }
  return highest;
}

/**
 * Ranks every team across the rooms given. Ties break on passed features,
 * then net worth, then correct answers; anything still level is left for the
 * organiser's sudden-death question.
 */
export function rank(states: RoomState[], useFinal = false): { score: Score; roomId: string; tied: boolean }[] {
  const highestNetWorth = highestNetWorthIn(...states);
  const rows = states.flatMap((state) =>
    Object.values(state.teams)
      .filter((team) => team.status !== 'removed')
      .map((team) => ({
        score: scoreTeam(state, team.id, { highestNetWorth }),
        roomId: state.id,
        correctAnswers: team.correctAnswers,
        tied: false,
      })),
  );

  rows.sort((a, b) => {
    const aValue = useFinal ? a.score.final : a.score.provisional;
    const bValue = useFinal ? b.score.final : b.score.provisional;
    if (bValue !== aValue) return bValue - aValue;
    if (b.score.passedFeatures !== a.score.passedFeatures) return b.score.passedFeatures - a.score.passedFeatures;
    if (b.score.netWorth !== a.score.netWorth) return b.score.netWorth - a.score.netWorth;
    return b.correctAnswers - a.correctAnswers;
  });

  // Mark anything still level after every tie-break: the organiser decides.
  return rows.map((row, i) => {
    const previous = rows[i - 1];
    const next = rows[i + 1];
    const same = (other: typeof row | undefined): boolean =>
      other !== undefined &&
      (useFinal ? other.score.final : other.score.provisional) === (useFinal ? row.score.final : row.score.provisional) &&
      other.score.passedFeatures === row.score.passedFeatures &&
      other.score.netWorth === row.score.netWorth &&
      other.correctAnswers === row.correctAnswers;
    return { score: row.score, roomId: row.roomId, tied: same(previous) || same(next) };
  });
}

/** Best Builder: most passed features, then the earliest last pass. */
export function bestBuilder(states: RoomState[]): TeamId | null {
  let best: { teamId: TeamId; passed: number; lastPass: number } | null = null;
  for (const state of states) {
    for (const team of Object.values(state.teams)) {
      if (team.status === 'removed') continue;
      const passes = submissionsFor(state, team.id).filter((s) => s.passTestYes);
      if (passes.length === 0) continue;
      const lastPass = Math.max(...passes.map((s) => s.submittedAt ?? 0));
      if (
        best === null ||
        passes.length > best.passed ||
        (passes.length === best.passed && lastPass < best.lastPass)
      ) {
        best = { teamId: team.id, passed: passes.length, lastPass };
      }
    }
  }
  return best?.teamId ?? null;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
