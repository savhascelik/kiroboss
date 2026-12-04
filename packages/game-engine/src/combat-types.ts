import type { RngState } from './rng.js';
import type { Vec2 } from './types.js';

/** What grew a foe: a real hook event, or the field's own life (worth essence, never Code). */
export type FoeSource = 'event' | 'field';

/** Event-less field life, driven only by simulated work time and its own seeded stream. */
export interface FieldState {
  /** Separate from `world.rng`, so field life never shifts the draws of event spawns. */
  rng: RngState;
  /** Seconds of work since the last prompt or tool event. */
  calm: number;
  /** Calm seconds at which the next sleeping field pumpkin wakes. */
  wakeAt: number;
  /** Seconds the world has run (Kiro working); frozen while stopped. */
  workTime: number;
  /** 0..1 eased midnight atmosphere. */
  midnight: number;
  /** Work time at which the current midnight ends; 0 = no midnight in progress. */
  midnightUntil: number;
  nextMidnight: number;
  surpriseAt: number;
}

/** What a foe winds up and lands on the heroes. */
export type AttackKind = 'bite' | 'charge' | 'volley' | 'scythe' | 'swoop' | 'slam' | 'sweep' | 'roll';
/** Ground area an attack covers once it resolves. */
export type AttackShape = 'circle' | 'cone' | 'line' | 'volley';

/** A telegraphed attack in progress, stored on its foe so the renderer reads it from the snapshot. */
export interface FoeAttack {
  kind: AttackKind;
  shape: AttackShape;
  /** Seconds since the wind-up began; the attack resolves at `duration`. */
  t: number;
  duration: number;
  /** Origin of the shape: circle center, cone apex or line start. */
  x: number;
  z: number;
  /** Radians, 0 = +z; the cone axis or line direction. */
  facing: number;
  /** Circle and cone radius, and the radius of each volley point. */
  radius: number;
  /** Line length. */
  length: number;
  /** Line half width. */
  halfWidth: number;
  /** Cone half angle in radians. */
  halfAngle: number;
  /** Volley impact centers. */
  points: Vec2[];
}

/** Per-hero dodge, daze and engagement state. Plain data so worlds stay cloneable. */
export interface HeroCombat {
  /** Seconds into the current dodge. */
  dodgeT: number;
  /** Seconds until the next dodge is allowed. */
  dodgeCd: number;
  dirX: number;
  dirZ: number;
  /** Seconds a hit staggers this hero for; 0 = the default stagger. */
  daze: number;
  /** Strikes left before the hero disengages from a big foe. */
  comboLeft: number;
  /** Seconds of orbiting left after a disengage. */
  disengageT: number;
  orbitSide: 1 | -1;
  /** The current dodge was perfect. */
  perfect: boolean;
}

/** Lifetime combat counters of a world. */
export interface CombatTotals {
  /** Code foes took from in-flight orbs. */
  stolen: number;
  /** Stolen Code that went back into orbs (harvested thief or a drop at the pause). */
  recovered: number;
  perfectDodges: number;
  hitsTaken: number;
}
