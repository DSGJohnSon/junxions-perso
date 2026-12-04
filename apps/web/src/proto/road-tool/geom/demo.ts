/**
 * Starting map of the prototype (three fixed entry/exit stubs on the map edges)
 * and demo layouts used for screenshots (URL hash #demo).
 */

import { closestPoint, cubic, line, quad, type Curve } from './curve';
import { addRoad, LayoutBuilder, emptyLayout, type Anchor, type Layout } from './layout';
import type { RoadKind, RoadTypeId } from './road-types';
import { distance, type Vec2 } from './v';

/** Half size of the buildable map, metres. */
export const MAP_HALF = 240;

const LOCALE: RoadTypeId = { kind: 'locale', lanes: 1 };

/** Three two-way Locale stubs coming in from the west, north and east edges. */
export function initialLayout(): Layout {
  const b = new LayoutBuilder(emptyLayout());
  const stub = (outer: Vec2, inner: Vec2) => {
    const o = b.addNode(outer, true);
    const i = b.addNode(inner);
    b.addEdge(o, i, line(outer, inner), LOCALE, true);
  };
  stub({ x: -MAP_HALF, y: 10 }, { x: -170, y: 10 });
  stub({ x: 30, y: -MAP_HALF }, { x: 30, y: -170 });
  stub({ x: MAP_HALF, y: -20 }, { x: 170, y: -20 });
  return b.build();
}

/** Finds the anchor for a point: an existing node, a point on a road, or free. */
function anchorAt(layout: Layout, p: Vec2): Anchor {
  for (const n of layout.nodes.values()) {
    if (distance(n.p, p) < 0.3) return { kind: 'node', id: n.id };
  }
  for (const e of layout.edges.values()) {
    const pr = closestPoint(e.curve, p);
    if (pr.dist < 0.3) return { kind: 'edge', id: e.id, t: pr.t };
  }
  return { kind: 'free' };
}

function road(layout: Layout, curve: Curve, kind: RoadKind, lanes = 1): Layout {
  const pts = curve.pts;
  const start = anchorAt(layout, pts[0] as Vec2);
  const end = anchorAt(layout, pts[pts.length - 1] as Vec2);
  return addRoad(layout, { curve, type: { kind, lanes }, start, end }).layout;
}

const P = (x: number, y: number): Vec2 => ({ x, y });

/**
 * Demo network: a T with a dead-end branch (cones), a crossroads, a 5-way
 * junction, a curved Nationale, a one-way ramp leaving a two-way road, a dual
 * carriageway of two one-way roads with an exit and an entry ramp, a Voie rapide, and two
 * one-way roads drawn head to head (cones at both ends).
 */
export function demoLayout(): Layout {
  let l = initialLayout();
  // West stub continued east as a Locale, then a Nationale (width taper at the joint).
  l = road(l, line(P(-170, 10), P(-40, 10)), 'locale');
  l = road(l, line(P(-40, 10), P(30, 10)), 'nationale');
  // T junction: branch going south to a dead end (out of service: cones at the T).
  l = road(l, line(P(-130, 10), P(-130, 70)), 'locale');
  // Crossroads: a Locale crossing the main road north-south.
  l = road(l, line(P(-80, -50), P(-80, 75)), 'locale');
  // North stub down to the 5-way junction at (30, 10).
  l = road(l, line(P(30, -170), P(30, 10)), 'locale');
  // 5-way: two more branches to the south-west and south-east.
  l = road(l, line(P(30, 10), P(-5, 75)), 'locale');
  l = road(l, quad(P(30, 10), P(55, 50), P(85, 70)), 'locale');
  // Curved Nationale to the east stub.
  l = road(l, cubic(P(30, 10), P(90, 10), P(110, -20), P(170, -20)), 'nationale');
  // Loop the south-west branch back to the crossroads.
  l = road(l, quad(P(-5, 75), P(-60, 110), P(-80, 75)), 'locale');
  // One-way ramp leaving the Nationale at 35 degrees and joining the south-west branch.
  l = road(l, quad(P(-10, 10), P(5, 20.5), P(12.5, 42.5)), 'oneway', 1);
  // Dual carriageway: two 2-lane rapid one-ways, with an exit ramp.
  l = road(l, line(P(-200, 150), P(200, 150)), 'oneway-fast', 2);
  l = road(l, line(P(200, 168), P(-200, 168)), 'oneway-fast', 2);
  l = road(l, quad(P(60, 150), P(85, 132.5), P(100, 100)), 'oneway-fast', 1);
  // Entry ramp merging into the carriageway at 35 degrees (insertion: gives way).
  l = road(l, cubic(P(-140, 118), P(-115, 118), P(-76.4, 138.6), P(-60, 150)), 'oneway-fast', 1);
  // A Voie rapide.
  l = road(l, line(P(-200, 215), P(200, 215)), 'rapide');
  // Two one-way roads drawn head to head: both are out of service.
  l = road(l, line(P(30, -110), P(-25, -80)), 'oneway', 1);
  l = road(l, line(P(-80, -40), P(-25, -80)), 'oneway', 1);
  return l;
}

/** Awkward cases for checking junction shapes (URL hash #demo=stress). */
export function stressLayout(): Layout {
  let l = initialLayout();
  // 1. Nationale crossed by a Locale at 50 degrees.
  l = road(l, line(P(-200, -120), P(-60, -120)), 'nationale');
  l = road(l, line(P(-160, -170), P(-100, -70)), 'locale');
  // 2. Y: a Locale splitting into two Locales 70 degrees apart.
  l = road(l, line(P(10, -160), P(10, -110)), 'locale');
  l = road(l, line(P(10, -110), P(-20, -67)), 'locale');
  l = road(l, line(P(10, -110), P(40, -67)), 'locale');
  // 3. A curved Locale ending on a curved Nationale (T on curves).
  l = road(l, quad(P(80, -170), P(160, -150), P(200, -70)), 'nationale');
  l = road(l, quad(P(110, -60), P(140, -100), P(168.5, -134)), 'locale');
  // 4. Mixed widths: Nationale through, 2-lane one-way and Locale crossing.
  l = road(l, line(P(-200, 40), P(-60, 40)), 'nationale');
  l = road(l, line(P(-130, -10), P(-130, 40)), 'oneway', 2);
  l = road(l, line(P(-130, 40), P(-115, 85)), 'locale');
  // 5. Two Locales meeting at exactly 30 degrees (the limit) on a third one.
  l = road(l, line(P(0, 20), P(120, 20)), 'locale');
  l = road(l, line(P(60, 20), P(10, 80)), 'locale');
  l = road(l, line(P(60, 20), P(60 - 60 * 0.342, 20 + 60 * 0.94)), 'locale');
  // 6. Curve crossing a curve.
  l = road(l, quad(P(-200, 120), P(-120, 60), P(-40, 140)), 'locale');
  l = road(l, quad(P(-190, 160), P(-110, 180), P(-60, 70)), 'nationale');
  // 7. Five branches with mixed widths around (100, 130).
  l = road(l, line(P(30, 130), P(170, 130)), 'nationale');
  l = road(l, line(P(100, 130), P(100, 70)), 'locale');
  l = road(l, line(P(100, 130), P(60, 190)), 'oneway', 1);
  l = road(l, line(P(140, 190), P(100, 130)), 'oneway', 2);
  return l;
}
