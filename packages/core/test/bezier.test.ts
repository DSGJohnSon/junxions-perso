import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  ARC_SAMPLES,
  buildArcLengthTable,
  derivQuad,
  evalQuad,
  pointAtDistance,
  quadArcLength,
  quadBezier,
  splitQuad,
  tAtDistance,
  vec,
  vec2,
} from '../src';

const coord = fc.integer({ min: -200, max: 200 });
const point = fc.record({ x: coord, y: coord });
const curve = fc.tuple(point, point, point).map(([a, b, c]) => quadBezier(a, b, c));

describe('quadratic Bézier', () => {
  const c = quadBezier(vec2(0, 0), vec2(10, 20), vec2(30, 0));

  it('starts at p0 and ends at p2', () => {
    expect(evalQuad(c, 0)).toEqual(c.p0);
    expect(evalQuad(c, 1)).toEqual(c.p2);
  });

  it('has end tangents pointing to and from the control point', () => {
    expect(derivQuad(c, 0)).toEqual(vec.scale(vec.sub(c.p1, c.p0), 2));
    expect(derivQuad(c, 1)).toEqual(vec.scale(vec.sub(c.p2, c.p1), 2));
  });

  it('evaluates the midpoint of a symmetric curve', () => {
    expect(evalQuad(c, 0.5)).toEqual({ x: 12.5, y: 10 });
  });

  it('splits into two halves that meet on the curve', () => {
    const [left, right] = splitQuad(c, 0.25);
    const m = evalQuad(c, 0.25);
    expect(left.p0).toEqual(c.p0);
    expect(right.p2).toEqual(c.p2);
    expect(left.p2).toEqual(right.p0);
    expect(left.p2.x).toBeCloseTo(m.x, 12);
    expect(left.p2.y).toBeCloseTo(m.y, 12);
    // A point of the left half maps back onto the original curve.
    const onLeft = evalQuad(left, 0.5);
    const onCurve = evalQuad(c, 0.125);
    expect(onLeft.x).toBeCloseTo(onCurve.x, 12);
    expect(onLeft.y).toBeCloseTo(onCurve.y, 12);
  });

  it('gives a straight curve the length of its segment', () => {
    const straight = quadBezier(vec2(-3, 4), vec2(5, 10), vec2(13, 16));
    expect(quadArcLength(straight)).toBeCloseTo(20, 9);
    // Control point off-centre but still on the segment: same length.
    const skewed = quadBezier(vec2(0, 0), vec2(2, 0), vec2(10, 0));
    expect(quadArcLength(skewed)).toBeCloseTo(10, 9);
  });

  it('approximates a known curved length closely', () => {
    // Parabola y = x^2 for x in [0, 1]: exact length = sqrt(5)/2 + asinh(2)/4 = 1.4789428575...
    const parabola = quadBezier(vec2(0, 0), vec2(0.5, 0), vec2(1, 1));
    expect(quadArcLength(parabola)).toBeCloseTo(1.4789428575, 3);
  });

  it('builds a table with samples + 1 cumulative entries', () => {
    const table = buildArcLengthTable(c);
    expect(table.samples).toBe(ARC_SAMPLES);
    expect(table.cumulative).toHaveLength(ARC_SAMPLES + 1);
    expect(table.cumulative[0]).toBe(0);
    expect(table.cumulative[ARC_SAMPLES]).toBe(table.length);
    expect(() => buildArcLengthTable(c, 0)).toThrow(RangeError);
  });

  it('clamps point-at-distance to the curve ends', () => {
    const table = buildArcLengthTable(c);
    expect(pointAtDistance(table, -5)).toEqual(c.p0);
    expect(pointAtDistance(table, table.length + 5)).toEqual(c.p2);
  });

  it('walks a straight curve at constant speed', () => {
    const straight = quadBezier(vec2(0, 0), vec2(5, 0), vec2(10, 0));
    const table = buildArcLengthTable(straight);
    for (let s = 0; s <= 10; s += 0.5) {
      expect(pointAtDistance(table, s).x).toBeCloseTo(s, 9);
    }
  });

  it('property: point-at-distance is monotonic along the curve', () => {
    fc.assert(
      fc.property(
        curve,
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 2 }),
        (q, fractions) => {
          const table = buildArcLengthTable(q);
          const distances = fractions.map((f) => f * table.length).sort((a, b) => a - b);
          let prevT = -1;
          let prevS = -1;
          for (const s of distances) {
            const t = tAtDistance(table, s);
            expect(t).toBeGreaterThanOrEqual(0);
            expect(t).toBeLessThanOrEqual(1);
            expect(t).toBeGreaterThanOrEqual(prevT);
            // Arc length up to the returned point is non-decreasing too.
            const travelled = buildArcLengthTable(splitQuad(q, t)[0]).length;
            expect(travelled).toBeGreaterThanOrEqual(prevS - 1e-9);
            prevT = t;
            prevS = travelled;
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('property: arc length is at least the chord and at most the control polygon', () => {
    fc.assert(
      fc.property(curve, (q) => {
        const len = quadArcLength(q);
        const chord = vec.distance(q.p0, q.p2);
        const polygon = vec.distance(q.p0, q.p1) + vec.distance(q.p1, q.p2);
        expect(len).toBeGreaterThanOrEqual(chord - 1e-9);
        expect(len).toBeLessThanOrEqual(polygon + 1e-9);
      }),
      { numRuns: 500 },
    );
  });
});
