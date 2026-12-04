import type { FoeAttack } from '@kiro-boss/game-engine';

/** Which pooled ground mesh draws a telegraph part. */
export type TelegraphMesh = 'disc' | 'cone' | 'line';

/**
 * Placement of one ground marker. Meshes are built in the XZ plane around local +z, so
 * `yaw` (rotation about y) equals the attack facing (0 = +z).
 */
export interface TelegraphPart {
  mesh: TelegraphMesh;
  x: number;
  z: number;
  yaw: number;
  scaleX: number;
  scaleZ: number;
  /** Arc of a disc or cone in radians (2 pi for a full circle, 0 for a line). */
  thetaLength: number;
}

const FULL = Math.PI * 2;

/** Ground markers for an attack: one part for circle, cone and line; one per point for a volley. */
export function telegraphTransform(attack: FoeAttack): TelegraphPart[] {
  const { x, z, facing, radius } = attack;
  switch (attack.shape) {
    case 'circle':
      return [{ mesh: 'disc', x, z, yaw: facing, scaleX: radius, scaleZ: radius, thetaLength: FULL }];
    case 'cone':
      return [{ mesh: 'cone', x, z, yaw: facing, scaleX: radius, scaleZ: radius, thetaLength: 2 * attack.halfAngle }];
    case 'line': {
      // The plane is centered, so it sits at half its length along the facing.
      const half = attack.length / 2;
      return [{
        mesh: 'line',
        x: x + Math.sin(facing) * half,
        z: z + Math.cos(facing) * half,
        yaw: facing,
        scaleX: 2 * attack.halfWidth,
        scaleZ: attack.length,
        thetaLength: 0,
      }];
    }
    case 'volley':
      return attack.points.map((p) => ({ mesh: 'disc' as const, x: p.x, z: p.z, yaw: facing, scaleX: radius, scaleZ: radius, thetaLength: FULL }));
  }
}

/** How far the wind-up has filled the marker, 0..1. */
export function telegraphFill(attack: FoeAttack): number {
  if (!(attack.duration > 0)) return 1;
  return Math.min(1, Math.max(0, attack.t / attack.duration));
}

/** Seconds before the attack lands. */
export function telegraphRemaining(attack: FoeAttack): number {
  return Math.max(0, attack.duration - attack.t);
}
