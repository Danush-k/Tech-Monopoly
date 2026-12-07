import { COMPONENTS, isComponent } from './board.js';
import {
  MIN_BUG_QUESTIONS,
  MIN_BUY_QUESTIONS_PER_COMPONENT,
  MIN_HACKATHON_QUESTIONS,
  MIN_SECURITY_QUESTIONS,
  QUESTION_OPTION_COUNT,
} from './config.js';
import type { Question, QuestionType, RoomId, TileIndex } from './types.js';

export interface LoadResult {
  questions: Question[];
  errors: string[];
  warnings: string[];
}

const TYPES: QuestionType[] = ['buy', 'bug', 'security', 'hackathon'];

/**
 * Validates a raw question bank. Errors mean the file is unusable;
 * warnings mean a room has fewer questions than the event needs.
 */
export function loadQuestions(raw: unknown, rooms: RoomId[] = []): LoadResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const questions: Question[] = [];

  if (!Array.isArray(raw)) {
    return { questions, errors: ['Question bank must be an array'], warnings };
  }

  const seenIds = new Set<string>();

  raw.forEach((item, i) => {
    const where = `question[${i}]`;
    if (typeof item !== 'object' || item === null) {
      errors.push(`${where}: not an object`);
      return;
    }
    const q = item as Record<string, unknown>;

    if (typeof q['id'] !== 'string' || q['id'].length === 0) {
      errors.push(`${where}: missing id`);
      return;
    }
    const id = q['id'];
    if (seenIds.has(id)) {
      errors.push(`${where}: duplicate id "${id}"`);
      return;
    }
    seenIds.add(id);

    const type = q['type'];
    if (typeof type !== 'string' || !TYPES.includes(type as QuestionType)) {
      errors.push(`${id}: type must be one of ${TYPES.join(', ')}`);
      return;
    }

    if (typeof q['text'] !== 'string' || q['text'].trim().length === 0) {
      errors.push(`${id}: missing text`);
      return;
    }

    const options = q['options'];
    if (
      !Array.isArray(options) ||
      options.length !== QUESTION_OPTION_COUNT ||
      options.some((o) => typeof o !== 'string' || o.trim().length === 0)
    ) {
      errors.push(`${id}: needs exactly ${QUESTION_OPTION_COUNT} non-empty options`);
      return;
    }
    if (new Set(options as string[]).size !== QUESTION_OPTION_COUNT) {
      errors.push(`${id}: options must be distinct`);
      return;
    }

    const answer = q['answer'];
    if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= QUESTION_OPTION_COUNT) {
      errors.push(`${id}: answer must be an option index 0-${QUESTION_OPTION_COUNT - 1}`);
      return;
    }

    let componentIndex: TileIndex | undefined;
    if (type === 'buy') {
      const ci = q['componentIndex'];
      if (typeof ci !== 'number' || !isComponent(ci)) {
        errors.push(`${id}: buy questions need a componentIndex pointing at a priced tile`);
        return;
      }
      componentIndex = ci;
    } else if (q['componentIndex'] !== undefined) {
      errors.push(`${id}: only buy questions may set componentIndex`);
      return;
    }

    const room = typeof q['room'] === 'string' && q['room'].length > 0 ? q['room'] : 'any';

    questions.push({
      id,
      type: type as QuestionType,
      ...(componentIndex !== undefined ? { componentIndex } : {}),
      room,
      text: q['text'],
      options: options as [string, string, string, string],
      answer,
    });
  });

  if (errors.length > 0) return { questions: [], errors, warnings };

  for (const room of rooms.length > 0 ? rooms : ['any']) {
    warnings.push(...coverageWarnings(questions, room));
  }

  return { questions, errors, warnings };
}

/** Questions usable in a room: those tagged for it plus those tagged "any". */
export function poolFor(questions: Question[], room: RoomId, type: QuestionType, componentIndex?: TileIndex): Question[] {
  return questions.filter(
    (q) =>
      q.type === type &&
      (q.room === room || q.room === 'any') &&
      (componentIndex === undefined || q.componentIndex === componentIndex),
  );
}

/** What a room's bank is missing against the event minimums. Empty when ready. */
export function coverageWarnings(questions: Question[], room: RoomId): string[] {
  const out: string[] = [];
  for (const c of COMPONENTS) {
    const n = poolFor(questions, room, 'buy', c.index).length;
    if (n < MIN_BUY_QUESTIONS_PER_COMPONENT) {
      out.push(
        `room ${room}: component ${c.index} (${c.name}) has ${n} buy questions, needs ${MIN_BUY_QUESTIONS_PER_COMPONENT}`,
      );
    }
  }
  const minimums: [QuestionType, number][] = [
    ['bug', MIN_BUG_QUESTIONS],
    ['security', MIN_SECURITY_QUESTIONS],
    ['hackathon', MIN_HACKATHON_QUESTIONS],
  ];
  for (const [type, min] of minimums) {
    const n = poolFor(questions, room, type).length;
    if (n < min) out.push(`room ${room}: ${n} ${type} questions, needs ${min}`);
  }
  return out;
}

/** True when two rooms would be served the same question. */
export function sharedQuestionIds(questions: Question[], roomA: RoomId, roomB: RoomId): string[] {
  const a = new Set(questions.filter((q) => q.room === roomA || q.room === 'any').map((q) => q.id));
  return questions
    .filter((q) => (q.room === roomB || q.room === 'any') && a.has(q.id))
    .map((q) => q.id);
}
