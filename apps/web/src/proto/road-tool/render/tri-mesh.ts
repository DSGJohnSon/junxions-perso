import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';

import type { Vec2 } from '../geom/v';

/**
 * A mesh of flat triangles rebuilt on demand. Buffers only grow (capacity
 * doubles), so rebuilding while the pointer moves does not churn the GPU.
 * Plane points (x, y) map to world (x, height, y).
 */
export class TriMesh {
  readonly mesh: Mesh;
  private readonly geometry = new BufferGeometry();
  private positions = new Float32Array(0);
  private normals = new Float32Array(0);
  private count = 0;

  constructor(material: Material, name: string) {
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.ensure(3 * 1024);
  }

  /** Starts a new build. */
  begin(): void {
    this.count = 0;
  }

  /** Adds a triangle facing up (+Y), whatever the winding of the input. */
  tri(a: Vec2, b: Vec2, c: Vec2, h: number): void {
    // Facing +Y in a y-up world with plane (x, z): (b - a) x (c - a) must have y > 0.
    const cy = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
    if (cy > 0) this.push(a, b, c, h);
    else this.push(a, c, b, h);
  }

  /** Quad a-b-c-d (in order around the quad). */
  quad(a: Vec2, b: Vec2, c: Vec2, d: Vec2, h: number): void {
    this.tri(a, b, c, h);
    this.tri(a, c, d, h);
  }

  /** Raw triangle with explicit 3D vertices and one normal (for vertical faces). */
  raw(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    nx: number,
    ny: number,
    nz: number,
  ): void {
    this.ensure(this.count + 3);
    const o = this.count * 3;
    const p = this.positions;
    p[o] = ax;
    p[o + 1] = ay;
    p[o + 2] = az;
    p[o + 3] = bx;
    p[o + 4] = by;
    p[o + 5] = bz;
    p[o + 6] = cx;
    p[o + 7] = cy;
    p[o + 8] = cz;
    const n = this.normals;
    for (let k = 0; k < 9; k += 3) {
      n[o + k] = nx;
      n[o + k + 1] = ny;
      n[o + k + 2] = nz;
    }
    this.count += 3;
  }

  private push(a: Vec2, b: Vec2, c: Vec2, h: number): void {
    this.raw(a.x, h, a.y, b.x, h, b.y, c.x, h, c.y, 0, 1, 0);
  }

  /** Uploads what was built since begin(). */
  end(): void {
    this.geometry.setDrawRange(0, this.count);
    const pos = this.geometry.getAttribute('position') as BufferAttribute;
    pos.needsUpdate = true;
    pos.clearUpdateRanges();
    pos.addUpdateRange(0, this.count * 3);
    const nrm = this.geometry.getAttribute('normal') as BufferAttribute;
    nrm.needsUpdate = true;
    nrm.clearUpdateRanges();
    nrm.addUpdateRange(0, this.count * 3);
    this.mesh.visible = this.count > 0;
  }

  private ensure(vertices: number): void {
    if (vertices * 3 <= this.positions.length) return;
    let cap = Math.max(3 * 1024, this.positions.length / 3);
    while (cap < vertices) cap *= 2;
    const pos = new Float32Array(cap * 3);
    pos.set(this.positions);
    const nrm = new Float32Array(cap * 3);
    nrm.set(this.normals);
    this.positions = pos;
    this.normals = nrm;
    this.geometry.setAttribute('position', new BufferAttribute(pos, 3));
    this.geometry.setAttribute('normal', new BufferAttribute(nrm, 3));
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
