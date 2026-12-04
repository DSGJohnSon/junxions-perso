/**
 * Road layout: a planar graph of nodes (decimetre-quantized points) and edges
 * (Bézier curves with a road type). Immutable values; every operation returns a
 * new Layout so undo/redo is a stack of snapshots.
 *
 * Junctions are implicit: any node where three or more edges meet.
 */

import {
  closestPoint,
  curveCrossings,
  endOf,
  isStraight,
  line,
  quantizeCurve,
  reverseCurve,
  sampleCurve,
  splitCurve,
  startOf,
  subCurve,
  tangentAt,
  type Curve,
} from './curve';
import { sameRoadType, type RoadTypeId } from './road-types';
import { distance, dot, normalize, qv, sub, type Vec2 } from './v';

export interface LayoutNode {
  readonly id: number;
  readonly p: Vec2;
  /** Map-edge node of a fixed entry/exit stub. */
  readonly boundary: boolean;
}

export interface LayoutEdge {
  readonly id: number;
  /** Start node: the curve starts here. One-way roads flow from a to b. */
  readonly a: number;
  readonly b: number;
  readonly curve: Curve;
  readonly type: RoadTypeId;
  /** Fixed entry/exit stubs cannot be edited or deleted. */
  readonly fixed: boolean;
}

export interface Layout {
  readonly version: 1;
  readonly nodes: ReadonlyMap<number, LayoutNode>;
  readonly edges: ReadonlyMap<number, LayoutEdge>;
  readonly nextId: number;
}

/** Where an end of a new road attaches. */
export type Anchor =
  | { readonly kind: 'free' }
  | { readonly kind: 'node'; readonly id: number }
  | { readonly kind: 'edge'; readonly id: number; readonly t: number };

export interface RoadSpec {
  readonly curve: Curve;
  readonly type: RoadTypeId;
  readonly start: Anchor;
  readonly end: Anchor;
}

export interface AddResult {
  readonly layout: Layout;
  /** Edges created for the new road (after splits at crossings). */
  readonly newEdges: ReadonlySet<number>;
  /** Nodes created or reached by the new road. */
  readonly touchedNodes: ReadonlySet<number>;
}

/** Crossings closer than this to an existing node reuse the node. */
const NODE_MERGE_DIST = 2.5;
/** Pieces shorter than this are dropped when cutting. */
const MIN_PIECE = 1;

export function emptyLayout(): Layout {
  return { version: 1, nodes: new Map(), edges: new Map(), nextId: 1 };
}

/** Mutable working copy of a layout. */
export class LayoutBuilder {
  readonly nodes: Map<number, LayoutNode>;
  readonly edges: Map<number, LayoutEdge>;
  nextId: number;

  constructor(from: Layout) {
    this.nodes = new Map(from.nodes);
    this.edges = new Map(from.edges);
    this.nextId = from.nextId;
  }

  addNode(p: Vec2, boundary = false): number {
    const id = this.nextId++;
    this.nodes.set(id, { id, p: qv(p), boundary });
    return id;
  }

  node(id: number): LayoutNode {
    const n = this.nodes.get(id);
    if (!n) throw new Error(`unknown node ${id}`);
    return n;
  }

  /** Adds an edge whose curve ends are pinned to the node positions. */
  addEdge(a: number, b: number, curve: Curve, type: RoadTypeId, fixed = false): number {
    const id = this.nextId++;
    const pts = quantizeCurve(curve).pts.slice();
    pts[0] = this.node(a).p;
    pts[pts.length - 1] = this.node(b).p;
    this.edges.set(id, { id, a, b, curve: { pts }, type, fixed });
    return id;
  }

  incident(nodeId: number): LayoutEdge[] {
    const out: LayoutEdge[] = [];
    for (const e of this.edges.values()) if (e.a === nodeId || e.b === nodeId) out.push(e);
    return out;
  }

  /** Removes nodes left without any edge (boundary nodes stay). */
  dropOrphans(candidates: Iterable<number>): void {
    for (const id of candidates) {
      const n = this.nodes.get(id);
      if (n && !n.boundary && this.incident(id).length === 0) this.nodes.delete(id);
    }
  }

  build(): Layout {
    return { version: 1, nodes: this.nodes, edges: this.edges, nextId: this.nextId };
  }
}

export function incidentEdges(layout: Layout, nodeId: number): LayoutEdge[] {
  const out: LayoutEdge[] = [];
  for (const e of layout.edges.values()) if (e.a === nodeId || e.b === nodeId) out.push(e);
  return out;
}

export function degree(layout: Layout, nodeId: number): number {
  return incidentEdges(layout, nodeId).length;
}

/** Unit direction leaving `nodeId` into edge `e`. */
export function directionFrom(e: LayoutEdge, nodeId: number): Vec2 {
  if (e.a === nodeId) return tangentAt(e.curve, 0);
  const d = tangentAt(e.curve, 1);
  return { x: -d.x, y: -d.y };
}

/**
 * Direction a road drawn from a dead end should take to continue the existing
 * road smoothly; null when the node is not a dead end.
 */
export function continuationAt(layout: Layout, nodeId: number): Vec2 | null {
  const inc = incidentEdges(layout, nodeId);
  if (inc.length !== 1) return null;
  const d = directionFrom(inc[0] as LayoutEdge, nodeId);
  return { x: -d.x, y: -d.y };
}

// ---------------------------------------------------------------------------
// Adding a road

type NodeRef = { readonly existing: number } | { readonly pending: number };

interface Pending {
  readonly p: Vec2;
  id?: number;
}

/**
 * Adds a road, splitting existing roads where the new one starts, ends or crosses
 * them (same level: every crossing becomes a junction).
 */
export function addRoad(layout: Layout, spec: RoadSpec): AddResult {
  const b = new LayoutBuilder(layout);
  const pending: Pending[] = [];
  const edgeSplits = new Map<number, { t: number; ref: NodeRef }[]>();
  const newSplits: { t: number; ref: NodeRef }[] = [];
  const curve = spec.curve;
  const p0 = startOf(curve);
  const p1 = endOf(curve);

  const pendingAt = (p: Vec2): NodeRef => {
    const q = qv(p);
    const i = pending.findIndex((x) => distance(x.p, q) < 0.05);
    if (i >= 0) return { pending: i };
    pending.push({ p: q });
    return { pending: pending.length - 1 };
  };

  /** Requests a split of edge e at t; reuses end nodes and nearby requests. */
  const splitRequest = (e: LayoutEdge, t: number, point: Vec2): NodeRef => {
    const pa = b.node(e.a).p;
    const pb = b.node(e.b).p;
    if (distance(point, pa) < NODE_MERGE_DIST) return { existing: e.a };
    if (distance(point, pb) < NODE_MERGE_DIST) return { existing: e.b };
    const list = edgeSplits.get(e.id) ?? [];
    for (const r of list) {
      if ('pending' in r.ref && distance((pending[r.ref.pending] as Pending).p, point) < 1) {
        return r.ref;
      }
    }
    const ref = pendingAt(point);
    list.push({ t, ref });
    edgeSplits.set(e.id, list);
    return ref;
  };

  const anchorRef = (anchor: Anchor, p: Vec2): NodeRef => {
    if (anchor.kind === 'node') return { existing: anchor.id };
    if (anchor.kind === 'edge') {
      const e = layout.edges.get(anchor.id);
      if (e) return splitRequest(e, anchor.t, p);
    }
    return pendingAt(p);
  };

  newSplits.push({ t: 0, ref: anchorRef(spec.start, p0) });
  newSplits.push({ t: 1, ref: anchorRef(spec.end, p1) });

  // Crossings with every existing road (sorted ids: deterministic order).
  const sNew = sampleCurve(curve);
  const ids = [...layout.edges.keys()].sort((x, y) => x - y);
  for (const id of ids) {
    const e = layout.edges.get(id) as LayoutEdge;
    for (const c of curveCrossings(curve, e.curve, sNew)) {
      if (distance(c.point, p0) < 1.5 || distance(c.point, p1) < 1.5) continue;
      const ref = splitRequest(e, c.tb, c.point);
      newSplits.push({ t: c.ta, ref });
    }
  }

  const resolve = (ref: NodeRef): number => {
    if ('existing' in ref) return ref.existing;
    const pend = pending[ref.pending] as Pending;
    if (pend.id === undefined) pend.id = b.addNode(pend.p);
    return pend.id;
  };

  const touched = new Set<number>();

  // Split existing edges.
  const splitIds = [...edgeSplits.keys()].sort((x, y) => x - y);
  for (const id of splitIds) {
    const e = b.edges.get(id) as LayoutEdge;
    const reqs = (edgeSplits.get(id) as { t: number; ref: NodeRef }[]).sort((x, y) => x.t - y.t);
    b.edges.delete(id);
    let rest = e.curve;
    let restT0 = 0;
    let from = e.a;
    for (const r of reqs) {
      const local = (r.t - restT0) / (1 - restT0);
      const [left, right] = splitCurve(rest, local);
      const nodeId = resolve(r.ref);
      b.addEdge(from, nodeId, left, e.type, e.fixed);
      touched.add(nodeId);
      rest = right;
      restT0 = r.t;
      from = nodeId;
    }
    b.addEdge(from, e.b, rest, e.type, e.fixed);
  }

  // Split the new road.
  newSplits.sort((x, y) => x.t - y.t);
  const newEdges = new Set<number>();
  let prevT = 0;
  let prevNode = resolve((newSplits[0] as { ref: NodeRef }).ref);
  touched.add(prevNode);
  for (let k = 1; k < newSplits.length; k++) {
    const sp = newSplits[k] as { t: number; ref: NodeRef };
    const nodeId = resolve(sp.ref);
    if (nodeId === prevNode) continue;
    const piece = subCurve(curve, prevT, sp.t);
    newEdges.add(b.addEdge(prevNode, nodeId, piece, spec.type));
    touched.add(nodeId);
    prevT = sp.t;
    prevNode = nodeId;
  }
  return { layout: b.build(), newEdges, touchedNodes: touched };
}

// ---------------------------------------------------------------------------
// Removing roads

/** Removes edges (fixed stubs are kept), then drops orphan nodes and merges joints. */
export function removeEdges(layout: Layout, ids: Iterable<number>): Layout {
  const b = new LayoutBuilder(layout);
  const ends = new Set<number>();
  for (const id of ids) {
    const e = b.edges.get(id);
    if (!e || e.fixed) continue;
    b.edges.delete(id);
    ends.add(e.a);
    ends.add(e.b);
  }
  b.dropOrphans(ends);
  mergeJoints(b, ends);
  return b.build();
}

/**
 * Removes the parameter intervals [t0, t1] of edge `id`. Cut ends become dead
 * ends. Intervals must be sorted and disjoint.
 */
export function cutEdge(layout: Layout, id: number, intervals: [number, number][]): Layout {
  const e = layout.edges.get(id);
  if (!e || e.fixed || intervals.length === 0) return layout;
  const b = new LayoutBuilder(layout);
  b.edges.delete(id);
  const keep: [number, number][] = [];
  let cursor = 0;
  for (const [t0, t1] of intervals) {
    if (t0 > cursor) keep.push([cursor, t0]);
    cursor = Math.max(cursor, t1);
  }
  if (cursor < 1) keep.push([cursor, 1]);
  for (const [k0, k1] of keep) {
    const piece = subCurve(e.curve, k0, k1);
    if (sampleCurve(piece).length < MIN_PIECE) continue;
    const na = k0 <= 0 ? e.a : b.addNode(startOf(piece));
    const nb = k1 >= 1 ? e.b : b.addNode(endOf(piece));
    b.addEdge(na, nb, piece, e.type, e.fixed);
  }
  b.dropOrphans([e.a, e.b]);
  mergeJoints(b, [e.a, e.b]);
  return b.build();
}

/**
 * Merges degree-2 nodes joining two straight, collinear edges of the same type
 * and direction back into one edge (keeps the layout tidy after deletions).
 */
function mergeJoints(b: LayoutBuilder, nodeIds: Iterable<number>): void {
  for (const id of nodeIds) {
    const n = b.nodes.get(id);
    if (!n || n.boundary) continue;
    const inc = b.incident(id);
    if (inc.length !== 2) continue;
    const [e1, e2] = inc as [LayoutEdge, LayoutEdge];
    if (e1.fixed || e2.fixed || !sameRoadType(e1.type, e2.type)) continue;
    if (!isStraight(e1.curve) || !isStraight(e2.curve)) continue;
    // Orientation: e1 must end at the node and e2 start there (flip two-way roads if needed).
    let first = e1;
    let second = e2;
    if (first.b !== id) [first, second] = [second, first];
    if (first.b !== id || second.a !== id) {
      if (e1.type.kind === 'oneway' || e1.type.kind === 'oneway-fast') continue;
      first = first.b === id ? first : flip(first);
      second = second.a === id ? second : flip(second);
    }
    const d1 = normalize(sub(endOf(first.curve), startOf(first.curve)));
    const d2 = normalize(sub(endOf(second.curve), startOf(second.curve)));
    if (dot(d1, d2) < 0.99996) continue;
    if (first.a === second.b) continue;
    b.edges.delete(e1.id);
    b.edges.delete(e2.id);
    b.nodes.delete(id);
    b.addEdge(first.a, second.b, line(b.node(first.a).p, b.node(second.b).p), first.type);
  }
}

function flip(e: LayoutEdge): LayoutEdge {
  return { ...e, a: e.b, b: e.a, curve: reverseCurve(e.curve) };
}

// ---------------------------------------------------------------------------
// Queries

/**
 * The section containing an edge: the chain of edges between two junctions
 * (nodes of degree other than 2) or dead ends. Fixed stubs are excluded.
 */
export function sectionOf(layout: Layout, edgeId: number): number[] {
  const start = layout.edges.get(edgeId);
  if (!start || start.fixed) return [];
  const out = new Set<number>([edgeId]);
  const walk = (edge: LayoutEdge, from: number) => {
    let cur = edge;
    let node = cur.a === from ? cur.b : cur.a;
    for (;;) {
      const inc = incidentEdges(layout, node);
      if (inc.length !== 2) return;
      const next = inc[0]?.id === cur.id ? inc[1] : inc[0];
      if (!next || next.fixed || out.has(next.id)) return;
      out.add(next.id);
      node = next.a === node ? next.b : next.a;
      cur = next;
    }
  };
  walk(start, start.a);
  walk(start, start.b);
  return [...out].sort((x, y) => x - y);
}

/** Closest edge to p within maxDist of its centre curve. */
export function pickEdge(
  layout: Layout,
  p: Vec2,
  maxDist: (e: LayoutEdge) => number,
): { edge: LayoutEdge; t: number; point: Vec2; dist: number } | null {
  let best: { edge: LayoutEdge; t: number; point: Vec2; dist: number } | null = null;
  for (const e of layout.edges.values()) {
    const pr = closestPoint(e.curve, p);
    if (pr.dist > maxDist(e)) continue;
    if (!best || pr.dist < best.dist) best = { edge: e, t: pr.t, point: pr.point, dist: pr.dist };
  }
  return best;
}
