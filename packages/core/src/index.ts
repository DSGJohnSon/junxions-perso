/**
 * @junxions/core: pure, deterministic game logic shared by the web app, CI tools
 * and the future server. No DOM, no runtime dependencies (CAHIER_DES_CHARGES.md §10).
 */

export * as vec from './math/vec2';
export type { Vec2 } from './math/vec2';
export { vec2 } from './math/vec2';

export {
  ARC_SAMPLES,
  buildArcLengthTable,
  derivQuad,
  evalQuad,
  pointAtDistance,
  quadArcLength,
  quadBezier,
  splitQuad,
  tAtDistance,
} from './math/bezier';
export type { ArcLengthTable, QuadBezier } from './math/bezier';

export { Sfc32, seedFromString } from './math/prng';
export type { Sfc32State } from './math/prng';

export {
  FNV_OFFSET_BASIS,
  FNV_PRIME,
  Hasher,
  hashBytes,
  hashNumbers,
  hashString,
  hashToHex,
} from './math/hash';
