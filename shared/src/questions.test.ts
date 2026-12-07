import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COMPONENTS } from './board.js';
import { loadQuestions, poolFor, sharedQuestionIds } from './questions.js';

const bankPath = fileURLToPath(new URL('../data/questions.json', import.meta.url));
const bank: unknown = JSON.parse(readFileSync(bankPath, 'utf8'));

const valid = {
  id: 'q1',
  type: 'bug',
  room: 'any',
  text: 'Fix the loop',
  options: ['Use <', 'Start at 1', 'Use var', 'Use i--'],
  answer: 0,
};

describe('question loader', () => {
  it('accepts the shipped starter bank', () => {
    const result = loadQuestions(bank);
    expect(result.errors).toEqual([]);
    expect(result.questions.length).toBeGreaterThan(0);
  });

  it('ships a full bank for rooms A and B, with no question shared between them', () => {
    const { questions } = loadQuestions(bank);
    for (const room of ['A', 'B']) {
      expect(loadQuestions(bank, [room]).warnings, room).toEqual([]);
      for (const c of COMPONENTS) {
        expect(poolFor(questions, room, 'buy', c.index).length).toBeGreaterThanOrEqual(3);
      }
    }
    expect(sharedQuestionIds(questions, 'A', 'B')).toEqual([]);
  });

  it('warns when a room is short of questions', () => {
    // The practice room ships a small bank, short of the event minimums.
    const result = loadQuestions(bank, ['P']);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.some((w) => w.includes('bug questions'))).toBe(true);
  });

  it('reports no warnings when every minimum is met', () => {
    const { questions } = loadQuestions(bank);
    const padded: unknown[] = [...questions];
    let n = 0;
    const pad = (type: string, count: number, componentIndex?: number) => {
      for (let i = 0; i < count; i++) {
        padded.push({
          ...valid,
          id: `pad-${n++}`,
          type,
          ...(componentIndex !== undefined ? { componentIndex } : {}),
        });
      }
    };
    for (const c of COMPONENTS) pad('buy', 2, c.index);
    pad('bug', 10);
    pad('security', 10);
    pad('hackathon', 4);
    const result = loadQuestions(padded, ['A']);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it.each([
    ['missing id', { ...valid, id: '' }, 'missing id'],
    ['bad type', { ...valid, type: 'trivia' }, 'type must be one of'],
    ['three options', { ...valid, options: ['a', 'b', 'c'] }, 'non-empty options'],
    ['repeated options', { ...valid, options: ['a', 'a', 'b', 'c'] }, 'distinct'],
    ['answer out of range', { ...valid, answer: 4 }, 'answer must be an option index'],
    ['buy without component', { ...valid, type: 'buy' }, 'componentIndex'],
    ['buy on a corner', { ...valid, type: 'buy', componentIndex: 0 }, 'componentIndex'],
    ['component on a bug question', { ...valid, componentIndex: 1 }, 'only buy questions'],
  ])('rejects %s', (_label, bad, message) => {
    const result = loadQuestions([bad]);
    expect(result.questions).toEqual([]);
    expect(result.errors.join(' ')).toContain(message);
  });

  it('rejects duplicate ids', () => {
    const result = loadQuestions([valid, valid]);
    expect(result.errors.join(' ')).toContain('duplicate id');
  });

  it('rejects a bank that is not an array', () => {
    expect(loadQuestions({}).errors).toEqual(['Question bank must be an array']);
  });

  it('pools questions tagged for a room together with shared ones', () => {
    const roomOnly = { ...valid, id: 'roomA', room: 'A' };
    const { questions } = loadQuestions([valid, roomOnly]);
    expect(poolFor(questions, 'A', 'bug')).toHaveLength(2);
    expect(poolFor(questions, 'B', 'bug')).toHaveLength(1);
  });
});
