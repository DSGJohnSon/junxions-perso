import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
} from 'three';

import type { Guide } from '../geom/snap';
import type { Vec2 } from '../geom/v';

const H = 0.3;
const MAX_VERTS = 8192;

/** Thin snap guides, snap rings and the bulldozer rectangle, drawn over the roads. */
export class Overlay {
  readonly group = new Group();
  private readonly guideGeo = new BufferGeometry();
  private readonly solidGeo = new BufferGeometry();
  private readonly rectGeo = new BufferGeometry();
  private readonly guideMat = new LineDashedMaterial({
    color: '#FFC629',
    dashSize: 1.6,
    gapSize: 1.1,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
  });
  private readonly solidMat = new LineBasicMaterial({ color: '#FFC629', depthTest: false });
  private readonly rectMat = new LineBasicMaterial({ color: '#E5483B', depthTest: false });
  private readonly guides: LineSegments;
  private readonly solid: LineSegments;
  private readonly rect: LineSegments;

  constructor() {
    for (const g of [this.guideGeo, this.solidGeo, this.rectGeo]) {
      g.setAttribute('position', new BufferAttribute(new Float32Array(MAX_VERTS * 3), 3));
      g.setDrawRange(0, 0);
    }
    this.guides = new LineSegments(this.guideGeo, this.guideMat);
    this.solid = new LineSegments(this.solidGeo, this.solidMat);
    this.rect = new LineSegments(this.rectGeo, this.rectMat);
    for (const l of [this.guides, this.solid, this.rect]) {
      l.frustumCulled = false;
      l.renderOrder = 10;
      this.group.add(l);
    }
  }

  update(guides: readonly Guide[], rect: { a: Vec2; b: Vec2 } | null): void {
    const dashed: Vec2[] = [];
    const solid: Vec2[] = [];
    for (const g of guides) {
      if (g.kind === 'line') dashed.push(g.a, g.b);
      else if (g.kind === 'poly') {
        for (let i = 0; i < g.pts.length - 1; i++)
          dashed.push(g.pts[i] as Vec2, g.pts[i + 1] as Vec2);
      } else {
        // Ring: a small polygon around the snap point.
        const n = 20;
        let prev: Vec2 = { x: g.p.x + g.r, y: g.p.y };
        // Rotation by 2*pi/n without per-call trig.
        const c = RING_COS;
        const s = RING_SIN;
        let dx = g.r;
        let dy = 0;
        for (let k = 0; k < n; k++) {
          const nx = dx * c - dy * s;
          const ny = dx * s + dy * c;
          dx = nx;
          dy = ny;
          const p = { x: g.p.x + dx, y: g.p.y + dy };
          solid.push(prev, p);
          prev = p;
        }
      }
    }
    write(this.guideGeo, dashed);
    this.guides.computeLineDistances();
    write(this.solidGeo, solid);
    const r: Vec2[] = [];
    if (rect) {
      const a = rect.a;
      const b = rect.b;
      const c1 = { x: b.x, y: a.y };
      const c2 = { x: a.x, y: b.y };
      r.push(a, c1, c1, b, b, c2, c2, a);
    }
    write(this.rectGeo, r);
  }

  dispose(): void {
    for (const g of [this.guideGeo, this.solidGeo, this.rectGeo]) g.dispose();
    for (const m of [this.guideMat, this.solidMat, this.rectMat]) m.dispose();
  }
}

const RING_COS = Math.cos((2 * Math.PI) / 20);
const RING_SIN = Math.sin((2 * Math.PI) / 20);

function write(geo: BufferGeometry, pts: readonly Vec2[]): void {
  const attr = geo.getAttribute('position') as BufferAttribute;
  const arr = attr.array as Float32Array;
  const n = Math.min(pts.length, MAX_VERTS);
  for (let i = 0; i < n; i++) {
    const p = pts[i] as Vec2;
    arr[i * 3] = p.x;
    arr[i * 3 + 1] = H;
    arr[i * 3 + 2] = p.y;
  }
  attr.needsUpdate = true;
  geo.setDrawRange(0, n);
}
