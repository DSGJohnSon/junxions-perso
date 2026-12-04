/**
 * Road-tool editor: tool state machine, preview, commit, bulldozer and
 * undo/redo. Works on world-plane points; knows nothing about the DOM or Three.js.
 */

import {
  closestPoint,
  cubic,
  derivCurve,
  evalCurve as evalPoint,
  endOf,
  line,
  offsetCurve,
  quad,
  quantizeCurve,
  reverseCurve,
  sampled,
  subCurve,
  type Curve,
} from '../geom/curve';
import {
  addRoad,
  continuationAt,
  cutEdge,
  pickEdge,
  removeEdges,
  sectionOf,
  type AddResult,
  type Anchor,
  type Layout,
  type LayoutEdge,
} from '../geom/layout';
import { halfWidth, roadCost, roadType, type RoadTypeId } from '../geom/road-types';
import {
  refDirsAt,
  snapPoint,
  type DrawFrom,
  type Guide,
  type ParallelRef,
  type SnapHint,
  type SnapResult,
} from '../geom/snap';
import { validateAdd, validateCurve, type Violation } from '../geom/validate';
import { distance, dot, length, normalize, sub, type Vec2 } from '../geom/v';

export type ToolMode = 'straight' | 'curve' | 'continuous' | 'bulldozer';

export interface Modifiers {
  readonly alt: boolean;
  readonly shift: boolean;
}

/** What the renderer should show for the road being drawn. */
export interface Preview {
  readonly result: AddResult;
  readonly curve: Curve;
  readonly violation: Violation | null;
  readonly length: number;
  readonly cost: number;
}

export interface BulldozeView {
  /** Whole edges highlighted for deletion. */
  readonly edges: ReadonlySet<number>;
  /** Parts of edges highlighted for deletion (drag along a road or rectangle). */
  readonly parts: readonly { edgeId: number; t0: number; t1: number }[];
  readonly rect: { a: Vec2; b: Vec2 } | null;
}

interface Endpoint {
  readonly p: Vec2;
  readonly anchor: Anchor;
  readonly parallel: ParallelRef | null;
  /** Tangent the next segment must follow (continuous curves, curve chains). */
  readonly tangent: Vec2 | null;
}

type DrawState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'start'; readonly start: Endpoint }
  | { readonly phase: 'end'; readonly start: Endpoint; readonly control: Vec2 };

type DozeState =
  | { readonly kind: 'none' }
  | { readonly kind: 'press'; readonly edgeId: number; readonly t0: number; readonly at: Vec2 }
  | { readonly kind: 'drag'; readonly edgeId: number; readonly t0: number; readonly t1: number }
  | { readonly kind: 'rect'; readonly a: Vec2; readonly b: Vec2 };

/** Pointer travel (metres) that turns a bulldozer click into a drag. */
const DRAG_START = 1.5;

export class Editor {
  layout: Layout;
  mode: ToolMode = 'straight';
  roadType: RoadTypeId = { kind: 'locale', lanes: 1 };

  /** Snap under the cursor (null in bulldozer mode). */
  snap: SnapResult | null = null;
  preview: Preview | null = null;
  bulldoze: BulldozeView | null = null;
  /** Edges created by the last commit, for the placement animation. */
  fresh: { edges: ReadonlySet<number>; at: number } | null = null;

  private draw: DrawState = { phase: 'idle' };
  private doze: DozeState = { kind: 'none' };
  private readonly undoStack: Layout[] = [];
  private readonly redoStack: Layout[] = [];
  private lastCursor: Vec2 | null = null;
  private lastMods: Modifiers = { alt: false, shift: false };
  private lastRadius = 3;

  constructor(
    initial: Layout,
    private readonly onChange: () => void,
    private readonly now: () => number = () => 0,
  ) {
    this.layout = initial;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get isDrawing(): boolean {
    return this.draw.phase !== 'idle';
  }

  /** Phase for the help line: 'idle', 'start' (waiting for the end or control point), 'end'. */
  get phase(): DrawState['phase'] {
    return this.draw.phase;
  }

  setMode(mode: ToolMode): void {
    this.mode = mode;
    this.cancel();
  }

  setRoadType(type: RoadTypeId): void {
    this.roadType = type;
    this.refresh();
  }

  /** Échap / right click: drops the road being drawn. */
  cancel(): void {
    this.draw = { phase: 'idle' };
    this.doze = { kind: 'none' };
    this.preview = null;
    this.bulldoze = null;
    this.refresh();
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.layout);
    this.layout = prev;
    this.draw = { phase: 'idle' };
    this.refresh();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.layout);
    this.layout = next;
    this.draw = { phase: 'idle' };
    this.refresh();
  }

  private commitLayout(next: Layout): void {
    this.undoStack.push(this.layout);
    this.redoStack.length = 0;
    this.layout = next;
  }

  // -------------------------------------------------------------------------
  // Pointer input (world points, snap radius in metres)

  pointerMove(p: Vec2, mods: Modifiers, radius: number): void {
    this.lastCursor = p;
    this.lastMods = mods;
    this.lastRadius = radius;
    if (this.mode === 'bulldozer') this.moveBulldozer(p, radius);
    else this.updateDraw(p, mods, radius);
    this.onChange();
  }

  pointerDown(p: Vec2, mods: Modifiers, radius: number): void {
    this.pointerMove(p, mods, radius);
    if (this.mode === 'bulldozer') this.downBulldozer(p, mods, radius);
    else this.click();
    this.onChange();
  }

  pointerUp(p: Vec2, mods: Modifiers, radius: number): void {
    if (this.mode === 'bulldozer') this.upBulldozer(p, radius);
    this.pointerMove(p, mods, radius);
  }

  /** Recomputes snap and preview for the last cursor position (after a state change). */
  refresh(): void {
    if (this.lastCursor && this.mode !== 'bulldozer') {
      this.updateDraw(this.lastCursor, this.lastMods, this.lastRadius);
    } else if (this.mode !== 'bulldozer') {
      this.snap = null;
      this.preview = null;
    }
    if (this.mode !== 'bulldozer') this.bulldoze = null;
    else if (this.lastCursor) this.moveBulldozer(this.lastCursor, this.lastRadius);
    else this.bulldoze = null;
    this.onChange();
  }

  // -------------------------------------------------------------------------
  // Drawing

  private drawFrom(): DrawFrom | null {
    const d = this.draw;
    if (d.phase === 'idle') return null;
    const start = d.start;
    if (d.phase === 'end') {
      // Curve tool, end point: angle steps of the arrival direction (control -> end).
      return { p: d.control, refDirs: [], parallel: null };
    }
    if (this.mode === 'continuous' && start.tangent) {
      return { p: start.p, refDirs: [], arcTangent: start.tangent, parallel: start.parallel };
    }
    const refDirs = refDirsAt(this.layout, start.anchor);
    if (start.tangent && refDirs.every((r) => r.kind !== 'continue')) {
      refDirs.unshift({ dir: start.tangent, kind: 'continue' });
    }
    return { p: start.p, refDirs, parallel: start.parallel };
  }

  private updateDraw(cursor: Vec2, mods: Modifiers, radius: number): void {
    const d = this.draw;
    const choosingControl = this.mode === 'curve' && d.phase === 'start';
    const snap = snapPoint(
      {
        layout: this.layout,
        type: this.roadType,
        radius,
        noAngle: mods.alt,
        attach: !choosingControl,
        from: this.drawFrom(),
      },
      cursor,
    );
    this.snap = snap;
    if (d.phase === 'idle') {
      this.preview = null;
      return;
    }
    if (choosingControl) {
      // Show the first leg as a straight road until the control point is set.
      this.preview = this.evaluate(line(d.start.p, snap.p), d.start.anchor, { kind: 'free' });
      return;
    }
    const curve = this.buildCurve(snap);
    this.preview = curve ? this.evaluate(curve, d.start.anchor, snap.anchor) : null;
  }

  /** Curve from the current start (and control point) to the snapped end. */
  private buildCurve(end: SnapResult): Curve | null {
    const d = this.draw;
    if (d.phase === 'idle') return null;
    const p0 = d.start.p;
    const p1 = end.p;
    if (distance(p0, p1) < 0.5) return null;
    if (d.phase === 'end') return quantizeCurve(quad(p0, d.control, p1));

    if (this.mode === 'straight') {
      const par = d.start.parallel;
      if (
        par &&
        end.parallel &&
        par.edgeId === end.parallel.edgeId &&
        par.offset === end.parallel.offset
      ) {
        const copy = this.parallelCopy(par, end.parallel, p0, p1);
        if (copy) return copy;
      }
      return line(p0, p1);
    }

    // Continuous curve.
    const tan = d.start.tangent;
    if (!tan) return line(p0, p1);
    const w = sub(p1, p0);
    const wl = length(w);
    // Arriving on a dead end: match its direction too (cubic).
    if (end.anchor.kind === 'node') {
      const cont = continuationAt(this.layout, end.anchor.id);
      if (cont) {
        const arrive = { x: -cont.x, y: -cont.y };
        if (dot(arrive, w) > 0.2 * wl && dot(tan, w) > 0.2 * wl) {
          const k = wl / 3;
          return quantizeCurve(
            cubic(
              p0,
              { x: p0.x + tan.x * k, y: p0.y + tan.y * k },
              { x: p1.x - arrive.x * k, y: p1.y - arrive.y * k },
              p1,
            ),
          );
        }
      }
    }
    // Circular-like arc: control on the start tangent, equidistant from both ends.
    const wd = dot(w, tan);
    if (wd <= 0.05 * wl) return null;
    const s = (wl * wl) / (2 * wd);
    if (s > 4 * wl) return line(p0, p1);
    return quantizeCurve(quad(p0, { x: p0.x + tan.x * s, y: p0.y + tan.y * s }, p1));
  }

  /** Exact parallel of a road between two points of the same guide. */
  private parallelCopy(a: ParallelRef, b: ParallelRef, p0: Vec2, p1: Vec2): Curve | null {
    const e = this.layout.edges.get(a.edgeId);
    if (!e || Math.abs(a.t - b.t) < 1e-3) return null;
    const forward = a.t < b.t;
    let piece = subCurve(e.curve, Math.min(a.t, b.t), Math.max(a.t, b.t));
    piece = offsetCurve(piece, a.offset);
    if (!forward) piece = reverseCurve(piece);
    const pts = quantizeCurve(piece).pts.slice();
    pts[0] = p0;
    pts[pts.length - 1] = p1;
    return { pts };
  }

  private evaluate(curve: Curve, start: Anchor, end: Anchor): Preview {
    const sm = sampled(curve);
    const result = addRoad(this.layout, { curve, type: this.roadType, start, end });
    const violation = validateCurve(curve, this.roadType) ?? validateAdd(result);
    return {
      result,
      curve,
      violation,
      length: sm.length,
      cost: roadCost(roadType(this.roadType), sm.length),
    };
  }

  private click(): void {
    const snap = this.snap;
    if (!snap) return;
    const d = this.draw;
    if (d.phase === 'idle') {
      this.draw = {
        phase: 'start',
        start: {
          p: snap.p,
          anchor: snap.anchor,
          parallel: snap.parallel,
          tangent: this.startTangent(snap.anchor),
        },
      };
      this.refresh();
      return;
    }
    if (this.mode === 'curve' && d.phase === 'start') {
      if (distance(snap.p, d.start.p) < 1) return;
      this.draw = { phase: 'end', start: d.start, control: snap.p };
      this.refresh();
      return;
    }
    const pv = this.preview;
    if (!pv || pv.violation) return;
    this.commitLayout(pv.result.layout);
    this.fresh = { edges: pv.result.newEdges, at: this.now() };
    // Chain from the end point while it is free; stop once connected to the network.
    const endP = endOf(pv.curve);
    const endNode = [...this.layout.nodes.values()].find((n) => distance(n.p, endP) < 0.06);
    const connected = snap.anchor.kind !== 'free';
    if (connected || !endNode) {
      this.draw = { phase: 'idle' };
    } else {
      const sm = sampled(pv.curve);
      const tangent = normalize(derivCurve(pv.curve, 1));
      this.draw = {
        phase: 'start',
        start: {
          p: endNode.p,
          anchor: { kind: 'node', id: endNode.id },
          parallel: snap.parallel,
          tangent: sm.length > 0 ? tangent : null,
        },
      };
    }
    this.refresh();
  }

  /** Continuation tangent when starting from a dead end. */
  private startTangent(anchor: Anchor): Vec2 | null {
    if (anchor.kind !== 'node') return null;
    return continuationAt(this.layout, anchor.id);
  }

  // -------------------------------------------------------------------------
  // Bulldozer

  private pick(p: Vec2, radius: number): { edge: LayoutEdge; t: number } | null {
    const hit = pickEdge(this.layout, p, (e) => halfWidth(roadType(e.type)) + radius * 0.3);
    if (!hit || hit.edge.fixed) return null;
    return { edge: hit.edge, t: hit.t };
  }

  private moveBulldozer(p: Vec2, radius: number): void {
    this.snap = null;
    this.preview = null;
    const z = this.doze;
    if (z.kind === 'rect') {
      this.doze = { kind: 'rect', a: z.a, b: p };
      this.bulldoze = {
        edges: new Set(),
        parts: rectParts(this.layout, z.a, p),
        rect: { a: z.a, b: p },
      };
      return;
    }
    if (z.kind === 'press' && distance(z.at, p) > DRAG_START) {
      this.doze = { kind: 'drag', edgeId: z.edgeId, t0: z.t0, t1: z.t0 };
    }
    const cur = this.doze;
    if (cur.kind === 'drag') {
      const e = this.layout.edges.get(cur.edgeId);
      if (!e) return;
      const t1 = closestPoint(e.curve, p).t;
      this.doze = { ...cur, t1 };
      this.bulldoze = { edges: new Set(), parts: [dragPart(cur.edgeId, cur.t0, t1)], rect: null };
      return;
    }
    const hit = this.pick(p, radius);
    this.bulldoze = {
      edges: new Set(hit ? sectionOf(this.layout, hit.edge.id) : []),
      parts: [],
      rect: null,
    };
  }

  private downBulldozer(p: Vec2, mods: Modifiers, radius: number): void {
    if (mods.shift) {
      this.doze = { kind: 'rect', a: p, b: p };
      return;
    }
    const hit = this.pick(p, radius);
    this.doze = hit ? { kind: 'press', edgeId: hit.edge.id, t0: hit.t, at: p } : { kind: 'none' };
  }

  private upBulldozer(p: Vec2, radius: number): void {
    const z = this.doze;
    this.doze = { kind: 'none' };
    if (z.kind === 'rect') {
      let next = this.layout;
      for (const part of groupParts(rectParts(this.layout, z.a, p))) {
        next = cutEdge(next, part.edgeId, part.intervals);
      }
      if (next !== this.layout) this.commitLayout(next);
    } else if (z.kind === 'drag') {
      const part = dragPart(z.edgeId, z.t0, z.t1);
      if (part.t1 - part.t0 > 1e-3) {
        this.commitLayout(cutEdge(this.layout, z.edgeId, [[part.t0, part.t1]]));
      }
    } else if (z.kind === 'press') {
      const section = sectionOf(this.layout, z.edgeId);
      if (section.length > 0) this.commitLayout(removeEdges(this.layout, section));
    }
    this.moveBulldozer(p, radius);
  }
}

function dragPart(
  edgeId: number,
  a: number,
  b: number,
): { edgeId: number; t0: number; t1: number } {
  let t0 = Math.min(a, b);
  let t1 = Math.max(a, b);
  if (t0 < 0.01) t0 = 0;
  if (t1 > 0.99) t1 = 1;
  return { edgeId, t0, t1 };
}

/** Parameter intervals of every editable edge inside an axis-aligned rectangle. */
function rectParts(layout: Layout, a: Vec2, b: Vec2): { edgeId: number; t0: number; t1: number }[] {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (maxX - minX < 0.5 || maxY - minY < 0.5) return [];
  const inside = (p: Vec2) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
  const out: { edgeId: number; t0: number; t1: number }[] = [];
  const ids = [...layout.edges.keys()].sort((x, y) => x - y);
  for (const id of ids) {
    const e = layout.edges.get(id) as LayoutEdge;
    if (e.fixed) continue;
    const n = 96;
    const at = (t: number) => {
      const sm = e.curve;
      // Evaluate through the cached polyline-free path: exact polynomial.
      return evalPoint(sm, t);
    };
    let runStart: number | null = null;
    let prevT = 0;
    let prevIn = inside(at(0));
    if (prevIn) runStart = 0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const isIn = inside(at(t));
      if (isIn !== prevIn) {
        // Refine the boundary crossing by bisection.
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 12; k++) {
          const mid = (lo + hi) / 2;
          if (inside(at(mid)) === prevIn) lo = mid;
          else hi = mid;
        }
        const tb = (lo + hi) / 2;
        if (isIn) runStart = tb;
        else if (runStart !== null) {
          out.push({ edgeId: id, t0: runStart, t1: tb });
          runStart = null;
        }
      }
      prevIn = isIn;
      prevT = t;
    }
    if (runStart !== null) out.push({ edgeId: id, t0: runStart, t1: 1 });
  }
  return out;
}

function groupParts(
  parts: readonly { edgeId: number; t0: number; t1: number }[],
): { edgeId: number; intervals: [number, number][] }[] {
  const by = new Map<number, [number, number][]>();
  for (const p of parts) {
    const list = by.get(p.edgeId) ?? [];
    list.push([p.t0 < 0.005 ? 0 : p.t0, p.t1 > 0.995 ? 1 : p.t1]);
    by.set(p.edgeId, list);
  }
  return [...by.entries()].map(([edgeId, intervals]) => ({ edgeId, intervals }));
}

export type { Guide, SnapHint };
