import { FEED, type Foe } from '@kiro-boss/game-engine';

/** Body pose of a foe winding up: lean (radians about its own x, + = toward its face), squash and lift. */
export interface WindupPose {
  lean: number;
  squash: number;
  lift: number;
}

const REST: WindupPose = { lean: 0, squash: 0, lift: 0 };

/**
 * While an attack winds up the foe rocks back and squats, then snaps forward in the
 * last 15 % of the wind-up. The boss slam also rises before it falls.
 */
export function windupPose(foe: Foe): WindupPose {
  const attack = foe.attack;
  if (!attack || foe.frozen > 0 || !(attack.duration > 0)) return REST;
  const p = Math.min(1, Math.max(0, attack.t / attack.duration));
  const coil = p < 0.85 ? p / 0.85 : 1 - (p - 0.85) / 0.15;
  const lean = p < 0.85 ? -0.22 * coil : -0.22 + 0.55 * ((p - 0.85) / 0.15);
  const lift = attack.kind === 'slam' ? p * p * 0.9 : 0;
  return { lean, squash: 0.14 * coil, lift };
}

/** How fed a thief is on stolen Code, 0..1. */
export function feedLevel(foe: Foe): number {
  return Math.min(1, Math.max(0, foe.stolen / FEED.full));
}
