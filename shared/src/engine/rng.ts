/**
 * Deterministic random number generator.
 * The engine never calls Math.random, so a seed replays a game exactly.
 */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** A new array with the items shuffled (Fisher-Yates). */
  shuffle<T>(items: readonly T[]): T[];
  /** One item, or undefined for an empty list. */
  pick<T>(items: readonly T[]): T | undefined;
  /** The seed this generator was created from. */
  readonly seed: string;
  /** How many numbers have been drawn, so state can be persisted and resumed. */
  readonly calls: number;
}

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: small, fast, good enough for a party game and fully deterministic. */
export function createRng(seed: string, skip = 0): Rng {
  let state = hashSeed(seed);
  let calls = 0;

  const draw = (): number => {
    calls++;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = 0; i < skip; i++) draw();

  const rng: Rng = {
    next: draw,
    int(min: number, max: number): number {
      if (max < min) throw new Error(`int(${min}, ${max}): max below min`);
      return min + Math.floor(draw() * (max - min + 1));
    },
    shuffle<T>(items: readonly T[]): T[] {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(draw() * (i + 1));
        const a = out[i] as T;
        const b = out[j] as T;
        out[i] = b;
        out[j] = a;
      }
      return out;
    },
    pick<T>(items: readonly T[]): T | undefined {
      if (items.length === 0) return undefined;
      return items[Math.floor(draw() * items.length)];
    },
    get seed() {
      return seed;
    },
    get calls() {
      return calls;
    },
  };
  return rng;
}

/** Picks an outcome from weighted options. Weights must be positive. */
export function weightedPick<T extends string>(rng: Rng, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng.next() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1]![0];
}
