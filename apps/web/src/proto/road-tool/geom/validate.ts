/**
 * Construction guard rails (design note 0001, Q4): the preview turns red and the
 * click is refused when a new road makes an angle under 30 degrees with another
 * road at a node, puts two junctions closer than 16 m, or gives a node more than
 * five branches. Curves tighter than the road can follow are refused too, and so
 * is any at-grade junction on an expressway (PO decision, Q4): only one-way
 * carriageways may split (exit) or merge (entry), which is how interchanges start.
 * Finally, a road may not overlap another one without meeting it at a node.
 */

import { closestPoint, frameAt, minRadius, sampled, sampleCurve, type Curve } from './curve';
import { directionFrom, incidentEdges, type AddResult, type LayoutEdge } from './layout';
import { halfWidth, roadType, type RoadTypeId } from './road-types';
import { COS30, distance, dot, pseudoAngle, type Vec2 } from './v';

export type BuildError =
  'angle' | 'too-close' | 'too-many' | 'tight-curve' | 'too-short' | 'expressway' | 'overlap';

export const MIN_JUNCTION_GAP = 16;
export const MAX_BRANCHES = 5;
export const MIN_ROAD_LENGTH = 4;

export interface Violation {
  readonly code: BuildError;
  readonly at: Vec2;
}

/** Checks a curve before it is added. */
export function validateCurve(curve: Curve, type: RoadTypeId): Violation | null {
  const sm = sampleCurve(curve);
  const mid = sm.pts[sm.pts.length >> 1] as Vec2;
  if (sm.length < MIN_ROAD_LENGTH) return { code: 'too-short', at: mid };
  if (minRadius(curve) < halfWidth(roadType(type)) + 3) return { code: 'tight-curve', at: mid };
  return null;
}

/** Checks the layout produced by addRoad around the nodes the new road touched. */
export function validateAdd(result: AddResult): Violation | null {
  const { layout, touchedNodes } = result;
  const junctionNodes: number[] = [];
  for (const n of layout.nodes.keys())
    if (incidentEdges(layout, n).length >= 3) junctionNodes.push(n);
  const touched = [...touchedNodes].sort((x, y) => x - y);
  for (const id of touched) {
    const node = layout.nodes.get(id);
    if (!node) continue;
    const inc = incidentEdges(layout, id);
    if (inc.length > MAX_BRANCHES) return { code: 'too-many', at: node.p };
    if (inc.length >= 3 && !expresswayOk(inc, id)) return { code: 'expressway', at: node.p };
    if (inc.length >= 2) {
      const dirs = inc
        .map((e) => directionFrom(e, id))
        .sort((x, y) => pseudoAngle(x) - pseudoAngle(y));
      for (let i = 0; i < dirs.length; i++) {
        const a = dirs[i] as Vec2;
        const b = dirs[(i + 1) % dirs.length] as Vec2;
        if (dot(a, b) > COS30) return { code: 'angle', at: node.p };
      }
    }
    if (inc.length >= 3) {
      for (const other of junctionNodes) {
        if (other === id) continue;
        const op = layout.nodes.get(other)?.p;
        if (op && distance(op, node.p) < MIN_JUNCTION_GAP) return { code: 'too-close', at: node.p };
      }
    }
  }
  return findOverlap(result);
}

/** Spacing of the points checked along a new road for overlaps, metres. */
const OVERLAP_STEP = 2;

/** A new road whose asphalt runs over another road away from any shared node. */
function findOverlap(result: AddResult): Violation | null {
  const { layout, newEdges } = result;
  const ids = [...newEdges].sort((x, y) => x - y);
  for (const id of ids) {
    const n = layout.edges.get(id);
    if (!n) continue;
    const hn = halfWidth(roadType(n.type));
    const sm = sampled(n.curve);
    for (const e of layout.edges.values()) {
      if (e.id === id) continue;
      const he = halfWidth(roadType(e.type));
      const shared = [e.a, e.b].filter((x) => x === n.a || x === n.b);
      const sharedPts = shared.map((x) => (layout.nodes.get(x) as { p: Vec2 }).p);
      // Near a shared node the roads overlap by design (junction surface).
      const skip = 2.2 * (hn + he) + 6;
      for (let s = 0; s <= sm.length; s += OVERLAP_STEP) {
        const p = frameAt(sm, s).p;
        if (sharedPts.some((q) => distance(p, q) < skip)) continue;
        if (closestPoint(e.curve, p).dist < hn + he - 0.3) return { code: 'overlap', at: p };
      }
    }
  }
  return null;
}

/**
 * Expressways (Voie rapide, fast one-ways) have no at-grade junction. A node
 * touching one is allowed only as a pure split or merge of one-way roads.
 */
function expresswayOk(inc: readonly LayoutEdge[], nodeId: number): boolean {
  const fast = inc.some((e) => e.type.kind === 'rapide' || e.type.kind === 'oneway-fast');
  if (!fast) return true;
  if (inc.length !== 3) return false;
  if (!inc.every((e) => e.type.kind === 'oneway' || e.type.kind === 'oneway-fast')) return false;
  const arriving = inc.filter((e) => e.b === nodeId).length;
  return arriving === 1 || arriving === 2;
}
