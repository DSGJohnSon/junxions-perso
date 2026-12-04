/**
 * Junction geometry: trims every road back from its nodes and builds, at each
 * node, the asphalt polygon joining the road mouths with rounded curb returns.
 *
 * Method (per node, arms sorted counter-clockwise by pseudo-angle):
 * 1. for each pair of neighbouring arms, intersect the facing road edges; the
 *    arms must be trimmed past that point by the curb-return tangent length
 *    r * cot(gap / 2), computed as r * (1 + cos) / sin (no trig);
 * 2. each arm is trimmed by the largest requirement of its two sides;
 * 3. the outline walks the mouths (right edge point, left edge point) and joins
 *    neighbouring mouths by a quadratic Bézier whose control point is where the
 *    two edge tangents meet: tangent to both roads, so corners are smooth for
 *    any angle and any mix of widths. Parallel edges are joined by a straight line.
 */

import { frameAt, polylineCrossings, sampled, type Sampled } from './curve';
import { directionFrom, type Layout, type LayoutEdge } from './layout';
import { halfWidth, LANE_WIDTH, roadType, type RoadType } from './road-types';
import {
  addScaled,
  cross,
  distance,
  dot,
  lineIntersection,
  normalOf,
  pseudoAngle,
  type Vec2,
} from './v';

export interface EdgeGeom {
  readonly edge: LayoutEdge;
  readonly type: RoadType;
  readonly sampled: Sampled;
  readonly half: number;
  /** Arc length trimmed at node a and at node b. */
  readonly trimA: number;
  readonly trimB: number;
}

/** A road mouth at a node: where the road ribbon meets the junction surface. */
export interface Arm {
  readonly nodeId: number;
  readonly edgeId: number;
  /** True when the edge starts at this node. */
  readonly atA: boolean;
  /** Distance from the node along the road. */
  readonly trim: number;
  /** Centre of the mouth. */
  readonly center: Vec2;
  /** Unit direction pointing away from the node, along the road. */
  readonly out: Vec2;
  readonly type: RoadType;
}

export interface GiveWay {
  readonly a: Vec2;
  readonly b: Vec2;
  /** Unit direction of travel towards the junction. */
  readonly travel: Vec2;
}

export interface JunctionGeom {
  readonly nodeId: number;
  /** Counter-clockwise outline (math orientation). */
  readonly outline: Vec2[];
  readonly degree: number;
}

export interface NetworkGeom {
  readonly edges: Map<number, EdgeGeom>;
  readonly junctions: JunctionGeom[];
  /** Arms keyed by `${nodeId}:${edgeId}`. */
  readonly arms: Map<string, Arm>;
  readonly giveWays: GiveWay[];
}

interface ArmFrame {
  readonly p: Vec2;
  readonly out: Vec2;
  readonly s: number;
}

interface ArmWork {
  readonly eg: EdgeGeomWork;
  readonly atA: boolean;
  readonly dir: Vec2;
  readonly angle: number;
  trim: number;
}

interface EdgeGeomWork {
  edge: LayoutEdge;
  type: RoadType;
  sampled: Sampled;
  half: number;
  trimA: number;
  trimB: number;
}

/** How far along an arm the facing-edge intersection is searched. */
const ARM_SEARCH = 90;
/** Upper bound on curb-return tangent length, as a multiple of the radius. */
const MAX_TANGENT_FACTOR = 2.6;

/** Frame of an arm at distance s from its node (outward tangent). */
function armFrame(eg: EdgeGeomWork, atA: boolean, s: number): ArmFrame {
  const L = eg.sampled.length;
  const f = frameAt(eg.sampled, atA ? s : L - s);
  return { p: f.p, out: atA ? f.tan : { x: -f.tan.x, y: -f.tan.y }, s };
}

/** Points of one edge of an arm (side +1 = left/ccw, -1 = right/cw), from the node outwards. */
function armEdgePolyline(
  eg: EdgeGeomWork,
  atA: boolean,
  side: number,
): { pts: Vec2[]; s: number[] } {
  const L = eg.sampled.length;
  const max = Math.min(L, ARM_SEARCH);
  const ss: number[] = [0];
  const n = eg.sampled.pts.length;
  for (let k = 1; k < n - 1; k++) {
    const sk = atA ? (eg.sampled.s[k] as number) : L - (eg.sampled.s[n - 1 - k] as number);
    if (sk > 0 && sk < max) ss.push(sk);
  }
  ss.push(max);
  const pts = ss.map((s) => {
    const f = armFrame(eg, atA, s);
    return addScaled(f.p, normalOf(f.out), side * eg.half);
  });
  return { pts, s: ss };
}

function edgePoint(eg: EdgeGeomWork, atA: boolean, s: number, side: number): ArmFrame {
  const f = armFrame(eg, atA, s);
  return { p: addScaled(f.p, normalOf(f.out), side * eg.half), out: f.out, s };
}

export function computeNetworkGeom(layout: Layout): NetworkGeom {
  const work = new Map<number, EdgeGeomWork>();
  const byNode = new Map<number, ArmWork[]>();
  const edgeIds = [...layout.edges.keys()].sort((x, y) => x - y);
  for (const id of edgeIds) {
    const edge = layout.edges.get(id) as LayoutEdge;
    const type = roadType(edge.type);
    const eg: EdgeGeomWork = {
      edge,
      type,
      sampled: sampled(edge.curve),
      half: halfWidth(type),
      trimA: 0,
      trimB: 0,
    };
    work.set(id, eg);
    if (edge.a === edge.b) continue;
    for (const atA of [true, false]) {
      const nodeId = atA ? edge.a : edge.b;
      const dir = directionFrom(edge, nodeId);
      const list = byNode.get(nodeId) ?? [];
      list.push({ eg, atA, dir, angle: pseudoAngle(dir), trim: 0 });
      byNode.set(nodeId, list);
    }
  }

  const junctions: JunctionGeom[] = [];
  const arms = new Map<string, Arm>();
  const giveWays: GiveWay[] = [];
  const nodeIds = [...byNode.keys()].sort((x, y) => x - y);

  // Pass 1: trims.
  for (const nodeId of nodeIds) {
    const list = byNode.get(nodeId) as ArmWork[];
    list.sort((x, y) => x.angle - y.angle || x.eg.edge.id - y.eg.edge.id);
    const n = list.length;
    if (n < 2) continue;
    const need = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ai = list[i] as ArmWork;
      const aj = list[j] as ArmWork;
      const sinGap = cross(ai.dir, aj.dir);
      const cosGap = dot(ai.dir, aj.dir);
      // Only "inner" corners (gap < 180 degrees) constrain the trims.
      if (!(sinGap > 1e-6)) continue;
      const left = armEdgePolyline(ai.eg, ai.atA, +1);
      const right = armEdgePolyline(aj.eg, aj.atA, -1);
      let si = -1;
      let sj = -1;
      let bestK = Infinity;
      for (const h of polylineCrossings(left.pts, right.pts)) {
        const k = h.i + h.fi;
        if (k >= bestK) continue;
        bestK = k;
        si =
          (left.s[h.i] as number) + ((left.s[h.i + 1] as number) - (left.s[h.i] as number)) * h.fi;
        sj =
          (right.s[h.j] as number) +
          ((right.s[h.j + 1] as number) - (right.s[h.j] as number)) * h.fj;
      }
      if (si < 0) {
        // Edges diverge inside the search window: fall back to their tangents at the node.
        const hit = lineIntersection(left.pts[0] as Vec2, ai.dir, right.pts[0] as Vec2, aj.dir);
        if (!hit || hit.s < 0 || hit.u < 0) continue;
        si = Math.min(hit.s, ARM_SEARCH);
        sj = Math.min(hit.u, ARM_SEARCH);
      }
      const r = (ai.eg.type.cornerRadius + aj.eg.type.cornerRadius) / 2;
      const tangent = Math.min(MAX_TANGENT_FACTOR * r, (r * (1 + cosGap)) / sinGap);
      need[i] = Math.max(need[i] as number, si + tangent);
      need[j] = Math.max(need[j] as number, sj + tangent);
    }
    let minTrim = n >= 3 ? 1.5 : 0;
    if (n === 2) {
      const h0 = (list[0] as ArmWork).eg.half;
      const h1 = (list[1] as ArmWork).eg.half;
      if (Math.abs(h0 - h1) > 0.01) minTrim = 1 + 2 * Math.abs(h0 - h1);
    }
    for (let i = 0; i < n; i++) {
      const arm = list[i] as ArmWork;
      arm.trim = Math.max(minTrim, need[i] as number);
      if (arm.atA) arm.eg.trimA = arm.trim;
      else arm.eg.trimB = arm.trim;
    }
  }

  // Pass 2: keep at least a short ribbon on every edge.
  for (const eg of work.values()) {
    const L = eg.sampled.length;
    const budget = Math.max(0, L - 0.4);
    const sum = eg.trimA + eg.trimB;
    if (sum > budget && sum > 0) {
      const k = budget / sum;
      eg.trimA *= k;
      eg.trimB *= k;
    }
  }
  for (const list of byNode.values()) {
    for (const arm of list) arm.trim = arm.atA ? arm.eg.trimA : arm.eg.trimB;
  }

  // Pass 3: outlines, arms and give-way lines.
  for (const nodeId of nodeIds) {
    const list = byNode.get(nodeId) as ArmWork[];
    const n = list.length;
    for (const arm of list) {
      const f = armFrame(arm.eg, arm.atA, arm.trim);
      arms.set(`${nodeId}:${arm.eg.edge.id}`, {
        nodeId,
        edgeId: arm.eg.edge.id,
        atA: arm.atA,
        trim: arm.trim,
        center: f.p,
        out: f.out,
        type: arm.eg.type,
      });
    }
    if (n < 2) continue;
    const outline: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const ai = list[i] as ArmWork;
      const aj = list[(i + 1) % n] as ArmWork;
      const R = edgePoint(ai.eg, ai.atA, ai.trim, -1);
      const Lp = edgePoint(ai.eg, ai.atA, ai.trim, +1);
      outline.push(R.p, Lp.p);
      const Rn = edgePoint(aj.eg, aj.atA, aj.trim, -1);
      appendCorner(outline, Lp, Rn);
    }
    if (polygonArea(outline) > 0.05) junctions.push({ nodeId, outline, degree: n });

    if (n >= 3) addGiveWays(list, giveWays);
  }

  const edges = new Map<number, EdgeGeom>();
  for (const [id, eg] of work) edges.set(id, eg);
  return { edges, junctions, arms, giveWays };
}

/**
 * Corner from the left edge of one mouth to the right edge of the next: a
 * quadratic Bézier with its control point where the two edge tangents meet.
 */
function appendCorner(out: Vec2[], from: ArmFrame, to: ArmFrame): void {
  const chord = distance(from.p, to.p);
  if (chord < 0.05) return;
  const hit = lineIntersection(from.p, { x: -from.out.x, y: -from.out.y }, to.p, {
    x: -to.out.x,
    y: -to.out.y,
  });
  if (!hit || hit.s <= 0 || hit.u <= 0 || hit.s > 3 * chord || hit.u > 3 * chord) {
    out.push(to.p);
    return;
  }
  const c = hit.point;
  const len = hit.s + hit.u;
  const steps = Math.max(4, Math.min(28, Math.ceil(len / 0.8)));
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const u = 1 - t;
    out.push({
      x: u * u * from.p.x + 2 * u * t * c.x + t * t * to.p.x,
      y: u * u * from.p.y + 2 * u * t * c.y + t * t * to.p.y,
    });
  }
}

function polygonArea(pts: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i] as Vec2;
    const r = pts[(i + 1) % pts.length] as Vec2;
    a += p.x * r.y - r.x * p.y;
  }
  return a / 2;
}

/**
 * Give-way lines on the entry lanes of the minor roads. Automatic hierarchy
 * (design note 0001, Q4): the two arms of highest rank have right of way; when
 * more than two arms share the highest rank, every entry gives way.
 */
function addGiveWays(list: readonly ArmWork[], out: GiveWay[]): void {
  let top = 0;
  for (const a of list) top = Math.max(top, a.eg.type.rank);
  const tops = list.filter((a) => a.eg.type.rank === top);
  // The main road: the two top-rank arms, or among more, the straightest pair.
  const main = new Set<ArmWork>();
  if (tops.length <= 2) for (const a of tops) main.add(a);
  else {
    let best = -0.85;
    let pair: [ArmWork, ArmWork] | null = null;
    for (let i = 0; i < tops.length; i++) {
      for (let j = i + 1; j < tops.length; j++) {
        const a = tops[i] as ArmWork;
        const b = tops[j] as ArmWork;
        const d = dot(a.dir, b.dir);
        if (d < best) {
          best = d;
          pair = [a, b];
        }
      }
    }
    // A crossroads of equal roads has two straight pairs: nobody has priority.
    if (pair && !(tops.length >= 4 && hasSecondStraightPair(tops, pair))) {
      main.add(pair[0]);
      main.add(pair[1]);
    }
  }
  for (const arm of list) {
    const t = arm.eg.type;
    if (main.has(arm)) continue;
    // Entry lanes: forward lanes when the edge ends here, backward lanes otherwise.
    const entering = arm.atA ? t.lanesBwd : t.lanesFwd;
    if (entering === 0) continue;
    const f = armFrame(arm.eg, arm.atA, arm.trim + 0.5);
    const nrm = normalOf(f.out);
    // Entry lanes lie on the right-hand side of the arm (-normal), past the median.
    const inner = t.lanesBwd === 0 ? arm.eg.half - t.shoulder : t.median / 2;
    const outer = inner - entering * LANE_WIDTH;
    const sideIn = t.lanesBwd === 0 ? inner : -inner;
    const sideOut = t.lanesBwd === 0 ? outer : -inner - entering * LANE_WIDTH;
    out.push({
      a: addScaled(f.p, nrm, sideIn),
      b: addScaled(f.p, nrm, sideOut),
      travel: { x: -f.out.x, y: -f.out.y },
    });
  }
}

/** Arm lookup helper. */
export function armKey(nodeId: number, edgeId: number): string {
  return `${nodeId}:${edgeId}`;
}

function hasSecondStraightPair(arms: readonly ArmWork[], pair: [ArmWork, ArmWork]): boolean {
  const rest = arms.filter((a) => a !== pair[0] && a !== pair[1]);
  for (let i = 0; i < rest.length; i++) {
    for (let j = i + 1; j < rest.length; j++) {
      if (dot((rest[i] as ArmWork).dir, (rest[j] as ArmWork).dir) < -0.85) return true;
    }
  }
  return false;
}
