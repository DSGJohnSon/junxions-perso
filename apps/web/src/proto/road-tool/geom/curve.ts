/**
 * Polynomial Bézier curves of degree 1 to 3 (segment, quadratic, cubic), their
 * adaptive sampling into polylines, projections, intersections and offsets.
 *
 * Pure and DOM-free; only + - * / and Math.sqrt (candidate for packages/core).
 */

import {
  add,
  addScaled,
  cross,
  distance,
  dot,
  length,
  lineIntersection,
  normalize,
  normalOf,
  qv,
  scale,
  sub,
  type Vec2,
} from './v';

/** Control points: 2 (segment), 3 (quadratic) or 4 (cubic). First and last lie on the curve. */
export interface Curve {
  readonly pts: readonly Vec2[];
}

export function line(a: Vec2, b: Vec2): Curve {
  return { pts: [a, b] };
}

export function quad(a: Vec2, c: Vec2, b: Vec2): Curve {
  return { pts: [a, c, b] };
}

export function cubic(a: Vec2, c1: Vec2, c2: Vec2, b: Vec2): Curve {
  return { pts: [a, c1, c2, b] };
}

export function startOf(c: Curve): Vec2 {
  return c.pts[0] as Vec2;
}

export function endOf(c: Curve): Vec2 {
  return c.pts[c.pts.length - 1] as Vec2;
}

/** de Casteljau evaluation (exact for polynomials, no trig). */
export function evalCurve(c: Curve, t: number): Vec2 {
  const p = c.pts;
  const u = 1 - t;
  if (p.length === 2) {
    const a = p[0] as Vec2;
    const b = p[1] as Vec2;
    return { x: u * a.x + t * b.x, y: u * a.y + t * b.y };
  }
  if (p.length === 3) {
    const a = p[0] as Vec2;
    const b = p[1] as Vec2;
    const d = p[2] as Vec2;
    const k0 = u * u;
    const k1 = 2 * u * t;
    const k2 = t * t;
    return { x: k0 * a.x + k1 * b.x + k2 * d.x, y: k0 * a.y + k1 * b.y + k2 * d.y };
  }
  const a = p[0] as Vec2;
  const b = p[1] as Vec2;
  const d = p[2] as Vec2;
  const e = p[3] as Vec2;
  const k0 = u * u * u;
  const k1 = 3 * u * u * t;
  const k2 = 3 * u * t * t;
  const k3 = t * t * t;
  return {
    x: k0 * a.x + k1 * b.x + k2 * d.x + k3 * e.x,
    y: k0 * a.y + k1 * b.y + k2 * d.y + k3 * e.y,
  };
}

/** Hodograph: the derivative curve (one degree lower). */
function hodograph(c: Curve): Curve {
  const n = c.pts.length - 1;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) out.push(scale(sub(c.pts[i + 1] as Vec2, c.pts[i] as Vec2), n));
  return { pts: out };
}

/** First derivative at t (not normalised). */
export function derivCurve(c: Curve, t: number): Vec2 {
  const h = hodograph(c);
  return h.pts.length === 1 ? (h.pts[0] as Vec2) : evalCurve(h, t);
}

/** Second derivative at t. */
export function deriv2Curve(c: Curve, t: number): Vec2 {
  if (c.pts.length === 2) return { x: 0, y: 0 };
  const h2 = hodograph(hodograph(c));
  return h2.pts.length === 1 ? (h2.pts[0] as Vec2) : evalCurve(h2, t);
}

/**
 * Unit tangent at t. Falls back to the control polygon when the derivative
 * vanishes (degenerate control point on an end).
 */
export function tangentAt(c: Curve, t: number): Vec2 {
  const d = derivCurve(c, t);
  if (length(d) > 1e-9) return normalize(d);
  return normalize(sub(endOf(c), startOf(c)));
}

/** Splits at t (de Casteljau). Both halves share evalCurve(c, t). */
export function splitCurve(c: Curve, t: number): [Curve, Curve] {
  let row: Vec2[] = c.pts.slice();
  const left: Vec2[] = [row[0] as Vec2];
  const right: Vec2[] = [row[row.length - 1] as Vec2];
  while (row.length > 1) {
    const next: Vec2[] = [];
    for (let i = 0; i < row.length - 1; i++) {
      const a = row[i] as Vec2;
      const b = row[i + 1] as Vec2;
      next.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    left.push(next[0] as Vec2);
    right.push(next[next.length - 1] as Vec2);
    row = next;
  }
  return [{ pts: left }, { pts: right.reverse() }];
}

/** Part of the curve between parameters t0 < t1. */
export function subCurve(c: Curve, t0: number, t1: number): Curve {
  if (t0 <= 0 && t1 >= 1) return c;
  const right = t0 > 0 ? splitCurve(c, t0)[1] : c;
  if (t1 >= 1) return right;
  const t = (t1 - t0) / (1 - t0);
  return splitCurve(right, t)[0];
}

export function reverseCurve(c: Curve): Curve {
  return { pts: c.pts.slice().reverse() };
}

/** Rounds every control point to whole decimetres. */
export function quantizeCurve(c: Curve): Curve {
  return { pts: c.pts.map(qv) };
}

/** True when the curve is a straight segment (control points on the chord). */
export function isStraight(c: Curve): boolean {
  const a = startOf(c);
  const b = endOf(c);
  const ab = sub(b, a);
  const len = length(ab);
  if (len === 0) return true;
  for (let i = 1; i < c.pts.length - 1; i++) {
    const p = c.pts[i] as Vec2;
    if (Math.abs(cross(ab, sub(p, a))) / len > 0.05) return false;
    const f = dot(sub(p, a), ab) / (len * len);
    if (f < -0.01 || f > 1.01) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Sampling

/** A curve sampled into a polyline, with exact tangents and cumulative length. */
export interface Sampled {
  readonly pts: Vec2[];
  /** Unit tangent of the curve at each sample (from the derivative, not the chord). */
  readonly tan: Vec2[];
  readonly ts: number[];
  /** Cumulative chord length; s[0] = 0. */
  readonly s: number[];
  readonly length: number;
}

/** cos(2 degrees): maximum tangent turn between consecutive samples. */
const COS_TOL = 0.99939;
const MAX_STEP = 6;
const MAX_DEPTH = 10;

/**
 * Adaptive sampling: subdivides until the tangent turns by less than 2 degrees
 * and chords are shorter than 6 m. Deterministic (fixed recursion, no epsilon on time).
 */
export function sampleCurve(c: Curve): Sampled {
  const pts: Vec2[] = [];
  const tan: Vec2[] = [];
  const ts: number[] = [];
  const push = (t: number) => {
    pts.push(t === 0 ? startOf(c) : t === 1 ? endOf(c) : evalCurve(c, t));
    tan.push(tangentAt(c, t));
    ts.push(t);
  };
  push(0);
  if (c.pts.length > 2 && !isStraight(c)) {
    const rec = (t0: number, t1: number, depth: number) => {
      const tm = (t0 + t1) / 2;
      const u0 = tangentAt(c, t0);
      const u1 = tangentAt(c, t1);
      const um = tangentAt(c, tm);
      const chord = distance(evalCurve(c, t0), evalCurve(c, t1));
      const flat = dot(u0, u1) >= COS_TOL && dot(u0, um) >= COS_TOL && chord <= MAX_STEP;
      if (depth >= MAX_DEPTH || flat) {
        push(t1);
        return;
      }
      rec(t0, tm, depth + 1);
      rec(tm, t1, depth + 1);
    };
    rec(0, 0.5, 1);
    rec(0.5, 1, 1);
  } else {
    push(1);
  }
  const s: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    s.push((s[i - 1] as number) + distance(pts[i - 1] as Vec2, pts[i] as Vec2));
  }
  return { pts, tan, ts, s, length: s[s.length - 1] as number };
}

/** Segment index i and fraction f with s in [s[i], s[i+1]]. */
export function locate(sm: Sampled, s: number): { i: number; f: number } {
  const n = sm.pts.length;
  if (s <= 0) return { i: 0, f: 0 };
  if (s >= sm.length) return { i: n - 2, f: 1 };
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((sm.s[mid] as number) <= s) lo = mid;
    else hi = mid - 1;
  }
  const s0 = sm.s[lo] as number;
  const span = (sm.s[lo + 1] as number) - s0;
  return { i: lo, f: span > 0 ? (s - s0) / span : 0 };
}

export interface Frame {
  readonly p: Vec2;
  /** Unit tangent. */
  readonly tan: Vec2;
  readonly t: number;
}

/** Point, tangent and parameter at arc length s (clamped). */
export function frameAt(sm: Sampled, s: number): Frame {
  const { i, f } = locate(sm, s);
  const a = sm.pts[i] as Vec2;
  const b = sm.pts[i + 1] as Vec2;
  const ta = sm.tan[i] as Vec2;
  const tb = sm.tan[i + 1] as Vec2;
  return {
    p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f },
    tan: normalize({ x: ta.x + (tb.x - ta.x) * f, y: ta.y + (tb.y - ta.y) * f }),
    t: (sm.ts[i] as number) + ((sm.ts[i + 1] as number) - (sm.ts[i] as number)) * f,
  };
}

/** Arc length at parameter t (interpolated on the samples). */
export function sAtT(sm: Sampled, t: number): number {
  const n = sm.ts.length;
  if (t <= 0) return 0;
  if (t >= 1) return sm.length;
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((sm.ts[mid] as number) <= t) lo = mid;
    else hi = mid - 1;
  }
  const t0 = sm.ts[lo] as number;
  const span = (sm.ts[lo + 1] as number) - t0;
  const f = span > 0 ? (t - t0) / span : 0;
  return (sm.s[lo] as number) + ((sm.s[lo + 1] as number) - (sm.s[lo] as number)) * f;
}

/** Frames of the sampled curve between s0 and s1, including both cut ends. */
export function sliceFrames(sm: Sampled, s0: number, s1: number): Frame[] {
  const out: Frame[] = [frameAt(sm, s0)];
  for (let i = 0; i < sm.pts.length; i++) {
    const si = sm.s[i] as number;
    if (si > s0 + 1e-6 && si < s1 - 1e-6) {
      out.push({ p: sm.pts[i] as Vec2, tan: sm.tan[i] as Vec2, t: sm.ts[i] as number });
    }
  }
  out.push(frameAt(sm, s1));
  return out;
}

// ---------------------------------------------------------------------------
// Projection and intersection

export interface Projection {
  readonly t: number;
  readonly point: Vec2;
  readonly dist: number;
}

/** Closest point of the curve to p: polyline search refined by Newton steps. */
export function closestPoint(c: Curve, p: Vec2, sm: Sampled = sampled(c)): Projection {
  let best = { t: 0, dist: Infinity };
  for (let i = 0; i < sm.pts.length - 1; i++) {
    const a = sm.pts[i] as Vec2;
    const b = sm.pts[i + 1] as Vec2;
    const ab = sub(b, a);
    const len2 = dot(ab, ab);
    let f = len2 > 0 ? dot(sub(p, a), ab) / len2 : 0;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const d = distance(p, addScaled(a, ab, f));
    if (d < best.dist) {
      const t0 = sm.ts[i] as number;
      best = { t: t0 + ((sm.ts[i + 1] as number) - t0) * f, dist: d };
    }
  }
  let t = best.t;
  for (let k = 0; k < 3; k++) {
    const diff = sub(evalCurve(c, t), p);
    const d1 = derivCurve(c, t);
    const d2 = deriv2Curve(c, t);
    const g = dot(d1, diff);
    const h = dot(d2, diff) + dot(d1, d1);
    if (h <= 1e-9) break;
    t = Math.min(1, Math.max(0, t - g / h));
  }
  const point = evalCurve(c, t);
  return { t, point, dist: distance(point, p) };
}

export interface Crossing {
  readonly ta: number;
  readonly tb: number;
  readonly point: Vec2;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boxOf(pts: readonly Vec2[], pad: number): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

/** Proper crossings of two polylines (segment pairs); returns segment indices and fractions. */
export function polylineCrossings(
  a: readonly Vec2[],
  b: readonly Vec2[],
): { i: number; fi: number; j: number; fj: number; point: Vec2 }[] {
  const out: { i: number; fi: number; j: number; fj: number; point: Vec2 }[] = [];
  if (!boxesOverlap(boxOf(a, 0), boxOf(b, 0))) return out;
  for (let i = 0; i < a.length - 1; i++) {
    const p = a[i] as Vec2;
    const d = sub(a[i + 1] as Vec2, p);
    for (let j = 0; j < b.length - 1; j++) {
      const r = b[j] as Vec2;
      const e = sub(b[j + 1] as Vec2, r);
      const hit = lineIntersection(p, d, r, e);
      if (!hit) continue;
      // Half-open on the far end so a crossing through a shared vertex is reported once.
      const lastI = i === a.length - 2;
      const lastJ = j === b.length - 2;
      if (hit.s < 0 || hit.s > 1 || (hit.s === 1 && !lastI)) continue;
      if (hit.u < 0 || hit.u > 1 || (hit.u === 1 && !lastJ)) continue;
      out.push({ i, fi: hit.s, j, fj: hit.u, point: hit.point });
    }
  }
  return out;
}

/** Crossings of two curves, refined with Newton steps on the true polynomials. */
export function curveCrossings(
  a: Curve,
  b: Curve,
  sa: Sampled = sampleCurve(a),
  sb: Sampled = sampled(b),
): Crossing[] {
  const out: Crossing[] = [];
  for (const h of polylineCrossings(sa.pts, sb.pts)) {
    let ta = (sa.ts[h.i] as number) + ((sa.ts[h.i + 1] as number) - (sa.ts[h.i] as number)) * h.fi;
    let tb = (sb.ts[h.j] as number) + ((sb.ts[h.j + 1] as number) - (sb.ts[h.j] as number)) * h.fj;
    for (let k = 0; k < 4; k++) {
      const f = sub(evalCurve(a, ta), evalCurve(b, tb));
      const da = derivCurve(a, ta);
      const db = derivCurve(b, tb);
      // Solve [da, -db] [dta, dtb]^T = -f.
      const det = -cross(da, db);
      if (Math.abs(det) < 1e-9) break;
      const dta = (-f.x * -db.y - -db.x * -f.y) / det;
      const dtb = (da.x * -f.y - -f.x * da.y) / det;
      ta = Math.min(1, Math.max(0, ta + dta));
      tb = Math.min(1, Math.max(0, tb + dtb));
    }
    const point = evalCurve(a, ta);
    if (out.some((o) => distance(o.point, point) < 0.5)) continue;
    out.push({ ta, tb, point });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Offsets and curvature

/**
 * Approximate offset curve at signed distance d along normalOf(tangent)
 * (Tiller–Hanson: offset the control polygon legs and intersect them).
 */
export function offsetCurve(c: Curve, d: number): Curve {
  const p = c.pts;
  if (p.length === 2) {
    const n = normalOf(normalize(sub(p[1] as Vec2, p[0] as Vec2)));
    return line(addScaled(p[0] as Vec2, n, d), addScaled(p[1] as Vec2, n, d));
  }
  const legs: { a: Vec2; dir: Vec2 }[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    let dir = sub(p[i + 1] as Vec2, p[i] as Vec2);
    if (length(dir) < 1e-9) dir = derivCurve(c, i === 0 ? 0 : 1);
    dir = normalize(dir);
    legs.push({ a: addScaled(p[i] as Vec2, normalOf(dir), d), dir });
  }
  const out: Vec2[] = [(legs[0] as { a: Vec2 }).a];
  for (let i = 0; i < legs.length - 1; i++) {
    const l0 = legs[i] as { a: Vec2; dir: Vec2 };
    const l1 = legs[i + 1] as { a: Vec2; dir: Vec2 };
    const hit = lineIntersection(l0.a, l0.dir, l1.a, l1.dir);
    out.push(hit ? hit.point : addScaled(p[i + 1] as Vec2, normalOf(l0.dir), d));
  }
  const last = legs[legs.length - 1] as { a: Vec2; dir: Vec2 };
  out.push(addScaled(p[p.length - 1] as Vec2, normalOf(last.dir), d));
  return { pts: out };
}

/** Smallest radius of curvature along the curve (Infinity for a segment). */
export function minRadius(c: Curve): number {
  if (c.pts.length === 2) return Infinity;
  let best = Infinity;
  const n = 32;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const d1 = derivCurve(c, t);
    const d2 = deriv2Curve(c, t);
    const k = Math.abs(cross(d1, d2));
    if (k < 1e-12) continue;
    const sp = length(d1);
    const r = (sp * sp * sp) / k;
    if (r < best) best = r;
  }
  return best;
}

/** Approximate arc length. */
export function curveLength(c: Curve): number {
  return sampleCurve(c).length;
}

/** Translates a curve. */
export function translateCurve(c: Curve, by: Vec2): Curve {
  return { pts: c.pts.map((p) => add(p, by)) };
}

const SAMPLED_CACHE = new WeakMap<Curve, Sampled>();

/** Cached sampling of an (immutable) curve. */
export function sampled(c: Curve): Sampled {
  let sm = SAMPLED_CACHE.get(c);
  if (!sm) {
    sm = sampleCurve(c);
    SAMPLED_CACHE.set(c, sm);
  }
  return sm;
}
