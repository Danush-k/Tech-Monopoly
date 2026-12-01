import { QUESTION_OPTION_COUNT } from '../config.js';
import { poolFor } from '../questions.js';
import type { Question, QuestionType, RoomState, TileIndex } from '../types.js';
import type { Rng } from './rng.js';

export interface DrawnQuestion {
  question: Question;
  /** optionOrder[position] = original option index. */
  optionOrder: number[];
}

/**
 * Draws a question of the given type, never repeating one in this room until
 * the matching pool is used up. Options are shuffled per draw.
 */
export function drawQuestion(
  state: RoomState,
  rng: Rng,
  type: QuestionType,
  componentIndex?: TileIndex,
): DrawnQuestion | null {
  const pool = poolFor(state.questions, state.id, type, componentIndex);
  if (pool.length === 0) return null;

  const used = new Set(state.usedQuestionIds);
  let fresh = pool.filter((q) => !used.has(q.id));
  if (fresh.length === 0) {
    // The pool is exhausted: forget this pool's questions and start again.
    const poolIds = new Set(pool.map((q) => q.id));
    state.usedQuestionIds = state.usedQuestionIds.filter((id) => !poolIds.has(id));
    fresh = pool;
  }

  const question = rng.pick(fresh);
  if (!question) return null;
  state.usedQuestionIds.push(question.id);

  const optionOrder = rng.shuffle(
    Array.from({ length: QUESTION_OPTION_COUNT }, (_, i) => i),
  );
  return { question, optionOrder };
}

export function findQuestion(state: RoomState, id: string): Question | null {
  return state.questions.find((q) => q.id === id) ?? null;
}

/**
 * Checks an answer given as a position in the shuffled option list.
 * Returns false for an out-of-range position, so a bad client counts as wrong.
 */
export function isCorrect(question: Question, optionOrder: number[], position: number): boolean {
  const original = optionOrder[position];
  return original === question.answer;
}

/** The positions a Hint may remove: wrong options still on the table. */
export function wrongPositions(
  question: Question,
  optionOrder: number[],
  hidden: number[],
): number[] {
  const out: number[] = [];
  optionOrder.forEach((original, position) => {
    if (original !== question.answer && !hidden.includes(position)) out.push(position);
  });
  return out;
}
