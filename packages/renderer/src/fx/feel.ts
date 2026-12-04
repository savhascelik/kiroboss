/** Camera shakes weaker than this are dropped: only strong hits move the camera. */
export const STRONG_SHAKE = 0.2;
/** Share of glow particles kept, so the scene reads clearer with fewer sparks. */
export const GLOW_COUNT_SCALE = 0.55;
/** Brightness of the additive glow particles. */
export const GLOW_ALPHA = 0.75;
/** Impact flashes alive at once; a new one drops the oldest. */
export const MAX_FLASHES = 3;
/** A glow particle count after the quieter scaling, never below one. */
export function glowCount(n: number): number {
  return Math.max(1, Math.round(n * GLOW_COUNT_SCALE));
}
