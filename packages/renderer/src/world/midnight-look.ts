import { PALETTE } from '../palette.js';

/** Fog density at dusk and at full midnight. */
export const FOG_DUSK = 0.034;
export const FOG_MIDNIGHT = 0.05;
/** Light intensity factor at full midnight (dusk is 1). */
export const MIDNIGHT_LIGHT = 0.6;

/** How the scene looks at a midnight amount: fog, light color and scale, ember opacity. */
export interface MidnightLook {
  fogDensity: number;
  fogColor: number;
  sunColor: number;
  hemiColor: number;
  /** Factor applied to the sun and hemisphere intensities. */
  lightScale: number;
  emberOpacity: number;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** Per-channel blend of two 0xRRGGBB colors. */
export function mixColor(a: number, b: number, t: number): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (a >> shift) & 255;
    const cb = (b >> shift) & 255;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return out;
}

/** Pure look for `amount` in 0..1 (0 = autumn dusk, 1 = midnight: denser fog, cool blue light, dim embers). */
export function midnightLook(amount: number): MidnightLook {
  const t = clamp01(amount);
  // Ease so the change starts gently and settles gently.
  const e = t * t * (3 - 2 * t);
  return {
    fogDensity: FOG_DUSK + (FOG_MIDNIGHT - FOG_DUSK) * e,
    fogColor: mixColor(PALETTE.fog, PALETTE.midnightFog, e),
    sunColor: mixColor(PALETTE.sunLight, PALETTE.midnightLight, e),
    hemiColor: mixColor(PALETTE.hemiSky, PALETTE.midnightSky, e),
    lightScale: 1 + (MIDNIGHT_LIGHT - 1) * e,
    emberOpacity: 0.7 - 0.45 * e,
  };
}
