import {
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  ShapeUtils,
  Vector2,
  Vector3,
  BoxGeometry,
} from 'three';

import { frameAt, sAtT, sliceFrames, type Frame, type Sampled } from '../geom/curve';
import type { EdgeGeom, NetworkGeom } from '../geom/junctions';
import type { Closure, Cone } from '../geom/service';
import { LANE_WIDTH } from '../geom/road-types';
import { addScaled, normalize, normalOf, sub, type Vec2 } from '../geom/v';
import { TriMesh } from './tri-mesh';

/** Road colours (docs/ux/direction-artistique.md §7). */
export const ROAD_COLORS = {
  asphalt: '#4B5157',
  marking: '#F4F3EE',
  provisional: '#FFC629',
  invalid: '#B8473D',
  median: '#B9C1C9',
  bulldoze: '#E5483B',
  coneOrange: '#F26A1B',
  coneWhite: '#F7F5F0',
  coneBase: '#2A2D31',
  boardRed: '#D2342B',
} as const;

const H_ASPHALT = 0.04;
/** Junction surfaces sit just under the road ribbons they may overlap. */
const H_JUNCTION = 0.035;
const H_PROVISIONAL = 0.05;
const H_MARK = 0.07;
const H_HIGHLIGHT = 0.12;
const MEDIAN_HEIGHT = 0.45;
const MAX_CONES = 4096;
/** Cones are drawn larger than life so they read at the default zoom. */
const CONE_SCALE = 1.7;
const MAX_BOARDS = 4096;
/** Barrier board segment length (alternating red and white). */
const BOARD_LEN = 0.6;

export interface ViewOptions {
  /** Edges of the road being drawn (yellow provisional marking). */
  readonly provisional: ReadonlySet<number>;
  readonly invalid: boolean;
  /** Edges placed a moment ago (marking fades from yellow to white). */
  readonly fresh: ReadonlySet<number>;
  /** Bulldozer highlight. */
  readonly doomedEdges: ReadonlySet<number>;
  readonly doomedParts: readonly { edgeId: number; t0: number; t1: number }[];
  /** Placement animation of the fresh edges, 0 to 1 (1 = fully drawn). */
  readonly reveal: number;
}

interface DashStyle {
  readonly on: number;
  readonly off: number;
}

/** Three.js meshes of the road network, rebuilt from a NetworkGeom. */
export class NetworkView {
  readonly group = new Group();
  private readonly asphaltMat = new MeshLambertMaterial({ color: ROAD_COLORS.asphalt });
  private readonly provisionalMat = new MeshLambertMaterial({ color: ROAD_COLORS.asphalt });
  private readonly medianMat = new MeshLambertMaterial({ color: ROAD_COLORS.median });
  private readonly whiteMat = new MeshLambertMaterial({ color: ROAD_COLORS.marking });
  private readonly yellowMat = new MeshLambertMaterial({ color: ROAD_COLORS.provisional });
  private readonly freshMat = new MeshLambertMaterial({ color: ROAD_COLORS.provisional });
  private readonly doomMat = new MeshBasicMaterial({
    color: ROAD_COLORS.bulldoze,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  private readonly asphalt = new TriMesh(this.asphaltMat, 'asphalt');
  private readonly provisional = new TriMesh(this.provisionalMat, 'asphalt-provisional');
  private readonly median = new TriMesh(this.medianMat, 'median');
  private readonly white = new TriMesh(this.whiteMat, 'markings');
  private readonly yellow = new TriMesh(this.yellowMat, 'markings-provisional');
  private readonly freshMarks = new TriMesh(this.freshMat, 'markings-fresh');
  private readonly doom = new TriMesh(this.doomMat, 'bulldozer-highlight');

  private readonly coneParts: InstancedMesh[];
  private readonly boardGeo = new BoxGeometry(BOARD_LEN, 0.28, 0.07).translate(0, 0.78, 0);
  private readonly postGeo = new BoxGeometry(0.08, 0.9, 0.08).translate(0, 0.45, 0);
  private readonly boardRedMat = new MeshLambertMaterial({ color: ROAD_COLORS.boardRed });
  private readonly boardWhiteMat = new MeshLambertMaterial({ color: ROAD_COLORS.coneWhite });
  private readonly boardsRed = new InstancedMesh(this.boardGeo, this.boardRedMat, MAX_BOARDS);
  private readonly boardsWhite = new InstancedMesh(this.boardGeo, this.boardWhiteMat, MAX_BOARDS);
  private readonly posts: InstancedMesh;
  private readonly xAxis = new Vector3(1, 0, 0);
  private readonly tmpDir = new Vector3();
  private readonly one = new Vector3(1, 1, 1);
  private readonly coneGeos;
  private readonly coneMats;
  private readonly tmpM = new Matrix4();
  private readonly tmpQ = new Quaternion();
  private readonly tmpP = new Vector3();
  private readonly tmpS = new Vector3(CONE_SCALE, CONE_SCALE, CONE_SCALE);
  private readonly freshFrom = new Color(ROAD_COLORS.provisional);
  private readonly freshTo = new Color(ROAD_COLORS.marking);

  constructor() {
    this.group.name = 'road-network';
    for (const t of [this.asphalt, this.provisional, this.median]) t.mesh.receiveShadow = true;
    this.median.mesh.castShadow = true;
    for (const t of [this.white, this.yellow, this.freshMarks]) t.mesh.receiveShadow = true;
    this.doom.mesh.renderOrder = 5;
    for (const t of [
      this.asphalt,
      this.provisional,
      this.median,
      this.white,
      this.yellow,
      this.freshMarks,
      this.doom,
    ]) {
      this.group.add(t.mesh);
    }

    // Traffic cone: orange body, white reflective band, dark square base.
    this.coneGeos = [
      new CylinderGeometry(0.035, 0.19, 0.62, 12).translate(0, 0.35, 0),
      new CylinderGeometry(0.115, 0.14, 0.13, 12).translate(0, 0.37, 0),
      new BoxGeometry(0.42, 0.04, 0.42).translate(0, 0.02, 0),
    ];
    this.coneMats = [
      new MeshLambertMaterial({ color: ROAD_COLORS.coneOrange }),
      new MeshLambertMaterial({ color: ROAD_COLORS.coneWhite }),
      new MeshLambertMaterial({ color: ROAD_COLORS.coneBase }),
    ];
    this.coneParts = this.coneGeos.map((g, i) => {
      const m = new InstancedMesh(g, this.coneMats[i] as MeshLambertMaterial, MAX_CONES);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });
    this.posts = new InstancedMesh(
      this.postGeo,
      this.coneMats[2] as MeshLambertMaterial,
      MAX_BOARDS,
    );
    for (const m of [this.boardsRed, this.boardsWhite, this.posts]) {
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  /** Fade of freshly placed markings, 0 (yellow) to 1 (white). */
  setFreshProgress(k: number): void {
    this.freshMat.color.copy(this.freshFrom).lerp(this.freshTo, Math.min(1, Math.max(0, k)));
  }

  update(
    geom: NetworkGeom,
    closed: { cones: readonly Cone[]; closures: readonly Closure[] },
    opts: ViewOptions,
  ): void {
    this.provisionalMat.color.set(opts.invalid ? ROAD_COLORS.invalid : ROAD_COLORS.asphalt);
    this.yellowMat.color.set(opts.invalid ? '#FFFFFF' : ROAD_COLORS.provisional);
    for (const t of [
      this.asphalt,
      this.provisional,
      this.median,
      this.white,
      this.yellow,
      this.freshMarks,
      this.doom,
    ]) {
      t.begin();
    }

    const ids = [...geom.edges.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      const eg = geom.edges.get(id) as EdgeGeom;
      const L = eg.sampled.length;
      const s0 = eg.trimA;
      let s1 = L - eg.trimB;
      // Placement animation: freshly placed roads stretch from their start.
      if (opts.reveal < 1 && opts.fresh.has(id)) s1 = s0 + (s1 - s0) * opts.reveal;
      if (s1 - s0 <= 0.05) continue;
      const provisional = opts.provisional.has(id);
      const frames = sliceFrames(eg.sampled, s0, s1);
      strip(
        provisional ? this.provisional : this.asphalt,
        frames,
        -eg.half,
        eg.half,
        provisional ? H_PROVISIONAL : H_ASPHALT,
      );
      const marks = provisional ? this.yellow : opts.fresh.has(id) ? this.freshMarks : this.white;
      if (s1 - s0 > 2) {
        this.edgeMarkings(eg, frames, s0, s1, marks, provisional ? H_PROVISIONAL + 0.02 : H_MARK);
      }
    }

    for (const j of geom.junctions) {
      polygon(this.asphalt, j.outline, H_JUNCTION);
    }
    for (const gw of geom.giveWays) giveWay(this.white, gw.a, gw.b, gw.travel, H_MARK);

    // Bulldozer highlight.
    for (const id of opts.doomedEdges) {
      const eg = geom.edges.get(id);
      if (eg)
        strip(
          this.doom,
          sliceFrames(eg.sampled, 0, eg.sampled.length),
          -eg.half - 0.4,
          eg.half + 0.4,
          H_HIGHLIGHT,
        );
    }
    for (const part of opts.doomedParts) {
      const eg = geom.edges.get(part.edgeId);
      if (!eg) continue;
      const a = sAtT(eg.sampled, part.t0);
      const b = sAtT(eg.sampled, part.t1);
      if (b - a > 0.05)
        strip(this.doom, sliceFrames(eg.sampled, a, b), -eg.half - 0.4, eg.half + 0.4, H_HIGHLIGHT);
    }

    for (const t of [
      this.asphalt,
      this.provisional,
      this.median,
      this.white,
      this.yellow,
      this.freshMarks,
      this.doom,
    ]) {
      t.end();
    }
    this.updateCones(closed.cones);
    this.updateBoards(closed.closures);
  }

  /** Red and white barrier boards behind the cones, on two posts. */
  private updateBoards(closures: readonly Closure[]): void {
    let red = 0;
    let white = 0;
    let posts = 0;
    for (const c of closures) {
      const dx = c.b.x - c.a.x;
      const dz = c.b.y - c.a.y;
      const len = Math.sqrt(dx * dx + dz * dz);
      if (len < 0.3) continue;
      this.tmpDir.set(dx / len, 0, dz / len);
      this.tmpQ.setFromUnitVectors(this.xAxis, this.tmpDir);
      const n = Math.max(1, Math.round(len / BOARD_LEN));
      const segLen = len / n;
      this.tmpS.set(segLen / BOARD_LEN, 1, 1);
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n;
        this.tmpP.set(c.a.x + dx * f, H_ASPHALT, c.a.y + dz * f);
        this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
        if (k % 2 === 0 && red < MAX_BOARDS) this.boardsRed.setMatrixAt(red++, this.tmpM);
        else if (white < MAX_BOARDS) this.boardsWhite.setMatrixAt(white++, this.tmpM);
      }
      for (const f of [0, 1]) {
        if (posts >= MAX_BOARDS) break;
        this.tmpP.set(c.a.x + dx * f, H_ASPHALT, c.a.y + dz * f);
        this.tmpM.compose(this.tmpP, this.tmpQ, this.one);
        this.posts.setMatrixAt(posts++, this.tmpM);
      }
    }
    this.boardsRed.count = red;
    this.boardsWhite.count = white;
    this.posts.count = posts;
    for (const m of [this.boardsRed, this.boardsWhite, this.posts])
      m.instanceMatrix.needsUpdate = true;
    this.tmpQ.identity();
    this.tmpS.set(CONE_SCALE, CONE_SCALE, CONE_SCALE);
  }

  private updateCones(cones: readonly Cone[]): void {
    const n = Math.min(cones.length, MAX_CONES);
    for (let i = 0; i < n; i++) {
      const c = cones[i] as Cone;
      this.tmpM.compose(this.tmpP.set(c.p.x, H_ASPHALT, c.p.y), this.tmpQ, this.tmpS);
      for (const part of this.coneParts) part.setMatrixAt(i, this.tmpM);
    }
    for (const part of this.coneParts) {
      part.count = n;
      part.instanceMatrix.needsUpdate = true;
    }
  }

  private edgeMarkings(
    eg: EdgeGeom,
    frames: readonly Frame[],
    s0: number,
    s1: number,
    out: TriMesh,
    h: number,
  ): void {
    const t = eg.type;
    const fast = t.fast;
    const lineW = fast ? 0.25 : 0.18;
    const sepW = fast ? 0.2 : 0.15;
    const sepDash: DashStyle = fast ? { on: 6, off: 9 } : { on: 3, off: 4.5 };
    const lanesHalf = eg.half - t.shoulder;
    // Edge lines ("rives"), just outside the outer lanes.
    for (const side of [1, -1]) {
      const gaps = eg.edgeLineGaps.filter((g) => g.side === side);
      for (const [a, b] of rangesMinus(s0, s1, gaps)) {
        const off = side * lanesHalf;
        strip(out, sliceFrames(eg.sampled, a, b), off, off + side * lineW, h);
      }
    }

    if (t.lanesBwd === 0) {
      for (let k = 1; k < t.lanesFwd; k++) {
        const off = -lanesHalf + k * LANE_WIDTH;
        dashed(out, eg.sampled, s0, s1, off, sepW, sepDash, h);
      }
      // Direction arrows on each lane.
      const len = s1 - s0;
      const step = 45;
      for (let s = s0 + Math.min(14, len / 2); s < s1 - 6; s += step) {
        const f = frameAt(eg.sampled, s);
        for (let k = 0; k < t.lanesFwd; k++) {
          const c = -lanesHalf + (k + 0.5) * LANE_WIDTH;
          arrow(out, f, c, h);
        }
      }
      return;
    }

    const m = t.median;
    if (m > 0) {
      // Median barrier and the continuous lines along it.
      barrier(this.median, frames, 0.32, MEDIAN_HEIGHT);
      strip(out, frames, m / 2 - 0.2 - lineW, m / 2 - 0.2, h);
      strip(out, frames, -m / 2 + 0.2, -m / 2 + 0.2 + lineW, h);
    } else if (t.lanesFwd >= 2) {
      // Nationale: double continuous centre line.
      strip(out, frames, 0.08, 0.08 + sepW, h);
      strip(out, frames, -0.08 - sepW, -0.08, h);
    } else {
      dashed(out, eg.sampled, s0, s1, 0, sepW, { on: 3, off: 4.5 }, h);
    }
    for (const side of [1, -1]) {
      const lanes = side > 0 ? t.lanesFwd : t.lanesBwd;
      for (let k = 1; k < lanes; k++) {
        dashed(out, eg.sampled, s0, s1, side * (m / 2 + k * LANE_WIDTH), sepW, sepDash, h);
      }
    }
  }

  dispose(): void {
    for (const t of [
      this.asphalt,
      this.provisional,
      this.median,
      this.white,
      this.yellow,
      this.freshMarks,
      this.doom,
    ]) {
      t.dispose();
    }
    for (const g of this.coneGeos) g.dispose();
    for (const m of this.coneMats) m.dispose();
    for (const p of this.coneParts) p.dispose();
    for (const m of [this.boardsRed, this.boardsWhite, this.posts]) m.dispose();
    this.boardGeo.dispose();
    this.postGeo.dispose();
    this.boardRedMat.dispose();
    this.boardWhiteMat.dispose();
    for (const m of [
      this.asphaltMat,
      this.provisionalMat,
      this.medianMat,
      this.whiteMat,
      this.yellowMat,
      this.freshMat,
      this.doomMat,
    ]) {
      m.dispose();
    }
  }
}

/** [s0, s1] without the gap intervals, as sorted sub-ranges longer than 5 cm. */
function rangesMinus(
  s0: number,
  s1: number,
  gaps: readonly { from: number; to: number }[],
): [number, number][] {
  let out: [number, number][] = [[s0, s1]];
  for (const g of gaps) {
    const next: [number, number][] = [];
    for (const [a, b] of out) {
      if (g.to <= a || g.from >= b) next.push([a, b]);
      else {
        if (g.from > a) next.push([a, g.from]);
        if (g.to < b) next.push([g.to, b]);
      }
    }
    out = next;
  }
  return out.filter(([a, b]) => b - a > 0.05);
}

/** Ribbon between two offsets along the frames. */
function strip(
  out: TriMesh,
  frames: readonly Frame[],
  off0: number,
  off1: number,
  h: number,
): void {
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i] as Frame;
    const b = frames[i + 1] as Frame;
    const na = normalOf(a.tan);
    const nb = normalOf(b.tan);
    out.quad(
      addScaled(a.p, na, off0),
      addScaled(b.p, nb, off0),
      addScaled(b.p, nb, off1),
      addScaled(a.p, na, off1),
      h,
    );
  }
}

/** Dashed line centred on an offset; dashes start at s0. */
function dashed(
  out: TriMesh,
  sm: Sampled,
  s0: number,
  s1: number,
  offset: number,
  width: number,
  style: DashStyle,
  h: number,
): void {
  const half = width / 2;
  // Start with half a gap so dashes never touch the junction mouth.
  for (let s = s0 + style.off / 2; s < s1 - 0.2; s += style.on + style.off) {
    const e = Math.min(s + style.on, s1 - 0.2);
    if (e - s < Math.min(1, style.on)) break;
    strip(out, sliceFrames(sm, s, e), offset - half, offset + half, h);
  }
}

/** White direction arrow on a lane (shaft and head), pointing along the frame tangent. */
function arrow(out: TriMesh, f: Frame, laneOffset: number, h: number): void {
  const t = f.tan;
  const n = normalOf(t);
  const c = addScaled(f.p, n, laneOffset);
  const at = (along: number, side: number) => addScaled(addScaled(c, t, along), n, side);
  out.quad(at(-2.4, -0.14), at(0.4, -0.14), at(0.4, 0.14), at(-2.4, 0.14), h);
  out.tri(at(0.4, -0.55), at(2, 0), at(0.4, 0.55), h);
}

/** Give-way line: transverse dashes across the entry lanes. */
function giveWay(out: TriMesh, a: Vec2, b: Vec2, travel: Vec2, h: number): void {
  const u = normalize(sub(b, a));
  const len = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
  const th = 0.2;
  for (let s = 0.15; s < len - 0.1; s += 0.9) {
    const e = Math.min(s + 0.55, len - 0.1);
    const p0 = addScaled(a, u, s);
    const p1 = addScaled(a, u, e);
    out.quad(
      addScaled(p0, travel, -th),
      addScaled(p1, travel, -th),
      addScaled(p1, travel, th),
      addScaled(p0, travel, th),
      h,
    );
  }
}

/** Raised central barrier: top face and two sides. */
function barrier(out: TriMesh, frames: readonly Frame[], width: number, height: number): void {
  const w = width / 2;
  strip(out, frames, -w, w, height);
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i] as Frame;
    const b = frames[i + 1] as Frame;
    for (const side of [1, -1]) {
      const na = normalOf(a.tan);
      const nb = normalOf(b.tan);
      const pa = addScaled(a.p, na, side * w);
      const pb = addScaled(b.p, nb, side * w);
      const nx = side * (na.x + nb.x) * 0.5;
      const nz = side * (na.y + nb.y) * 0.5;
      // Two triangles, wound so they face outwards.
      const lo = H_ASPHALT;
      if (side < 0) {
        out.raw(pa.x, lo, pa.y, pb.x, height, pb.y, pb.x, lo, pb.y, nx, 0, nz);
        out.raw(pa.x, lo, pa.y, pa.x, height, pa.y, pb.x, height, pb.y, nx, 0, nz);
      } else {
        out.raw(pa.x, lo, pa.y, pb.x, lo, pb.y, pb.x, height, pb.y, nx, 0, nz);
        out.raw(pa.x, lo, pa.y, pb.x, height, pb.y, pa.x, height, pa.y, nx, 0, nz);
      }
    }
  }
}

/** Fills a simple polygon (ear clipping). */
function polygon(out: TriMesh, outline: readonly Vec2[], h: number): void {
  const pts: Vector2[] = [];
  for (const p of outline) {
    const last = pts[pts.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-4 && Math.abs(last.y - p.y) < 1e-4) continue;
    pts.push(new Vector2(p.x, p.y));
  }
  const first = pts[0];
  const lastP = pts[pts.length - 1];
  if (first && lastP && pts.length > 1 && first.distanceTo(lastP) < 1e-4) pts.pop();
  if (pts.length < 3) return;
  const tris = ShapeUtils.triangulateShape(pts, []);
  for (const [i, j, k] of tris as [number, number, number][]) {
    out.tri(pts[i] as Vector2, pts[j] as Vector2, pts[k] as Vector2, h);
  }
}
