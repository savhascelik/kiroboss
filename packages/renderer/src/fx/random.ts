import { seeded } from '../textures.js';

/**
 * Cosmetic randomness for effects (particle spread, sparkle timing).
 * Seeded so two renderers fed the same frames draw the same thing; it never touches game state.
 */
const next = seeded(20261031);

export function rand(): number {
  return next();
}

/** Uniform value in [-spread/2, spread/2]. */
export function jitter(spread: number): number {
  return (next() - 0.5) * spread;
}
