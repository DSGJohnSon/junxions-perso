/**
 * Road profiles of the prototype (PO decisions, design note 0001).
 * All roads are symmetric about their centre curve.
 */

export const LANE_WIDTH = 3.5;

export type RoadKind = 'locale' | 'nationale' | 'rapide' | 'oneway' | 'oneway-fast';

export interface RoadType {
  readonly kind: RoadKind;
  /** Lanes in the drawing direction (on the right-hand side of the centre curve). */
  readonly lanesFwd: number;
  /** Lanes in the opposite direction. 0 for one-way roads. */
  readonly lanesBwd: number;
  /** Central median width (Voie rapide), metres. */
  readonly median: number;
  /** Asphalt margin outside the outer lanes, metres. */
  readonly shoulder: number;
  /** Priority rank at junctions: the highest ranks get right of way. */
  readonly rank: number;
  /** Placeholder cost, per metre and per lane. */
  readonly costPerLaneMetre: number;
  /** "rapide" roads use longer dashes and larger curb radii. */
  readonly fast: boolean;
  /** Curb return radius at junction corners, metres. */
  readonly cornerRadius: number;
}

export interface RoadTypeId {
  readonly kind: RoadKind;
  /** Lane count for one-way kinds (1 to 3); ignored otherwise. */
  readonly lanes: number;
}

export function roadType(id: RoadTypeId): RoadType {
  const lanes = Math.min(3, Math.max(1, Math.round(id.lanes)));
  switch (id.kind) {
    case 'locale':
      return mk('locale', 1, 1, 0, 0.5, 1, false, 5);
    case 'nationale':
      return mk('nationale', 2, 2, 0, 0.6, 2, false, 7);
    case 'rapide':
      return mk('rapide', 2, 2, 3, 1.2, 3, true, 9);
    case 'oneway':
      return mk('oneway', lanes, 0, 0, 0.5, 1, false, 5);
    case 'oneway-fast':
      return mk('oneway-fast', lanes, 0, 0, 1.2, 2, true, 8);
  }
}

function mk(
  kind: RoadKind,
  lanesFwd: number,
  lanesBwd: number,
  median: number,
  shoulder: number,
  rank: number,
  fast: boolean,
  cornerRadius: number,
): RoadType {
  return {
    kind,
    lanesFwd,
    lanesBwd,
    median,
    shoulder,
    rank,
    costPerLaneMetre: 1,
    fast,
    cornerRadius,
  };
}

/** Total asphalt width. */
export function roadWidth(t: RoadType): number {
  return (t.lanesFwd + t.lanesBwd) * LANE_WIDTH + t.median + 2 * t.shoulder;
}

export function halfWidth(t: RoadType): number {
  return roadWidth(t) / 2;
}

export function isOneWay(t: RoadType): boolean {
  return t.lanesBwd === 0;
}

/** Placeholder cost of a road of the given length. */
export function roadCost(t: RoadType, lengthM: number): number {
  return Math.round(lengthM * (t.lanesFwd + t.lanesBwd) * t.costPerLaneMetre);
}

export function sameRoadType(a: RoadTypeId, b: RoadTypeId): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === 'oneway' || a.kind === 'oneway-fast' ? a.lanes === b.lanes : true;
}
