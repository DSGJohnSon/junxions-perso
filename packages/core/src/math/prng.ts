/**
 * Seeded pseudo-random generator: sfc32 (Small Fast Counting, Chris Doty-Humphrey).
 *
 * Integer-only (Math.imul and bit operations), so sequences are identical on every
 * JavaScript engine. Math.random is forbidden in core (CAHIER_DES_CHARGES.md §10.4).
 */

/** Full generator state: four 32-bit words. */
export type Sfc32State = readonly [number, number, number, number];

/** Number of outputs discarded after seeding, to decorrelate similar seeds. */
const WARM_UP_ROUNDS = 15;

const TWO_POW_32 = 0x1_0000_0000;

export class Sfc32 {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  /** Creates a generator from a raw state, without warm-up. Prefer the static factories. */
  constructor(state: Sfc32State) {
    this.a = state[0] | 0;
    this.b = state[1] | 0;
    this.c = state[2] | 0;
    this.d = state[3] | 0;
  }

  /** Generator seeded from a 32-bit integer. */
  static fromSeed(seed: number): Sfc32 {
    const rng = new Sfc32([0x9e3779b9, 0x243f6a88, 0xb7e15162, seed]);
    rng.warmUp();
    return rng;
  }

  /** Generator seeded from a string (for example a puzzle id or a date). */
  static fromString(text: string): Sfc32 {
    const rng = new Sfc32(seedFromString(text));
    rng.warmUp();
    return rng;
  }

  private warmUp(): void {
    for (let i = 0; i < WARM_UP_ROUNDS; i++) this.nextUint32();
  }

  /** Next unsigned 32-bit integer in [0, 2^32). */
  nextUint32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Next float in [0, 1), with 32 bits of resolution (exact division by 2^32). */
  nextFloat(): number {
    return this.nextUint32() / TWO_POW_32;
  }

  /**
   * Uniform integer in [min, max). Unbiased (rejection sampling).
   * Requires integers with 0 < max - min <= 2^32.
   */
  nextInt(min: number, max: number): number {
    const range = max - min;
    if (!Number.isInteger(min) || !Number.isInteger(max) || range <= 0 || range > TWO_POW_32) {
      throw new RangeError(`invalid integer range [${min}, ${max})`);
    }
    const limit = TWO_POW_32 - (TWO_POW_32 % range);
    let x = this.nextUint32();
    while (x >= limit) x = this.nextUint32();
    return min + (x % range);
  }

  /** Uniform float in [min, max). */
  nextRange(min: number, max: number): number {
    return min + (max - min) * this.nextFloat();
  }

  /** Snapshot of the state; new Sfc32(state) resumes the exact same sequence. */
  getState(): Sfc32State {
    return [this.a >>> 0, this.b >>> 0, this.c >>> 0, this.d >>> 0];
  }

  clone(): Sfc32 {
    return new Sfc32(this.getState());
  }
}

/**
 * Derives a 128-bit sfc32 state from a string (cyrb128 mixing, Math.imul only).
 */
export function seedFromString(text: string): Sfc32State {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}
