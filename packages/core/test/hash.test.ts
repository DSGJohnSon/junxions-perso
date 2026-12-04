import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { Hasher, hashBytes, hashNumbers, hashString, hashToHex } from '../src';

// TextEncoder exists in Node and browsers; core itself has no DOM or Node types.
declare const TextEncoder: { new (): { encode(input: string): Uint8Array } };

describe('FNV-1a 32-bit hash', () => {
  it('matches the standard FNV-1a test vectors', () => {
    expect(hashToHex(hashString(''))).toBe('811c9dc5');
    expect(hashToHex(hashString('a'))).toBe('e40c292c');
    expect(hashToHex(hashString('foobar'))).toBe('bf9cf968');
  });

  // Golden values: frozen. Golden replays rely on them (§10.4, rule 5).
  it('produces the frozen string hashes', () => {
    expect(hashToHex(hashString('Junxions'))).toBe('ff265ed9');
    expect(hashToHex(hashString('Carrefour de la Croix-Blanche'))).toBe('1b09f6e1');
    expect(hashToHex(hashString('é'))).toBe('1e9de8c1');
    expect(hashToHex(hashString('🚗'))).toBe('6aa769cb');
  });

  it('produces the frozen number hashes', () => {
    expect(hashToHex(hashNumbers([]))).toBe('4b95f515');
    expect(hashToHex(hashNumbers([0, 1, -1, 0.5, 1e300]))).toBe('b01e07b3');
    expect(hashToHex(hashNumbers([0]))).toBe('0eaff284');
    expect(hashToHex(hashNumbers([-0]))).toBe('8eaf2904');
  });

  it('hashes every NaN alike', () => {
    expect(hashNumbers([NaN])).toBe(hashNumbers([Number.NaN]));
    expect(hashNumbers([NaN])).toBe(hashNumbers([0 / 0]));
  });

  it('is incremental: feeding parts equals feeding the whole', () => {
    const h = new Hasher().string('Croix-').string('Blanche').digest();
    expect(h).toBe(hashString('Croix-Blanche'));
  });

  it('property: hashString equals the hash of the UTF-8 bytes', () => {
    const encoder = new TextEncoder();
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'grapheme' }), fc.string({ unit: 'binary' })), (s) => {
        expect(hashString(s)).toBe(hashBytes(encoder.encode(s)));
      }),
      { numRuns: 500 },
    );
  });

  it('property: results are unsigned 32-bit integers', () => {
    fc.assert(
      fc.property(fc.array(fc.double()), (values) => {
        const h = hashNumbers(values);
        expect(Number.isInteger(h) && h >= 0 && h <= 0xffffffff).toBe(true);
      }),
    );
  });
});
