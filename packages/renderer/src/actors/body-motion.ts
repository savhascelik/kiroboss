import type { WeaponFamily } from '@kiro-boss/protocol';
/** How the spirit's body carries a strike: twist about +y, forward lean, vertical squash, arm presence. */
export interface BodyMotion {
  /** Radians about the body's up axis. */
  twist: number;
  /** Radians about the body's right axis; positive leans into the strike. */
  lean: number;
  /** Share taken off the body's height; negative stretches it. */
  squash: number;
  /** 0..1: how far the arms have grown out to hold the weapon. */
  arms: number;
}
/** Wind-up twist amplitude per weapon family; the strike swings through to 1.15 x this. */
export const BODY_TWIST: Readonly<Record<WeaponFamily, number>> = { hammer: 0.55, crescent: 0.7, daggers: 0.35, lance: 0.4 };
const BODY_LEAN: Readonly<Record<WeaponFamily, number>> = { hammer: 0.26, crescent: 0.18, daggers: 0.14, lance: 0.3 };
const SQUASH = 0.1;
/** Share of the swing the strike itself takes after the hit point. */
const STRIKE_SPAN = 0.22;
const THROUGH = 1.15;
const ARMS_IN = 0.12;
const ARMS_OUT = 0.85;
const REST: BodyMotion = { twist: 0, lean: 0, squash: 0, arms: 0 };
function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}
function smooth(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}
/** Half linear, half smoothstep: eased ends without a steep middle. */
function swing(t: number): number {
  return 0.5 * clamp01(t) + 0.5 * smooth(t);
}
/** Twist as a share of the family amplitude at swing progress p (hit at `hitAt`). */
function twistShare(p: number, hitAt: number): number {
  const hit = Math.max(0.05, Math.min(0.7, hitAt));
  if (p < hit) {
    const x = p / hit;
    return -x * x;
  }
  if (p < hit + STRIKE_SPAN) return -1 + (1 + THROUGH) * swing((p - hit) / STRIKE_SPAN);
  const rest = Math.max(0.05, 1 - hit - STRIKE_SPAN);
  return THROUGH * (1 - smooth((p - hit - STRIKE_SPAN) / rest));
}
/**
 * The body drives the strike: a wind-up twist away from the target, the strike swinging
 * through past centre, then a settle back by the end. `p` is swing progress 0..1, or below 0
 * when the hero is not striking. Arms grow in over the first 12% and melt away over the last 15%.
 */
export function bodyMotion(family: WeaponFamily, p: number, hitAt: number): BodyMotion {
  if (p < 0) return REST;
  const share = twistShare(Math.min(1, p), hitAt);
  const arms = p < ARMS_IN ? p / ARMS_IN : p <= ARMS_OUT ? 1 : Math.max(0, 1 - (p - ARMS_OUT) / (1 - ARMS_OUT));
  return {
    twist: share * BODY_TWIST[family],
    lean: share * BODY_LEAN[family],
    squash: -share * SQUASH,
    arms: Math.min(1, arms),
  };
}
