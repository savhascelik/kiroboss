/** Stable hash of an integer cell and a salt, in [0, 1). */
export function cellHash(ix: number, iz: number, salt: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise over cells, in [0, 1). */
export function cellNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = cellHash(ix, iz, 99);
  const b = cellHash(ix + 1, iz, 99);
  const c = cellHash(ix, iz + 1, 99);
  const d = cellHash(ix + 1, iz + 1, 99);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Stable hash of any integer id, in [0, 1). Used for purely cosmetic variation. */
export function idHash(id: number, salt = 0): number {
  return cellHash(id, salt, 7);
}
