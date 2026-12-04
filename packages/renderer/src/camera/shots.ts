import type { Foe, Vec2, World } from '@kiro-boss/game-engine';
/** Where the camera wants to be: a ground focus, a distance, the yaw it looks from and a height ratio. */
export interface Framing {
  x: number;
  z: number;
  distance: number;
  /** Direction from the focus toward the camera, radians. */
  yaw: number;
  /** Camera height as a share of the distance. */
  height: number;
}
/** Three-quarter rear view: close enough to "behind" to follow, open enough to see the hero's face. */
export const YAW_OFFSET = 0.7;
/** The default wide follow shot. */
export const FOLLOW = { distance: 14, height: 0.58, boss: 16.5, resting: 16.5 } as const;
/** Shots change at most once per this many seconds (world swaps excepted). */
export const SHOT_GAP_SECONDS = 3;
/** Upper bound for the damping rate of shot transitions (per second): changes stay slow. */
export const MAX_DAMP_RATE = 0.9;
export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}
/** Duel camera distance: grows with the spirits' distance, clamped to 10..22. */
export function duelDistance(gap: number): number {
  return clamp(9 + 0.9 * gap, 10, 22);
}
/** Boss camera distance: pulls back far enough to keep the lead hero and the boss in frame. */
export function bossDistance(gap: number): number {
  return clamp(13 + 0.75 * gap, 16, 26);
}
/** Yaw that looks along the harvest's march from behind it. */
export function marchYaw(march: number): number {
  return march + Math.PI + YAW_OFFSET;
}
/** Focus of the follow shot: the lead hero, leaning toward nearby foes (bosses count triple). */
export function followFocus(lead: Vec2 | null, foes: readonly Foe[]): Vec2 {
  if (!lead) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  let n = 0;
  for (const foe of foes) {
    if (foe.phase === 'dying') continue;
    if (Math.hypot(foe.pos.x - lead.x, foe.pos.z - lead.z) > 14) continue;
    const w = foe.kind === 'boss' ? 3 : 1;
    sx += foe.pos.x * w;
    sz += foe.pos.z * w;
    n += w;
  }
  if (n === 0) return { x: lead.x, z: lead.z };
  return { x: lead.x + (sx / n - lead.x) * 0.3, z: lead.z + (sz / n - lead.z) * 0.3 };
}
export function followFraming(world: World, lead: Vec2 | null, spin: number): Framing {
  const focus = followFocus(lead, world.foes);
  const resting = !world.running && world.timeScale < 0.5;
  const hasBoss = world.foes.some((f) => f.kind === 'boss' && f.phase !== 'dying');
  const distance = resting ? FOLLOW.resting : hasBoss ? FOLLOW.boss : FOLLOW.distance;
  return { ...focus, distance, yaw: marchYaw(world.march) + spin, height: FOLLOW.height };
}
/** Pulled back to frame the lead hero and a rising boss together. */
export function bossFraming(world: World, lead: Vec2 | null, boss: Vec2): Framing {
  const from = lead ?? boss;
  const gap = Math.hypot(boss.x - from.x, boss.z - from.z);
  return {
    x: (from.x + boss.x) / 2,
    z: (from.z + boss.z) / 2,
    distance: bossDistance(gap),
    yaw: marchYaw(world.march),
    height: 0.62,
  };
}
/**
 * Keeps both duel spirits in frame: centered between them, looking across their axis from
 * behind the local spirit (a three-quarter angle so neither hides the other).
 */
export function duelFraming(local: Vec2, other: Vec2, previousYaw: number): Framing {
  const dx = local.x - other.x;
  const dz = local.z - other.z;
  const gap = Math.hypot(dx, dz);
  const yaw = gap > 0.05 ? Math.atan2(dx, dz) + 0.55 : previousYaw;
  return { x: (local.x + other.x) / 2, z: (local.z + other.z) / 2, distance: duelDistance(gap), yaw, height: 0.5 };
}
/** A slow, low orbit around a fallen spirit (knockout replay). `t` is seconds into the orbit. */
export function orbitFraming(target: Vec2, startYaw: number, t: number): Framing {
  return { x: target.x, z: target.z, distance: 7.5, yaw: startYaw + t * 0.3, height: 0.3 };
}
