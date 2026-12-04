import type { FoeAttack, Vec2 } from '../types.js';

/** Smallest signed difference between two angles, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

function unit(x: number, z: number, fallback: Vec2): Vec2 {
  const len = Math.hypot(x, z);
  return len > 1e-6 ? { x: x / len, z: z / len } : fallback;
}

function along(attack: FoeAttack): Vec2 {
  return { x: Math.sin(attack.facing), z: Math.cos(attack.facing) };
}

/** True when `p` lies inside the attack's ground shape, grown by `margin`. */
export function insideAttack(attack: FoeAttack, p: Vec2, margin = 0): boolean {
  const dx = p.x - attack.x;
  const dz = p.z - attack.z;
  switch (attack.shape) {
    case 'circle':
      return Math.hypot(dx, dz) <= attack.radius + margin;
    case 'cone': {
      const d = Math.hypot(dx, dz);
      if (d > attack.radius + margin) return false;
      if (d <= margin) return true;
      return Math.abs(angleDiff(Math.atan2(dx, dz), attack.facing)) <= attack.halfAngle + Math.atan2(margin, d);
    }
    case 'line': {
      const dir = along(attack);
      const fwd = dx * dir.x + dz * dir.z;
      const side = dx * dir.z - dz * dir.x;
      return fwd >= -margin && fwd <= attack.length + margin && Math.abs(side) <= attack.halfWidth + margin;
    }
    case 'volley':
      return attack.points.some((q) => Math.hypot(p.x - q.x, p.z - q.z) <= attack.radius + margin);
  }
}

/** Sideways unit vector off the attack axis, on the side `p` already is. */
function sideways(attack: FoeAttack, dx: number, dz: number): Vec2 {
  const dir = along(attack);
  const right = { x: dir.z, z: -dir.x };
  const s = dx * right.x + dz * right.z >= 0 ? 1 : -1;
  return { x: right.x * s, z: right.z * s };
}

/** Unit direction that leaves the attack shape fastest from `p`. */
export function escapeDirection(attack: FoeAttack, p: Vec2): Vec2 {
  const dx = p.x - attack.x;
  const dz = p.z - attack.z;
  const back = { x: -Math.sin(attack.facing), z: -Math.cos(attack.facing) };
  switch (attack.shape) {
    case 'circle':
      return unit(dx, dz, back);
    case 'cone':
    case 'line':
      return sideways(attack, dx, dz);
    case 'volley': {
      let best: Vec2 | null = null;
      let bestD = Infinity;
      for (const q of attack.points) {
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
      return best ? unit(p.x - best.x, p.z - best.z, back) : back;
    }
  }
}
