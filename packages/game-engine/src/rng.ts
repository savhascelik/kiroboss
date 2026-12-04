/** Seeded mulberry32. The state is a plain number so a world stays serializable. */
export interface RngState {
  seed: number;
}

export function nextRandom(state: RngState): number {
  state.seed = (state.seed + 0x6d2b79f5) | 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function range(state: RngState, min: number, max: number): number {
  return min + (max - min) * nextRandom(state);
}

export function chance(state: RngState, p: number): boolean {
  return nextRandom(state) < p;
}

/** Stable 32-bit hash of a string (FNV-1a). */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
