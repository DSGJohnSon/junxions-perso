import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { Sfc32, seedFromString } from '../src';

function take(rng: Sfc32, n: number): number[] {
  return Array.from({ length: n }, () => rng.nextUint32());
}

describe('sfc32', () => {
  // Golden values: frozen. If they change, every published puzzle changes (§6.1, §10.4).
  it('matches the reference algorithm on a raw state', () => {
    expect(take(new Sfc32([1, 2, 3, 4]), 6)).toEqual([
      7, 34, 56623200, 188882296, 3431242869, 399395954,
    ]);
  });

  it('produces the frozen sequence for a numeric seed', () => {
    expect(take(Sfc32.fromSeed(42), 6)).toEqual([
      2852766471, 4136168353, 1126838629, 1262802217, 3628890397, 3939582690,
    ]);
  });

  it('produces the frozen sequence for a string seed', () => {
    expect(seedFromString('junxions')).toEqual([1200204139, 1942090724, 955993479, 2090521431]);
    expect(take(Sfc32.fromString('junxions'), 6)).toEqual([
      169904567, 4027621275, 493798971, 2342283312, 3442144904, 955866030,
    ]);
  });

  it('gives different sequences for different seeds', () => {
    expect(take(Sfc32.fromString('2026-12-04'), 4)).not.toEqual(
      take(Sfc32.fromString('2026-12-05'), 4),
    );
  });

  it('resumes the exact sequence from a saved state', () => {
    const rng = Sfc32.fromSeed(7);
    take(rng, 10);
    const copy = new Sfc32(rng.getState());
    const clone = rng.clone();
    const expected = take(rng, 20);
    expect(take(copy, 20)).toEqual(expected);
    expect(take(clone, 20)).toEqual(expected);
  });

  it('rejects invalid integer ranges', () => {
    const rng = Sfc32.fromSeed(1);
    expect(() => rng.nextInt(3, 3)).toThrow(RangeError);
    expect(() => rng.nextInt(0, 1.5)).toThrow(RangeError);
  });

  it('property: same seed, same sequence', () => {
    fc.assert(
      fc.property(fc.string(), (seed) => {
        expect(take(Sfc32.fromString(seed), 8)).toEqual(take(Sfc32.fromString(seed), 8));
      }),
    );
  });

  it('property: outputs stay within their bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0xffffffff }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: 1, max: 5000 }),
        (seed, min, span) => {
          const rng = Sfc32.fromSeed(seed);
          for (let i = 0; i < 50; i++) {
            const u = rng.nextUint32();
            expect(Number.isInteger(u) && u >= 0 && u <= 0xffffffff).toBe(true);
            const f = rng.nextFloat();
            expect(f >= 0 && f < 1).toBe(true);
            const n = rng.nextInt(min, min + span);
            expect(Number.isInteger(n) && n >= min && n < min + span).toBe(true);
            const r = rng.nextRange(min, min + span);
            expect(r >= min && r < min + span).toBe(true);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('covers every value of a small range', () => {
    const rng = Sfc32.fromSeed(123);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(rng.nextInt(0, 6));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
