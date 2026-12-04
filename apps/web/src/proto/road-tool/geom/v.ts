/**
 * 2D vector helpers for the road-tool geometry.
 *
 * Plane coordinates: x = world X (east), y = world Z (south). Only + - * / and
 * Math.sqrt are used so this module can be promoted to packages/core (§10.4).
 */

import { vec, type Vec2 } from '@junxions/core';

export type { Vec2 };
export const { add, sub, scale, dot, cross, length, distance, distanceSq, lerp, normalize } = vec;

export function v(x: number, y: number): Vec2 {
  return { x, y };
}

/** a + b * k */
export function addScaled(a: Vec2, b: Vec2, k: number): Vec2 {
  return { x: a.x + b.x * k, y: a.y + b.y * k };
}

/**
 * Left normal of a direction in the math orientation. In world terms (y = south),
 * this is the right-hand side of a vehicle driving along `d`.
 */
export function normalOf(d: Vec2): Vec2 {
  return { x: -d.y, y: d.x };
}

/** Complex multiplication: rotates `a` by the unit vector `r`. */
export function rotate(a: Vec2, r: Vec2): Vec2 {
  return { x: a.x * r.x - a.y * r.y, y: a.x * r.y + a.y * r.x };
}

/**
 * Monotonic pseudo-angle in [0, 4) ("diamond angle"), increasing counter-clockwise
 * in the math orientation. Sorting by it equals sorting by atan2, without trig.
 */
export function pseudoAngle(d: Vec2): number {
  const { x, y } = d;
  if (x === 0 && y === 0) return 0;
  if (y >= 0) return x >= 0 ? y / (x + y) : 1 - x / (-x + y);
  return x < 0 ? 2 - y / (-x - y) : 3 + x / (x - y);
}

/** Quantizes a coordinate to whole decimetres (layouts store only these). */
export function q(x: number): number {
  return Math.round(x * 10) / 10;
}

export function qv(p: Vec2): Vec2 {
  return { x: q(p.x), y: q(p.y) };
}

/** Intersection of lines p + s*d and r + u*e; null when (nearly) parallel. */
export function lineIntersection(
  p: Vec2,
  d: Vec2,
  r: Vec2,
  e: Vec2,
): { s: number; u: number; point: Vec2 } | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9 * (length(d) * length(e) + 1e-12)) return null;
  const w = sub(r, p);
  const s = cross(w, e) / den;
  const u = cross(w, d) / den;
  return { s, u, point: addScaled(p, d, s) };
}

/** Distance from point p to segment [a, b] and the parameter of the foot. */
export function pointSegment(p: Vec2, a: Vec2, b: Vec2): { dist: number; f: number } {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  let f = len2 > 0 ? dot(sub(p, a), ab) / len2 : 0;
  f = f < 0 ? 0 : f > 1 ? 1 : f;
  return { dist: distance(p, addScaled(a, ab, f)), f };
}

/** cos and sin of k * 15 degrees, built from square roots only (no trig). */
export const STEP15: readonly Vec2[] = (() => {
  const c = (Math.sqrt(6) + Math.sqrt(2)) / 4;
  const s = (Math.sqrt(6) - Math.sqrt(2)) / 4;
  const out: Vec2[] = [];
  let cur: Vec2 = { x: 1, y: 0 };
  for (let k = 0; k < 24; k++) {
    out.push(cur);
    cur = normalize(rotate(cur, { x: c, y: s }));
  }
  return out;
})();

export const COS30 = Math.sqrt(3) / 2;
