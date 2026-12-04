import { describe, expect, it } from 'vitest';

import {
  closestPoint,
  evalCurve,
  line,
  offsetCurve,
  quad,
  sampleCurve,
  splitCurve,
  type Curve,
} from '../../src/proto/road-tool/geom/curve';
import { demoLayout, initialLayout } from '../../src/proto/road-tool/geom/demo';
import { computeNetworkGeom } from '../../src/proto/road-tool/geom/junctions';
import {
  addRoad,
  cutEdge,
  emptyLayout,
  incidentEdges,
  removeEdges,
  sectionOf,
  type Anchor,
  type Layout,
} from '../../src/proto/road-tool/geom/layout';
import type { RoadKind } from '../../src/proto/road-tool/geom/road-types';
import { analyseService } from '../../src/proto/road-tool/geom/service';
import { snapPoint } from '../../src/proto/road-tool/geom/snap';
import { validateAdd } from '../../src/proto/road-tool/geom/validate';
import type { Vec2 } from '../../src/proto/road-tool/geom/v';

const P = (x: number, y: number): Vec2 => ({ x, y });
const FREE: Anchor = { kind: 'free' };

function add(l: Layout, curve: Curve, kind: RoadKind = 'locale', lanes = 1, end: Anchor = FREE) {
  return addRoad(l, { curve, type: { kind, lanes }, start: FREE, end });
}

function nodeNear(l: Layout, p: Vec2) {
  return [...l.nodes.values()].find(
    (n) => Math.abs(n.p.x - p.x) < 0.2 && Math.abs(n.p.y - p.y) < 0.2,
  );
}

describe('curves', () => {
  it('splits a quadratic into two halves sharing the split point', () => {
    const c = quad(P(0, 0), P(10, 20), P(30, 0));
    const [a, b] = splitCurve(c, 0.3);
    const m = evalCurve(c, 0.3);
    expect(a.pts[2]).toEqual(m);
    expect(b.pts[0]).toEqual(m);
    expect(evalCurve(b, 0.5).x).toBeCloseTo(evalCurve(c, 0.65).x, 9);
  });

  it('offsets a segment exactly and samples a straight line with two points', () => {
    const c = line(P(0, 0), P(10, 0));
    expect(offsetCurve(c, 2).pts).toEqual([P(0, 2), P(10, 2)]);
    expect(sampleCurve(c).pts).toHaveLength(2);
  });

  it('samples curves finely enough to follow them within a few centimetres', () => {
    const c = quad(P(0, 0), P(50, 80), P(100, 0));
    const sm = sampleCurve(c);
    for (let i = 0; i < sm.pts.length - 1; i++) {
      const a = sm.pts[i] as Vec2;
      const b = sm.pts[i + 1] as Vec2;
      const mid = evalCurve(c, ((sm.ts[i] as number) + (sm.ts[i + 1] as number)) / 2);
      // Distance from the curve to the chord (sagitta).
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const sag = Math.abs((b.x - a.x) * (mid.y - a.y) - (b.y - a.y) * (mid.x - a.x)) / len;
      expect(sag).toBeLessThan(0.03);
    }
  });

  it('projects a point on a curve', () => {
    const pr = closestPoint(line(P(0, 0), P(10, 0)), P(4, 3));
    expect(pr.t).toBeCloseTo(0.4, 9);
    expect(pr.dist).toBeCloseTo(3, 9);
  });
});

describe('layout', () => {
  it('turns a crossing into a four-way junction and keeps decimetre coordinates', () => {
    let l = add(emptyLayout(), line(P(-50, 0.03), P(50, 0.03))).layout;
    const r = add(l, line(P(0.37, -50), P(0.37, 50)));
    l = r.layout;
    const x = nodeNear(l, P(0.4, 0));
    expect(x).toBeDefined();
    expect(incidentEdges(l, (x as { id: number }).id)).toHaveLength(4);
    expect(l.edges.size).toBe(4);
    for (const n of l.nodes.values()) {
      expect(Math.abs(n.p.x * 10 - Math.round(n.p.x * 10))).toBeLessThan(1e-9);
      expect(Math.abs(n.p.y * 10 - Math.round(n.p.y * 10))).toBeLessThan(1e-9);
    }
    expect(validateAdd(r)).toBeNull();
  });

  it('refuses angles under 30 degrees and junctions closer than 16 m', () => {
    const base = add(emptyLayout(), line(P(-50, 0), P(50, 0))).layout;
    const shallow = add(base, line(P(-40, -10), P(40, 10)));
    expect(validateAdd(shallow)?.code).toBe('angle');
    const first = add(base, line(P(0, -30), P(0, 30))).layout;
    const close = add(first, line(P(10, -30), P(10, 30)));
    expect(validateAdd(close)?.code).toBe('too-close');
  });

  it('refuses a road overlapping another one without meeting it', () => {
    const base = add(emptyLayout(), line(P(-50, 0), P(50, 0))).layout;
    expect(validateAdd(add(base, line(P(-40, 6), P(40, 6))))?.code).toBe('overlap');
    // A parallel road at a standard gap is fine.
    expect(validateAdd(add(base, line(P(-40, 12), P(40, 12))))).toBeNull();
  });

  it('refuses at-grade junctions on expressways but lets carriageways split', () => {
    const rapide = add(emptyLayout(), line(P(-50, 0), P(50, 0)), 'rapide').layout;
    expect(validateAdd(add(rapide, line(P(0, -40), P(0, 40))))?.code).toBe('expressway');
    const carriageway = add(emptyLayout(), line(P(-80, 0), P(80, 0)), 'oneway-fast', 2).layout;
    const exit = addRoad(carriageway, {
      curve: quad(P(0, 0), P(20, -12), P(40, -40)),
      type: { kind: 'oneway-fast', lanes: 1 },
      start: { kind: 'edge', id: [...carriageway.edges.keys()][0] as number, t: 0.5 },
      end: FREE,
    });
    expect(validateAdd(exit)).toBeNull();
    // A two-way road joining the carriageway is an at-grade junction: refused.
    expect(
      validateAdd(
        add(carriageway, line(P(10, -40), P(10, 0)), 'locale', 1, {
          kind: 'edge',
          id: [...carriageway.edges.keys()][0] as number,
          t: 90 / 160,
        }),
      )?.code,
    ).toBe('expressway');
  });

  it('bulldozes a section between junctions and cuts part of a road', () => {
    let l = add(emptyLayout(), line(P(-50, 0), P(50, 0))).layout;
    l = add(l, line(P(0, 0), P(0, 40)), 'locale', 1, FREE).layout;
    const branch = [...l.edges.values()].find((e) => e.curve.pts[1]?.y === 40);
    expect(branch).toBeDefined();
    const section = sectionOf(l, (branch as { id: number }).id);
    const after = removeEdges(l, section);
    // The straight road is merged back into one edge once the branch is gone.
    expect(after.edges.size).toBe(1);
    const only = [...after.edges.values()][0] as { id: number };
    const cut = cutEdge(after, only.id, [[0.4, 0.6]]);
    expect(cut.edges.size).toBe(2);
  });
});

describe('junction geometry', () => {
  it('builds a closed, symmetric outline for a perpendicular crossroads', () => {
    let l = add(emptyLayout(), line(P(-60, 0), P(60, 0))).layout;
    l = add(l, line(P(0, -60), P(0, 60))).layout;
    const geom = computeNetworkGeom(l);
    expect(geom.junctions).toHaveLength(1);
    const j = geom.junctions[0] as { outline: Vec2[] };
    const xs = j.outline.map((p) => p.x);
    const ys = j.outline.map((p) => p.y);
    expect(Math.max(...xs)).toBeCloseTo(-Math.min(...xs), 6);
    expect(Math.max(...ys)).toBeCloseTo(-Math.min(...ys), 6);
    const trims = [...geom.arms.values()].filter((a) => a.trim > 0).map((a) => a.trim);
    expect(trims).toHaveLength(4);
    for (const t of trims) expect(t).toBeCloseTo(trims[0] as number, 6);
    // Trimmed past the crossing of the road edges (half width 4 m) by the curb radius.
    expect(trims[0]).toBeGreaterThan(4);
  });

  it('marks give-way only at insertions (priorité à droite elsewhere)', () => {
    const geom = computeNetworkGeom(demoLayout());
    // The demo has one insertion: the entry ramp merging into the carriageway.
    expect(geom.giveWays).toHaveLength(1);
  });

  it('keeps the main road uncut through a shallow diverge', () => {
    const l = add(emptyLayout(), line(P(-80, 0), P(80, 0)), 'oneway-fast', 2).layout;
    const id = [...l.edges.keys()][0] as number;
    const r = addRoad(l, {
      curve: quad(P(0, 0), P(20, -12), P(40, -40)),
      type: { kind: 'oneway-fast', lanes: 1 },
      start: { kind: 'edge', id, t: 0.5 },
      end: FREE,
    }).layout;
    const geom = computeNetworkGeom(r);
    const main = [...geom.edges.values()].filter((e) => e.edge.type.lanes === 2);
    expect(main).toHaveLength(2);
    for (const e of main) {
      expect(e.trimA + e.trimB).toBe(0);
      expect(e.edgeLineGaps).toHaveLength(1);
    }
  });

  it('gives every demo junction a non-degenerate outline', () => {
    const l = demoLayout();
    const geom = computeNetworkGeom(l);
    expect(geom.junctions.length).toBeGreaterThan(8);
    for (const j of geom.junctions) {
      expect(j.outline.length).toBeGreaterThanOrEqual(4);
      for (const p of j.outline) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    }
    for (const e of geom.edges.values()) {
      expect(e.trimA + e.trimB).toBeLessThanOrEqual(e.sampled.length);
    }
  });
});

describe('service', () => {
  it('puts a through road in service and closes dead ends with cones', () => {
    let l = initialLayout();
    // West stub end (-170, 10) to east stub end (170, -20).
    const west = nodeNear(l, P(-170, 10)) as { id: number };
    const east = nodeNear(l, P(170, -20)) as { id: number };
    l = addRoad(l, {
      curve: line(P(-170, 10), P(170, -20)),
      type: { kind: 'locale', lanes: 1 },
      start: { kind: 'node', id: west.id },
      end: { kind: 'node', id: east.id },
    }).layout;
    let s = analyseService(l, computeNetworkGeom(l));
    expect(s.inService.size).toBeGreaterThan(0);
    // Only the unconnected north stub is closed, at its end.
    expect(s.closures).toHaveLength(1);

    const mid = [...l.edges.values()].find((e) => !e.fixed) as { id: number };
    l = addRoad(l, {
      curve: line(P(0, -5), P(0, 60)),
      type: { kind: 'locale', lanes: 1 },
      start: { kind: 'edge', id: mid.id, t: 0.5 },
      end: FREE,
    }).layout;
    s = analyseService(l, computeNetworkGeom(l));
    expect(s.cones.length).toBeGreaterThan(6);
    // North stub end, branch mouth on the through road, branch end.
    expect(s.closures).toHaveLength(3);
  });

  it('closes one-way roads drawn head to head', () => {
    const l = demoLayout();
    const s = analyseService(l, computeNetworkGeom(l));
    const oneWays = [...l.edges.values()].filter(
      (e) => e.type.kind === 'oneway' && e.curve.pts.some((p) => p.y < -70),
    );
    expect(oneWays.length).toBeGreaterThanOrEqual(2);
    for (const e of oneWays) expect(s.inService.has(`${e.id}:f`)).toBe(false);
  });
});

describe('snapping', () => {
  it('continues the tangent of a dead end and snaps lengths to whole metres', () => {
    const l = add(emptyLayout(), line(P(0, 0), P(20, 0))).layout;
    const end = nodeNear(l, P(20, 0)) as { id: number };
    const snap = snapPoint(
      {
        layout: l,
        type: { kind: 'locale', lanes: 1 },
        radius: 3,
        noAngle: false,
        attach: true,
        from: { p: P(20, 0), refDirs: [{ dir: P(1, 0), kind: 'continue' }] },
      },
      P(51.3, 1.2),
    );
    expect(snap.hint.key).toBe('continue');
    expect(snap.p).toEqual(P(51, 0));
    expect(end).toBeDefined();
  });

  it('offers a parallel guide at a standard gap from a road', () => {
    const l = add(emptyLayout(), line(P(-50, 0), P(50, 0)), 'oneway-fast', 2).layout;
    // Half widths 4.7 + 4.7 and a 4 m gap: centres 13.4 m apart.
    const snap = snapPoint(
      {
        layout: l,
        type: { kind: 'oneway-fast', lanes: 2 },
        radius: 1,
        noAngle: false,
        attach: true,
        from: null,
      },
      P(5, 13.6),
    );
    expect(snap.hint).toEqual({ key: 'parallel', value: 4 });
    expect(snap.p.y).toBeCloseTo(13.4, 9);
  });

  it('attaches to any point along a road', () => {
    const l = add(emptyLayout(), line(P(-50, 0), P(50, 0))).layout;
    const snap = snapPoint(
      {
        layout: l,
        type: { kind: 'locale', lanes: 1 },
        radius: 2,
        noAngle: true,
        attach: true,
        from: null,
      },
      P(12.34, 2.5),
    );
    expect(snap.anchor.kind).toBe('edge');
    expect(snap.p).toEqual(P(12.3, 0));
  });
});
