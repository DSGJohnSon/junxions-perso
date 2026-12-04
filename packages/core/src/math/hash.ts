/**
 * Deterministic 32-bit hashing (FNV-1a), used for seeds and, later, for hashing
 * simulation state in golden replays (CAHIER_DES_CHARGES.md §10.4, rule 5).
 *
 * Strings are hashed as their UTF-8 bytes (lone surrogates become U+FFFD, like
 * TextEncoder), so hashString matches the standard FNV-1a 32-bit test vectors.
 * Numbers are hashed through their IEEE-754 float64 bits, little-endian.
 */

export const FNV_OFFSET_BASIS = 0x811c9dc5;
export const FNV_PRIME = 0x01000193;

const scratchView = new DataView(new ArrayBuffer(8));

/** Incremental FNV-1a 32-bit hasher. Feed values in a stable order. */
export class Hasher {
  private h: number = FNV_OFFSET_BASIS;

  /** Feeds one byte (the low 8 bits of b). */
  byte(b: number): this {
    this.h = Math.imul(this.h ^ (b & 0xff), FNV_PRIME) >>> 0;
    return this;
  }

  bytes(bytes: ArrayLike<number>): this {
    for (let i = 0; i < bytes.length; i++) this.byte(bytes[i] as number);
    return this;
  }

  /** Feeds an unsigned 32-bit integer as 4 little-endian bytes. */
  uint32(n: number): this {
    const v = n >>> 0;
    return this.byte(v)
      .byte(v >>> 8)
      .byte(v >>> 16)
      .byte(v >>> 24);
  }

  /** Feeds a float64 as its 8 little-endian IEEE-754 bytes. All NaNs hash alike. */
  float64(n: number): this {
    if (Number.isNaN(n)) return this.uint32(0x00000000).uint32(0x7ff80000);
    scratchView.setFloat64(0, n, true);
    return this.uint32(scratchView.getUint32(0, true)).uint32(scratchView.getUint32(4, true));
  }

  /** Feeds a string as UTF-8 bytes. */
  string(s: string): this {
    for (let i = 0; i < s.length; i++) {
      let cp = s.charCodeAt(i);
      if (cp >= 0xd800 && cp <= 0xdbff) {
        const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
        if (next >= 0xdc00 && next <= 0xdfff) {
          cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
          i++;
        } else {
          cp = 0xfffd;
        }
      } else if (cp >= 0xdc00 && cp <= 0xdfff) {
        cp = 0xfffd;
      }
      if (cp < 0x80) {
        this.byte(cp);
      } else if (cp < 0x800) {
        this.byte(0xc0 | (cp >> 6)).byte(0x80 | (cp & 0x3f));
      } else if (cp < 0x10000) {
        this.byte(0xe0 | (cp >> 12))
          .byte(0x80 | ((cp >> 6) & 0x3f))
          .byte(0x80 | (cp & 0x3f));
      } else {
        this.byte(0xf0 | (cp >> 18))
          .byte(0x80 | ((cp >> 12) & 0x3f))
          .byte(0x80 | ((cp >> 6) & 0x3f))
          .byte(0x80 | (cp & 0x3f));
      }
    }
    return this;
  }

  /** Current hash as an unsigned 32-bit integer. The hasher can keep being fed. */
  digest(): number {
    return this.h;
  }
}

/** FNV-1a 32-bit hash of raw bytes. */
export function hashBytes(bytes: ArrayLike<number>): number {
  return new Hasher().bytes(bytes).digest();
}

/** FNV-1a 32-bit hash of the UTF-8 encoding of s. */
export function hashString(s: string): number {
  return new Hasher().string(s).digest();
}

/** FNV-1a 32-bit hash of a sequence of float64 values (length is mixed in first). */
export function hashNumbers(values: ArrayLike<number>): number {
  const h = new Hasher().uint32(values.length);
  for (let i = 0; i < values.length; i++) h.float64(values[i] as number);
  return h.digest();
}

/** Formats a 32-bit hash as 8 lowercase hex digits. */
export function hashToHex(h: number): string {
  return (h >>> 0).toString(16).padStart(8, '0');
}
