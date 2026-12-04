import { Sfc32 } from '@junxions/core';
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';

import { BOCAGE_DAY } from './palette';

/** Seed of the M0 placeholder hamlet. Proves the @junxions/core workspace link. */
const PLACEHOLDER_SEED = 'junxions-m0';
const HOUSE_COUNT = 5;
const TREE_COUNT = 9;

/**
 * A tiny seeded hamlet (instanced houses and trees) to show light and shadows on
 * the empty M0 ground. Placeholder only: the real decor comes from core/gen/decor.
 */
export function createPlaceholderHamlet(): { group: Group; dispose: () => void } {
  const rng = Sfc32.fromString(PLACEHOLDER_SEED);
  const group = new Group();
  group.name = 'placeholder-hamlet';

  const wallGeo = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // Unit gable roof: triangular prism, ridge along X, base 1 x 1 at y = 0, apex at y = 1.
  const roofGeo = new CylinderGeometry(0.5, 0.5, 1, 3, 1)
    .rotateX(-Math.PI / 2)
    .rotateY(Math.PI / 2)
    .translate(0, 0.25, 0)
    .scale(1, 4 / 3, 2 / Math.sqrt(3));
  const crownGeo = new IcosahedronGeometry(1, 1);
  const trunkGeo = new CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0);

  const wallMat = new MeshLambertMaterial({ color: BOCAGE_DAY.wall });
  const roofMat = new MeshLambertMaterial({ color: BOCAGE_DAY.slate, flatShading: true });
  const crownMat = new MeshLambertMaterial({ color: BOCAGE_DAY.foliage, flatShading: true });
  const trunkMat = new MeshLambertMaterial({ color: BOCAGE_DAY.trunk });

  const walls = new InstancedMesh(wallGeo, wallMat, HOUSE_COUNT);
  const roofs = new InstancedMesh(roofGeo, roofMat, HOUSE_COUNT);
  const crowns = new InstancedMesh(crownGeo, crownMat, TREE_COUNT);
  const trunks = new InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);

  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  const up = new Vector3(0, 1, 0);

  // Houses: one per slot along a lane north-east of the origin, so they never overlap.
  for (let i = 0; i < HOUSE_COUNT; i++) {
    const w = rng.nextRange(9, 12);
    const d = rng.nextRange(6, 7.5);
    const h = rng.nextRange(4.5, 6);
    const gableEnd = rng.nextInt(0, 3) === 0;
    q.setFromAxisAngle(up, gableEnd ? Math.PI / 2 : 0);
    const side = i % 2 === 0 ? -1 : 1;
    p.set(12 + i * 15 + rng.nextRange(-1.5, 1.5), 0, -34 + side * rng.nextRange(7, 10));
    walls.setMatrixAt(i, m.compose(p, q, s.set(w, h, d)));
    p.y = h;
    roofs.setMatrixAt(i, m.compose(p, q, s.set(w + 0.6, d * 0.45, d + 0.8)));
  }

  // Trees: scattered around the hamlet and along a virtual hedge line.
  for (let i = 0; i < TREE_COUNT; i++) {
    const r = rng.nextRange(3, 4.6);
    const trunkH = rng.nextRange(2, 3);
    const x = rng.nextRange(-60, 70);
    const z = rng.nextRange(10, 48) * (rng.nextInt(0, 2) === 0 ? 1 : -1.4);
    q.identity();
    trunks.setMatrixAt(i, m.compose(p.set(x, 0, z), q, s.set(0.45, trunkH, 0.45)));
    crowns.setMatrixAt(i, m.compose(p.set(x, trunkH + r * 0.8, z), q, s.set(r, r * 0.9, r)));
  }

  for (const mesh of [walls, roofs, crowns, trunks]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  return {
    group,
    dispose: () => {
      for (const g of [wallGeo, roofGeo, crownGeo, trunkGeo]) g.dispose();
      for (const mat of [wallMat, roofMat, crownMat, trunkMat]) mat.dispose();
      for (const mesh of [walls, roofs, crowns, trunks]) mesh.dispose();
    },
  };
}
