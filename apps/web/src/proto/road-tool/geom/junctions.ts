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
  /**
   * Stretches where an edge line is interrupted because a branch leaves the road
   * there (side +1 = +normal of the curve tangent), in arc length along the edge.
   */
  readonly edgeLineGaps: readonly { side: number; from: number; to: number }[];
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
  /** Main road going straight through a merge or diverge: its ribbon is not cut. */
  through: boolean;
}

interface EdgeGeomWork {
  edge: LayoutEdge;
  type: RoadType;
  sampled: Sampled;
  half: number;
  trimA: number;
  trimB: number;
  edgeLineGaps: { side: number; from: number; to: number }[];
}

/** Two arms this close to opposite form a straight road through the node (about 10 degrees). */
const STRAIGHT_DOT = -0.985;
/** Branches closer than 60 degrees to the main road make a merge or diverge. */
const SHALLOW_DOT = 0.5;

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
      edgeLineGaps: [],
    };
    work.set(id, eg);
    if (edge.a === edge.b) continue;
    for (const atA of [true, false]) {
      const nodeId = atA ? edge.a : edge.b;
      const dir = directionFrom(edge, nodeId);
      const list = byNode.get(nodeId) ?? [];
      list.push({ eg, atA, dir, angle: pseudoAngle(dir), trim: 0, through: false });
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
    if (n === 3) markPassThrough(list);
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
    for (const arm of list) if (!arm.through) arm.trim = arm.atA ? arm.eg.trimA : arm.eg.trimB;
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
 * Merge or diverge: a branch leaving a straight road at a shallow angle. The
 * main road keeps its ribbon and markings through the node (only its edge line
 * is interrupted along the mouth); the junction surface just fills the gore.
 * Arms keep their trims for the outline.
 */
function markPassThrough(list: readonly ArmWork[]): void {
  for (let i = 0; i < 3; i++) {
    const a = list[i] as ArmWork;
    const b = list[(i + 1) % 3] as ArmWork;
    const c = list[(i + 2) % 3] as ArmWork;
    if (dot(a.dir, b.dir) > STRAIGHT_DOT || Math.abs(a.eg.half - b.eg.half) > 0.01) continue;
    if (Math.max(dot(c.dir, a.dir), dot(c.dir, b.dir)) < SHALLOW_DOT) return;
    for (const m of [a, b]) {
      m.through = true;
      const L = m.eg.sampled.length;
      // Side of the branch relative to the arm, then in the edge's own frame.
      const armSide = cross(m.dir, c.dir) > 0 ? 1 : -1;
      const side = m.atA ? armSide : -armSide;
      const range = m.atA ? { from: 0, to: m.trim } : { from: L - m.trim, to: L };
      m.eg.edgeLineGaps.push({ side, ...range });
      if (m.atA) m.eg.trimA = 0;
      else m.eg.trimB = 0;
    }
    return;
  }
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
 * Give-way lines (PO decision, design note 0001, Q4). At-grade junctions are
 * "priorité à droite" by default, which has no marking in France. Only an
 * insertion, where two one-way flows merge into one, gets a give-way line on the
 * flow that joins at an angle. A divergence has no rule.
 */
function addGiveWays(list: readonly ArmWork[], out: GiveWay[]): void {
  if (list.length !== 3 || !list.every((a) => a.eg.type.lanesBwd === 0)) return;
  // A one-way road flows into the node when the node is its end (b).
  const incoming = list.filter((a) => !a.atA);
  const outgoing = list.filter((a) => a.atA);
  if (incoming.length !== 2 || outgoing.length !== 1) return;
  const exit = outgoing[0] as ArmWork;
  const [p, q] = incoming as [ArmWork, ArmWork];
  // The main flow is the one that goes straight on (its arm is opposite the exit).
  const merging = dot(p.dir, exit.dir) < dot(q.dir, exit.dir) ? q : p;
  const t = merging.eg.type;
  const f = armFrame(merging.eg, merging.atA, merging.trim + 0.5);
  const nrm = normalOf(f.out);
  const half = (t.lanesFwd * LANE_WIDTH) / 2;
  out.push({
    a: addScaled(f.p, nrm, half),
    b: addScaled(f.p, nrm, -half),
    travel: { x: -f.out.x, y: -f.out.y },
  });
}

/** Arm lookup helper. */
export function armKey(nodeId: number, edgeId: number): string {
  return `${nodeId}:${edgeId}`;
}
