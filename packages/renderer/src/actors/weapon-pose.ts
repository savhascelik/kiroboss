import type { Technique, WeaponFamily } from '@kiro-boss/protocol';
export interface WeaponPose {
  /** Pivot rotation around the hero's up axis; 0 points the weapon forward. */
  yaw: number;
  /** Pivot rotation around the hero's right axis; negative raises the tip. */
  pitch: number;
  /** Distance of the grip from the body. */
  reach: number;
  /** Spin around the weapon's own axis. */
  roll: number;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}
function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
function pose(yaw: number, pitch: number, reach: number, roll = 0): WeaponPose {
  return { yaw, pitch, reach, roll };
}
/** Held between strikes: each weapon has its own carry. */
function idlePose(weapon: WeaponFamily, now: number, resting: boolean): WeaponPose {
  const sway = Math.sin(now * 1.2) * 0.08;
  const bob = Math.sin(now * 1.7) * 0.06;
  switch (weapon) {
    case 'hammer':
      return resting ? pose(-1.7, 1.3, 0.45) : pose(-1.55 + sway, 0.95 + bob, 0.46);
    case 'crescent':
      return resting ? pose(-1.65, 1.15, 0.5) : pose(-1.45 + sway, 0.5 + bob, 0.52);
    case 'daggers':
      return resting ? pose(-1.7, 1.2, 0.42) : pose(-1.25 + sway, 0.35 + bob, 0.46);
    case 'lance':
      return resting ? pose(-1.5, 1.0, 0.5) : pose(-0.95 + sway, -0.3 + bob, 0.5);
  }
}
/** The weapon family's own swing: overhead slam, flowing arc, quick cross, long thrust. */
function familySwing(weapon: WeaponFamily, p: number, side: number): WeaponPose {
  switch (weapon) {
    case 'hammer':
      if (p < 0.45) return pose(0, lerp(0.9, -2.4, smooth(p / 0.45)), 0.42);
      return pose(0, lerp(-2.4, 0.85, smooth((p - 0.45) / 0.18)), 0.6);
    case 'crescent': {
      if (p < 0.3) return pose(lerp(-1.45, -2.4, p / 0.3) * side, lerp(0.5, -0.25, p / 0.3), 0.55);
      const t = smooth((p - 0.3) / 0.4);
      return pose(lerp(-2.4, 2.1, t) * side, lerp(-0.25, 0.18, t), 0.6, t * 0.6 * side);
    }
    case 'daggers': {
      const t = smooth(p / 0.7);
      return pose(lerp(-1.7, 1.7, t) * side, 0.05, 0.55);
    }
    case 'lance':
      if (p < 0.4) return pose(lerp(-1.2, 0, p / 0.4), 0.04, lerp(0.52, 0.35, p / 0.4));
      if (p < 0.65) return pose(0, 0.04, lerp(0.35, 1.25, smooth((p - 0.4) / 0.12)), (p - 0.4) * 8);
      return pose(0, 0.04, lerp(1.25, 0.52, (p - 0.65) / 0.35), 2);
  }
}
/** Third hit of the combo: the weapon's heaviest move. */
function finisher(weapon: WeaponFamily, p: number): WeaponPose {
  switch (weapon) {
    case 'hammer':
    case 'crescent':
      if (p < 0.5) return pose(0, lerp(0.6, -2.7, smooth(p / 0.5)), 0.45, 0);
      return pose(0, lerp(-2.7, 1.05, smooth((p - 0.5) / 0.16)), 0.7);
    case 'daggers': {
      const t = smooth(p / 0.6);
      return pose(lerp(-2.4, 2.4, t), lerp(-0.4, 0.2, t), 0.6, t * 6);
    }
    case 'lance':
      if (p < 0.35) return pose(lerp(-1.4, 0, p / 0.35), -0.05, lerp(0.5, 0.3, p / 0.35));
      return pose(0, 0.04, lerp(0.3, 1.6, smooth((p - 0.35) / 0.2)) - Math.max(0, p - 0.7) * 3, p * 14);
  }
}
/**
 * Where the weapon sits for a strike at swing progress `p` (-1 when not striking).
 * The family picks the base swing; the technique (from the tool category) reshapes it.
 */
export function weaponPose(
  weapon: WeaponFamily,
  technique: Technique,
  combo: number,
  p: number,
  strikes: number,
  now: number,
  resting: boolean,
): WeaponPose {
  if (p < 0) return idlePose(weapon, now, resting);
  const side = (technique === 'combo' ? combo : strikes) % 2 === 0 ? 1 : -1;
  switch (technique) {
    case 'combo':
      return combo >= 2 ? finisher(weapon, p) : familySwing(weapon, p, side);
    case 'probe': {
      // A quick probing jab: out and back, small and precise.
      const out = p < 0.4 ? smooth(p / 0.4) : 1 - smooth((p - 0.4) / 0.6);
      return pose(-0.15 * side, 0.12, 0.45 + out * (weapon === 'lance' ? 0.9 : 0.5));
    }
    case 'dashCut': {
      // Held low behind, then one wide horizontal cut through the target.
      const t = smooth((p - 0.15) / 0.5);
      return pose(lerp(-2.7, 2.7, t) * side, 0.35, 0.62, t * side);
    }
    case 'throw':
      // Wind-up; the flight itself is drawn by the weapon view.
      if (p < 0.4) return pose(lerp(-1.4, -2.3, p / 0.4), lerp(0.3, -0.9, p / 0.4), 0.5);
      return pose(0, 0, 0.55, p * 20);
    case 'pillars':
      // Raised high, then driven into the ground to call the ice.
      if (p < 0.5) return pose(-0.2, lerp(0.4, -2.5, smooth(p / 0.5)), 0.45);
      return pose(0, lerp(-2.5, 1.35, smooth((p - 0.5) / 0.15)), 0.75);
    case 'spectral':
    case 'basic':
      return familySwing(weapon, p, side);
  }
}
