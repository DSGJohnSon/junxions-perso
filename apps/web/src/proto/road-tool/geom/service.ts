/**
 * Which lanes are "in service": reachable from an entry stub and able to reach
 * an exit stub, per direction of travel. Lanes out of service get traffic cones
 * where they meet the in-service network (this also flags one-way roads drawn
 * the wrong way).
 */

import { armKey, type Arm, type NetworkGeom } from './junctions';
import type { Layout, LayoutEdge } from './layout';
import { LANE_WIDTH } from './road-types';
import { addScaled, normalOf, type Vec2 } from './v';

/** A directed group of lanes: edge id and direction ('f' = a to b, 'b' = b to a). */
interface Group {
  readonly key: string;
  readonly edge: LayoutEdge;
  readonly from: number;
  readonly to: number;
}

export interface Cone {
  readonly p: Vec2;
}

/** A barrier across closed lanes, behind the cones. */
export interface Closure {
  readonly a: Vec2;
  readonly b: Vec2;
}

export interface ServiceResult {
  /** Keys `${edgeId}:f` / `${edgeId}:b` of lane groups in service. */
  readonly inService: ReadonlySet<string>;
  readonly cones: Cone[];
  readonly closures: Closure[];
}

const CONE_SPACING = 1.15;

export function analyseService(
  layout: Layout,
  geom: NetworkGeom,
  /** Edges that get no cones (the road being drawn). */
  quiet: ReadonlySet<number> = new Set(),
): ServiceResult {
  const groups: Group[] = [];
  const leaving = new Map<number, Group[]>();
  const arriving = new Map<number, Group[]>();
  const edgeIds = [...layout.edges.keys()].sort((x, y) => x - y);
  for (const id of edgeIds) {
    const e = layout.edges.get(id) as LayoutEdge;
    const kind = e.type.kind;
    const twoWay = kind === 'locale' || kind === 'nationale' || kind === 'rapide';
    const dirs: Group[] = [{ key: `${id}:f`, edge: e, from: e.a, to: e.b }];
    if (twoWay) dirs.push({ key: `${id}:b`, edge: e, from: e.b, to: e.a });
    for (const g of dirs) {
      groups.push(g);
      push(leaving, g.from, g);
      push(arriving, g.to, g);
    }
  }

  const entries: Group[] = [];
  const exits: Group[] = [];
  for (const g of groups) {
    if (!g.edge.fixed) continue;
    const fromBoundary = layout.nodes.get(g.from)?.boundary === true;
    const toBoundary = layout.nodes.get(g.to)?.boundary === true;
    if (fromBoundary) entries.push(g);
    if (toBoundary) exits.push(g);
  }

  // Forward: from entries, continue onto any group leaving the reached node (no U-turn).
  const reach = new Set<string>();
  const stack = [...entries];
  for (const g of entries) reach.add(g.key);
  while (stack.length > 0) {
    const g = stack.pop() as Group;
    for (const nx of leaving.get(g.to) ?? []) {
      if (nx.edge.id === g.edge.id || reach.has(nx.key)) continue;
      reach.add(nx.key);
      stack.push(nx);
    }
  }
  // Backward: from exits, walk against the flow.
  const coreach = new Set<string>();
  const back = [...exits];
  for (const g of exits) coreach.add(g.key);
  while (back.length > 0) {
    const g = back.pop() as Group;
    for (const pv of arriving.get(g.from) ?? []) {
      if (pv.edge.id === g.edge.id || coreach.has(pv.key)) continue;
      coreach.add(pv.key);
      back.push(pv);
    }
  }
  const inService = new Set<string>();
  for (const g of groups) if (reach.has(g.key) && coreach.has(g.key)) inService.add(g.key);

  const liveNodes = new Set<number>();
  for (const g of groups) {
    if (!inService.has(g.key)) continue;
    liveNodes.add(g.from);
    liveNodes.add(g.to);
  }

  // Closed lane groups per road mouth, so both halves of a road make one row.
  const closed = new Map<string, { arm: Arm; f: boolean; b: boolean; end: boolean }>();
  for (const g of groups) {
    if (inService.has(g.key) || quiet.has(g.edge.id)) continue;
    for (const nodeId of [g.from, g.to]) {
      if (!liveNodes.has(nodeId)) continue;
      const key = armKey(nodeId, g.edge.id);
      const arm = geom.arms.get(key);
      if (!arm) continue;
      const entry = closed.get(key) ?? { arm, f: false, b: false, end: false };
      if (g.key.endsWith(':f')) entry.f = true;
      else entry.b = true;
      closed.set(key, entry);
    }
  }

  // Dead ends (unfinished roads, cut ends) are closed at their end too.
  const degree = new Map<number, number>();
  for (const e of layout.edges.values()) {
    degree.set(e.a, (degree.get(e.a) ?? 0) + 1);
    degree.set(e.b, (degree.get(e.b) ?? 0) + 1);
  }
  for (const e of layout.edges.values()) {
    if (quiet.has(e.id)) continue;
    for (const nodeId of [e.a, e.b]) {
      if (degree.get(nodeId) !== 1 || layout.nodes.get(nodeId)?.boundary) continue;
      const key = armKey(nodeId, e.id);
      const arm = geom.arms.get(key);
      if (arm) closed.set(key, { arm, f: true, b: true, end: true });
    }
  }

  const cones: Cone[] = [];
  const closures: Closure[] = [];
  const keys = [...closed.keys()].sort();
  for (const key of keys) {
    const { arm, f, b, end } = closed.get(key) as {
      arm: Arm;
      f: boolean;
      b: boolean;
      end: boolean;
    };
    const t = arm.type;
    const spans: [number, number][] = [];
    const lanesHalf = ((t.lanesFwd + t.lanesBwd) * LANE_WIDTH) / 2 + t.median / 2;
    if (t.lanesBwd === 0 || (f && b && t.median === 0)) {
      spans.push([-lanesHalf, lanesHalf]);
    } else {
      // Forward lanes lie on +normal of the edge tangent; the arm frame flips at node b.
      for (const forward of [true, false]) {
        if (forward ? !f : !b) continue;
        const sideSign = (forward ? 1 : -1) * (arm.atA ? 1 : -1);
        const lanes = forward ? t.lanesFwd : t.lanesBwd;
        const inner = t.median / 2;
        const outer = inner + lanes * LANE_WIDTH;
        spans.push(sideSign > 0 ? [inner, outer] : [-outer, -inner]);
      }
    }
    // At a junction the cones face the junction; at a dead end they face the road.
    const base = addScaled(arm.center, arm.out, end ? 2.2 : 1.4);
    const back = addScaled(arm.center, arm.out, end ? 1.0 : 2.6);
    const nrm = normalOf(arm.out);
    for (const [s0, s1] of spans) {
      const span = s1 - s0 - 0.8;
      const count = Math.max(2, Math.round(span / CONE_SPACING) + 1);
      for (let k = 0; k < count; k++) {
        const off = s0 + 0.4 + (span * k) / (count - 1);
        cones.push({ p: addScaled(base, nrm, off) });
      }
      closures.push({ a: addScaled(back, nrm, s0 + 0.3), b: addScaled(back, nrm, s1 - 0.3) });
    }
  }
  return { inService, cones, closures };
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}
