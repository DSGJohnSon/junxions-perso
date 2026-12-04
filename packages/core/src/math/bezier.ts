/**
 * Quadratic Bézier curves.
 *
 * Curves are polynomials, so evaluation only needs +, -, * and is bit-identical
 * across engines. Arc length is computed by fixed-step sampling with Math.sqrt
 * (CAHIER_DES_CHARGES.md §10.4, rule 2): never use adaptive or transcendental methods.
 */

import type { Vec2 } from './vec2';

export interface QuadBezier {
  readonly p0: Vec2;
  /** Control point. */
  readonly p1: Vec2;
  readonly p2: Vec2;
}

/** Default number of chords used to approximate arc length. Must stay fixed for determinism. */
export const ARC_SAMPLES = 64;

export function quadBezier(p0: Vec2, p1: Vec2, p2: Vec2): QuadBezier {
  return { p0, p1, p2 };
}

/** Point on the curve at parameter t in [0, 1]. */
export function evalQuad(c: QuadBezier, t: number): Vec2 {
  const u = 1 - t;
  const a = u * u;
  const b = 2 * u * t;
  const d = t * t;
  return {
    x: a * c.p0.x + b * c.p1.x + d * c.p2.x,
    y: a * c.p0.y + b * c.p1.y + d * c.p2.y,
  };
}

/** First derivative (tangent, not normalised) at parameter t. */
export function derivQuad(c: QuadBezier, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: 2 * (u * (c.p1.x - c.p0.x) + t * (c.p2.x - c.p1.x)),
    y: 2 * (u * (c.p1.y - c.p0.y) + t * (c.p2.y - c.p1.y)),
  };
}

/** Splits the curve at t (de Casteljau). Both halves share the point evalQuad(c, t). */
export function splitQuad(c: QuadBezier, t: number): [QuadBezier, QuadBezier] {
  const q0 = {
    x: c.p0.x + (c.p1.x - c.p0.x) * t,
    y: c.p0.y + (c.p1.y - c.p0.y) * t,
  };
  const q1 = {
    x: c.p1.x + (c.p2.x - c.p1.x) * t,
    y: c.p1.y + (c.p2.y - c.p1.y) * t,
  };
  const m = { x: q0.x + (q1.x - q0.x) * t, y: q0.y + (q1.y - q0.y) * t };
  return [
    { p0: c.p0, p1: q0, p2: m },
    { p0: m, p1: q1, p2: c.p2 },
  ];
}

/** Cumulative chord lengths of a curve sampled at t = i / samples. */
export interface ArcLengthTable {
  readonly curve: QuadBezier;
  readonly samples: number;
  /** cumulative[i] is the length from t = 0 to t = i / samples; it has samples + 1 entries. */
  readonly cumulative: Float64Array;
  /** Total length (equal to cumulative[samples]). */
  readonly length: number;
}

export function buildArcLengthTable(c: QuadBezier, samples: number = ARC_SAMPLES): ArcLengthTable {
  if (!Number.isInteger(samples) || samples < 1) {
    throw new RangeError(`samples must be a positive integer, got ${samples}`);
  }
  const cumulative = new Float64Array(samples + 1);
  let prev = c.p0;
  let total = 0;
  for (let i = 1; i <= samples; i++) {
    const p = i === samples ? c.p2 : evalQuad(c, i / samples);
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    total += Math.sqrt(dx * dx + dy * dy);
    cumulative[i] = total;
    prev = p;
  }
  return { curve: c, samples, cumulative, length: total };
}

/** Approximate arc length of the curve (fixed-step chord sum). */
export function quadArcLength(c: QuadBezier, samples: number = ARC_SAMPLES): number {
  return buildArcLengthTable(c, samples).length;
}

/**
 * Parameter t whose arc length from the start is (approximately) s.
 * s is clamped to [0, table.length]. Monotonic non-decreasing in s.
 */
export function tAtDistance(table: ArcLengthTable, s: number): number {
  const { cumulative, samples, length } = table;
  if (!(s > 0)) return 0;
  if (s >= length) return 1;
  // Largest i in [0, samples - 1] with cumulative[i] <= s.
  let lo = 0;
  let hi = samples - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((cumulative[mid] as number) <= s) lo = mid;
    else hi = mid - 1;
  }
  const c0 = cumulative[lo] as number;
  const c1 = cumulative[lo + 1] as number;
  const span = c1 - c0;
  const f = span > 0 ? (s - c0) / span : 0;
  return (lo + f) / samples;
}

/** Point on the curve at arc length s from the start (s is clamped to the curve). */
export function pointAtDistance(table: ArcLengthTable, s: number): Vec2 {
  return evalQuad(table.curve, tAtDistance(table, s));
}
