import { describe, expect, it } from 'vitest';
import { createRng, weightedPick } from './rng.js';

describe('seeded rng', () => {
  it('replays the same sequence for the same seed', () => {
    const a = createRng('event-1');
    const b = createRng('event-1');
    const seqA = Array.from({ length: 50 }, () => a.int(1, 6));
    const seqB = Array.from({ length: 50 }, () => b.int(1, 6));
    expect(seqA).toEqual(seqB);
  });

  it('differs between seeds', () => {
    const a = Array.from({ length: 50 }, (_, i) => createRng('a').int(1, 6) + i * 0);
    const b = Array.from({ length: 50 }, (_, i) => createRng('b').int(1, 6) + i * 0);
    expect(a).not.toEqual(b);
  });

  it('resumes from a call count', () => {
    const full = createRng('seed');
    full.next();
    full.next();
    const third = full.next();
    const resumed = createRng('seed', 2);
    expect(resumed.next()).toBe(third);
  });

  it('keeps dice inside 1-6 and covers every face', () => {
    const rng = createRng('dice');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const d = rng.int(1, 6);
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(6);
      seen.add(d);
    }
    expect(seen.size).toBe(6);
  });

  it('shuffles without losing or duplicating items', () => {
    const rng = createRng('shuffle');
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = rng.shuffle(items);
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('counts the numbers it has drawn', () => {
    const rng = createRng('count');
    rng.int(1, 6);
    rng.shuffle([1, 2, 3]);
    expect(rng.calls).toBe(3);
  });

  it('respects weighted odds within tolerance', () => {
    const rng = createRng('weights');
    const tally = { nothing: 0, cash150: 0, card: 0, cash300: 0 };
    for (let i = 0; i < 20000; i++) {
      tally[weightedPick(rng, { nothing: 40, cash150: 30, card: 20, cash300: 10 })]++;
    }
    expect(tally.nothing / 20000).toBeCloseTo(0.4, 1);
    expect(tally.cash150 / 20000).toBeCloseTo(0.3, 1);
    expect(tally.card / 20000).toBeCloseTo(0.2, 1);
    expect(tally.cash300 / 20000).toBeCloseTo(0.1, 1);
  });
});
