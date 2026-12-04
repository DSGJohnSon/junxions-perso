/**
 * Snapping for the road tool. Given the cursor and what is being drawn, returns
 * the quantized point to use, what it attaches to, and the guides to show.
 *
 * Priorities: existing nodes, then any point along a road (refined to the
 * perpendicular foot or an angle step), then direction steps from the point we
 * draw from (continuation tangent first, then 15-degree steps relative to the
 * road we start from and to the world axes), then parallel guides at standard
 * offsets from nearby roads. `noAngle` (Alt) keeps only node and road attachment.
 */

import { closestPoint, offsetCurve, polylineCrossings, sampled, tangentAt } from './curve';
import { incidentEdges, directionFrom, type Anchor, type Layout, type LayoutEdge } from './layout';
import { halfWidth, roadType, type RoadTypeId } from './road-types';
import {
  addScaled,
  cross,
  distance,
  dot,
  normalize,
  normalOf,
  qv,
  rotate,
  STEP15,
  sub,
  type Vec2,
} from './v';

export type SnapHintKey =
  'node' | 'road' | 'continue' | 'perp' | 'angle' | 'turn' | 'parallel' | 'free';

export interface SnapHint {
  readonly key: SnapHintKey;
  /** Degrees for angle/turn hints, gap in metres for parallel hints. */
  readonly value?: number;
}

export type Guide =
  | { readonly kind: 'line'; readonly a: Vec2; readonly b: Vec2 }
  | { readonly kind: 'poly'; readonly pts: readonly Vec2[] }
  | { readonly kind: 'ring'; readonly p: Vec2; readonly r: number };

/** A point drawn on a parallel guide: edge and signed centre-to-centre offset. */
export interface ParallelRef {
  readonly edgeId: number;
  readonly offset: number;
  readonly t: number;
}

export interface SnapResult {
  readonly p: Vec2;
  readonly anchor: Anchor;
  readonly guides: Guide[];
  readonly hint: SnapHint;
  readonly parallel: ParallelRef | null;
}

/** A reference direction for angle snapping. */
export interface RefDir {
  readonly dir: Vec2;
  /** 'continue' = tangent continuation (strongest), 'road' = road we start from. */
  readonly kind: 'continue' | 'road';
}

export interface DrawFrom {
  readonly p: Vec2;
  readonly refDirs: readonly RefDir[];
  /** Continuous-curve mode: the chord is snapped in half steps so the turn is a multiple of 15. */
  readonly arcTangent?: Vec2;
  readonly parallel?: ParallelRef | null;
}

export interface SnapContext {
  readonly layout: Layout;
  readonly type: RoadTypeId;
  /** Snap radius in metres (a constant number of pixels on screen). */
  readonly radius: number;
  readonly noAngle: boolean;
  /** Whether the point may attach to nodes and roads (false for control points). */
  readonly attach: boolean;
  readonly from: DrawFrom | null;
}

/** Parallel guide gaps between road edges, metres. */
export const PARALLEL_GAPS = [1, 4, 10] as const;
/** A point on a road this close to one of its nodes snaps to the node. */
const NODE_PULL = 5;
const GUIDE_EXTRA = 40;

/** Half-step rotations (7.5 degrees) used by continuous curves. */
const HALF15: readonly Vec2[] = (() => {
  const c15 = (STEP15[1] as Vec2).x;
  const c = Math.sqrt((1 + c15) / 2);
  const s = Math.sqrt((1 - c15) / 2);
  const out: Vec2[] = [];
  let cur: Vec2 = { x: 1, y: 0 };
  for (let k = 0; k < 48; k++) {
    out.push(cur);
    cur = normalize(rotate(cur, { x: c, y: s }));
  }
  return out;
})();

export function snapPoint(ctx: SnapContext, cursor: Vec2): SnapResult {
  const { layout, radius } = ctx;
  const newHalf = halfWidth(roadType(ctx.type));

  if (ctx.attach) {
    // 1. Nodes.
    let bestNode: { id: number; p: Vec2; d: number } | null = null;
    for (const n of layout.nodes.values()) {
      const inc = incidentEdges(layout, n.id);
      if (inc.length === 0) continue;
      let reach = radius;
      for (const e of inc) reach = Math.max(reach, halfWidth(roadType(e.type)) * 0.8);
      const d = distance(n.p, cursor);
      if (d <= reach && (!bestNode || d < bestNode.d)) bestNode = { id: n.id, p: n.p, d };
    }
    if (bestNode) {
      return {
        p: bestNode.p,
        anchor: { kind: 'node', id: bestNode.id },
        guides: [{ kind: 'ring', p: bestNode.p, r: 1.6 }],
        hint: { key: 'node' },
        parallel: null,
      };
    }

    // 2. Any point along a road.
    let bestEdge: { e: LayoutEdge; t: number; p: Vec2; d: number } | null = null;
    for (const e of layout.edges.values()) {
      const pr = closestPoint(e.curve, cursor);
      const reach = halfWidth(roadType(e.type)) + radius * 0.4;
      if (pr.dist <= reach && (!bestEdge || pr.dist < bestEdge.d)) {
        bestEdge = { e, t: pr.t, p: pr.point, d: pr.dist };
      }
    }
    if (bestEdge) return snapOnEdge(ctx, bestEdge.e, bestEdge.t, bestEdge.p);
  }

  // 3. Direction steps from the point we draw from.
  const from = ctx.from;
  if (from && !ctx.noAngle) {
    // Same parallel guide as the start: stay on it (parallel copy of the road).
    if (from.parallel) {
      const onGuide = parallelAt(ctx, cursor, newHalf, from.parallel);
      if (onGuide) return onGuide;
    }
    const dirSnap = snapDirection(ctx, from, cursor);
    if (dirSnap) return dirSnap;
  }

  // 4. Parallel guides.
  if (!ctx.noAngle) {
    const par = parallelAt(ctx, cursor, newHalf, null);
    if (par) return par;
  }

  return {
    p: qv(cursor),
    anchor: { kind: 'free' },
    guides: [],
    hint: { key: 'free' },
    parallel: null,
  };
}

/** Attachment on an edge, refined to the perpendicular foot or an angle step. */
function snapOnEdge(ctx: SnapContext, e: LayoutEdge, t: number, p: Vec2): SnapResult {
  const { layout, radius } = ctx;
  const pa = (layout.nodes.get(e.a) as { p: Vec2 }).p;
  const pb = (layout.nodes.get(e.b) as { p: Vec2 }).p;
  const toNode = (id: number, np: Vec2): SnapResult => ({
    p: np,
    anchor: { kind: 'node', id },
    guides: [{ kind: 'ring', p: np, r: 1.6 }],
    hint: { key: 'node' },
    parallel: null,
  });
  if (distance(p, pa) < NODE_PULL) return toNode(e.a, pa);
  if (distance(p, pb) < NODE_PULL) return toNode(e.b, pb);

  let best = { t, p, hint: { key: 'road' } as SnapHint, guides: [] as Guide[] };
  const from = ctx.from;
  if (from && !ctx.noAngle) {
    const tol = radius * 1.6;
    let bestD = tol;
    // Perpendicular foot from the point we draw from.
    const foot = closestPoint(e.curve, from.p);
    const tan = tangentAt(e.curve, foot.t);
    const fromDir = sub(foot.point, from.p);
    const isPerp = Math.abs(dot(normalize(fromDir), tan)) < 0.02;
    if (isPerp && distance(foot.point, p) < bestD && foot.t > 0 && foot.t < 1) {
      bestD = distance(foot.point, p);
      best = {
        t: foot.t,
        p: foot.point,
        hint: { key: 'perp' },
        guides: [{ kind: 'line', a: from.p, b: foot.point }],
      };
    }
    if (best.hint.key !== 'perp') {
      // Angle steps: intersect each candidate ray with the road.
      const sm = sampled(e.curve);
      for (const c of candidateDirs(from)) {
        const far = addScaled(from.p, c.dir, 2000);
        for (const h of polylineCrossings([from.p, far], sm.pts)) {
          const d = distance(h.point, p);
          if (d >= bestD) continue;
          bestD = d;
          const t0 = sm.ts[h.j] as number;
          const tt = t0 + ((sm.ts[h.j + 1] as number) - t0) * h.fj;
          best = {
            t: tt,
            p: h.point,
            hint: c.hint,
            guides: [{ kind: 'line', a: from.p, b: h.point }],
          };
        }
      }
    }
  }
  const q = qv(best.p);
  if (distance(q, pa) < NODE_PULL) return toNode(e.a, pa);
  if (distance(q, pb) < NODE_PULL) return toNode(e.b, pb);
  return {
    p: q,
    anchor: { kind: 'edge', id: e.id, t: best.t },
    guides: [...best.guides, { kind: 'ring', p: q, r: 1.2 }],
    hint: best.hint,
    parallel: null,
  };
}

interface Candidate {
  readonly dir: Vec2;
  /** Larger weight = stronger magnet. */
  readonly weight: number;
  readonly hint: SnapHint;
}

/** Candidate directions from a point we draw from, strongest first. */
function candidateDirs(from: DrawFrom): Candidate[] {
  const out: Candidate[] = [];
  if (from.arcTangent) {
    // Continuous curve: chord at k * 7.5 degrees gives a turn of k * 15 degrees.
    for (let k = -11; k <= 11; k++) {
      const r = HALF15[(k + 48) % 48] as Vec2;
      out.push({
        dir: rotate(from.arcTangent, r),
        weight: k === 0 ? 1.6 : 1,
        hint: k === 0 ? { key: 'continue' } : { key: 'turn', value: Math.abs(k) * 15 },
      });
    }
    return out;
  }
  for (const ref of from.refDirs) {
    if (ref.kind === 'continue') {
      out.push({ dir: ref.dir, weight: 1.8, hint: { key: 'continue' } });
    }
    for (let k = 1; k < 24; k++) {
      const dir = rotate(ref.dir, STEP15[k] as Vec2);
      const deg = k <= 12 ? k * 15 : (24 - k) * 15;
      // Along the road we start from would overlap it: only real branches.
      if (ref.kind === 'road' && (deg < 30 || deg > 150)) continue;
      const perp = deg === 90;
      out.push({
        dir,
        weight: perp ? 1.4 : 1,
        hint: perp ? { key: 'perp' } : { key: 'angle', value: deg },
      });
    }
  }
  for (let k = 0; k < 24; k++) {
    out.push({
      dir: STEP15[k] as Vec2,
      weight: k % 6 === 0 ? 0.9 : 0.7,
      hint: { key: 'angle', value: 0 },
    });
  }
  return out;
}

function snapDirection(ctx: SnapContext, from: DrawFrom, cursor: Vec2): SnapResult | null {
  const rel = sub(cursor, from.p);
  const dist = Math.sqrt(dot(rel, rel));
  if (dist < 1) return null;
  let best: { c: Candidate; along: number; score: number } | null = null;
  for (const c of candidateDirs(from)) {
    const along = dot(rel, c.dir);
    if (along <= 0.5) continue;
    const lateral = Math.abs(cross(c.dir, rel));
    // Magnet in screen space, capped to about 6 degrees so far points stay free.
    const tol = Math.min(ctx.radius * c.weight, along * 0.1 * c.weight);
    if (lateral > tol) continue;
    const score = lateral / c.weight;
    if (!best || score < best.score) best = { c, along, score };
  }
  if (!best) return null;
  // Whole-metre length along the snapped direction.
  const along = Math.max(1, Math.round(best.along));
  const p = qv(addScaled(from.p, best.c.dir, along));
  const hint =
    best.c.hint.key === 'angle' && best.c.hint.value === 0
      ? worldAngleHint(best.c.dir)
      : best.c.hint;
  return {
    p,
    anchor: { kind: 'free' },
    guides: [{ kind: 'line', a: from.p, b: addScaled(from.p, best.c.dir, along + GUIDE_EXTRA) }],
    hint,
    parallel: null,
  };
}

/** Hint for a world-axis step: angle from east, counter-clockwise on screen. */
function worldAngleHint(dir: Vec2): SnapHint {
  let bestK = 0;
  let bestDot = -2;
  for (let k = 0; k < 24; k++) {
    const d = dot(dir, STEP15[k] as Vec2);
    if (d > bestDot) {
      bestDot = d;
      bestK = k;
    }
  }
  // World y points south: screen angles run the other way.
  const deg = ((24 - bestK) % 24) * 15;
  return { key: 'angle', value: deg > 180 ? 360 - deg : deg };
}

/**
 * Parallel guides: lines at standard offsets from nearby roads, measured so the
 * gap between the asphalt edges is one of PARALLEL_GAPS.
 */
function parallelAt(
  ctx: SnapContext,
  cursor: Vec2,
  newHalf: number,
  only: ParallelRef | null,
): SnapResult | null {
  let best: { e: LayoutEdge; offset: number; t: number; p: Vec2; err: number; gap: number } | null =
    null;
  for (const e of ctx.layout.edges.values()) {
    if (only && e.id !== only.edgeId) continue;
    const pr = closestPoint(e.curve, cursor);
    if (pr.t <= 0 || pr.t >= 1) continue;
    const half = halfWidth(roadType(e.type));
    const nrm = normalOf(tangentAt(e.curve, pr.t));
    const lateral = dot(sub(cursor, pr.point), nrm);
    const sign = lateral >= 0 ? 1 : -1;
    for (const gap of PARALLEL_GAPS) {
      const offset = sign * (half + newHalf + gap);
      if (only && Math.abs(offset - only.offset) > 0.01) continue;
      const err = Math.abs(lateral - offset);
      const tol = only ? ctx.radius * 1.4 : ctx.radius * 0.8;
      if (err > tol || (best && err >= best.err)) continue;
      best = { e, offset, t: pr.t, p: addScaled(pr.point, nrm, offset), err, gap };
    }
  }
  if (!best) return null;
  const guide = sampled(offsetCurve(best.e.curve, best.offset)).pts;
  return {
    p: qv(best.p),
    anchor: { kind: 'free' },
    guides: [{ kind: 'poly', pts: guide }],
    hint: { key: 'parallel', value: best.gap },
    parallel: { edgeId: best.e.id, offset: best.offset, t: best.t },
  };
}

/** Reference directions for drawing from an anchor (continuation and road tangents). */
export function refDirsAt(layout: Layout, anchor: Anchor): RefDir[] {
  if (anchor.kind === 'node') {
    const inc = incidentEdges(layout, anchor.id);
    if (inc.length === 1) {
      const d = directionFrom(inc[0] as LayoutEdge, anchor.id);
      return [{ dir: { x: -d.x, y: -d.y }, kind: 'continue' }];
    }
    return inc.map((e) => ({ dir: directionFrom(e, anchor.id), kind: 'road' as const }));
  }
  if (anchor.kind === 'edge') {
    const e = layout.edges.get(anchor.id);
    if (e) return [{ dir: tangentAt(e.curve, anchor.t), kind: 'road' }];
  }
  return [];
}
