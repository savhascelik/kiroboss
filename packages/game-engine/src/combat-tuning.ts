import type { AttackKind, AttackShape, FoeKind } from './types.js';
import { BOSS_SLAM_EVERY, BOSS_SLAM_RADIUS } from './tuning.js';

/** One attack a foe can wind up. Times are seconds; distances are ground units. */
export interface AttackSpec {
  kind: AttackKind;
  shape: AttackShape;
  /** Wind-up seconds between the telegraph and the hit. */
  windup: number;
  /** Seconds between one attack resolving and the next wind-up, picked by a pure hash. */
  every: readonly [number, number];
  /** Center distance to the nearest hero that starts a wind-up. */
  trigger: number;
  radius: number;
  length: number;
  halfWidth: number;
  halfAngle: number;
  /** Circle center ahead of the foe along its aim (bite). */
  ahead: number;
  /** Fixed stagger seconds (not fed). */
  stagger: number;
  /** Daze seconds, scaled up by how fed the foe is. */
  daze: number;
  /** Knockback speed; the slam uses its own falloff. */
  knock: number;
  /** Share of the hit hero's in-flight Code the foe takes. */
  steal: number;
  /** A hit resets the harvest combo. */
  comboBreak: boolean;
}

const BASE: Omit<AttackSpec, 'kind' | 'shape' | 'windup' | 'every' | 'trigger'> = {
  radius: 0,
  length: 0,
  halfWidth: 0,
  halfAngle: 0,
  ahead: 0,
  stagger: 0,
  daze: 0,
  knock: 0,
  steal: 0,
  comboBreak: false,
};

const BOSS_EVERY = [BOSS_SLAM_EVERY, BOSS_SLAM_EVERY] as const;

export const BOSS_SLAM: AttackSpec = {
  ...BASE,
  kind: 'slam',
  shape: 'circle',
  windup: 1.1,
  every: BOSS_EVERY,
  trigger: 14,
  radius: BOSS_SLAM_RADIUS,
  daze: 1.2,
  steal: 0.35,
  comboBreak: true,
};

const BOSS_SWEEP: AttackSpec = {
  ...BASE,
  kind: 'sweep',
  shape: 'cone',
  windup: 1.0,
  every: BOSS_EVERY,
  trigger: 14,
  radius: 5.5,
  halfAngle: 0.9,
  daze: 1.0,
  steal: 0.3,
  comboBreak: true,
};

const BOSS_ROLL: AttackSpec = {
  ...BASE,
  kind: 'roll',
  shape: 'line',
  windup: 1.2,
  every: BOSS_EVERY,
  trigger: 14,
  length: 10,
  halfWidth: 1.4,
  knock: 9,
  daze: 0.9,
  steal: 0.3,
  comboBreak: true,
};

/** The boss cycles these, starting at `look % 4`. */
export const BOSS_PATTERN: readonly AttackSpec[] = [BOSS_SLAM, BOSS_SWEEP, BOSS_SLAM, BOSS_ROLL];

export const FOE_ATTACKS: Partial<Record<FoeKind, readonly AttackSpec[]>> = {
  sprout: [{ ...BASE, kind: 'bite', shape: 'circle', windup: 0.45, every: [3.5, 5.5], trigger: 2.0, radius: 1.3, ahead: 0.7, stagger: 0.35 }],
  brute: [
    { ...BASE, kind: 'charge', shape: 'line', windup: 0.75, every: [5, 7], trigger: 7, length: 5.5, halfWidth: 0.9, knock: 8, stagger: 0.5, comboBreak: true },
  ],
  spitter: [{ ...BASE, kind: 'volley', shape: 'volley', windup: 0.7, every: [4, 6], trigger: 9, radius: 0.9, daze: 0.5, steal: 0.15 }],
  scarecrow: [{ ...BASE, kind: 'scythe', shape: 'cone', windup: 0.8, every: [4, 5.5], trigger: 3.4, radius: 2.8, halfAngle: 1.0, daze: 0.7, steal: 0.2 }],
  crow: [{ ...BASE, kind: 'swoop', shape: 'line', windup: 0.4, every: [3, 4], trigger: 6, length: 4, halfWidth: 0.6, stagger: 0.25 }],
  boss: BOSS_PATTERN,
};

/** A foe holding `full` stolen Code is fully fed and dazes up to (1 + dazeBonus)x. */
export const FEED = { full: 40, dazeBonus: 0.5 } as const;

/** Seconds a foe waits before checking again when no hero is in range. */
export const ATTACK_RETRY = 0.5;
