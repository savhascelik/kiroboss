import type { StrikeStyle, ToolCategory } from '@kiro-boss/protocol';
import type { FoeKind } from './types.js';

export const TICK = 1 / 60;
export const MAX_FOES = 26;
export const FX_KEEP_SECONDS = 3;

export interface FoeSpec {
  hp: number;
  value: number;
  radius: number;
  speed: number;
  riseTime: number;
  dieTime: number;
}

export const FOES: Record<FoeKind, FoeSpec> = {
  sprout: { hp: 2, value: 8, radius: 0.55, speed: 0.9, riseTime: 0.9, dieTime: 0.55 },
  brute: { hp: 5, value: 20, radius: 0.95, speed: 0.45, riseTime: 1.3, dieTime: 0.7 },
  wisp: { hp: 2, value: 14, radius: 0.5, speed: 1.6, riseTime: 0.8, dieTime: 0.5 },
  boss: { hp: 26, value: 120, radius: 2.3, speed: 0, riseTime: 2.2, dieTime: 1.4 },
  spitter: { hp: 2, value: 14, radius: 0.6, speed: 0.5, riseTime: 0.9, dieTime: 0.55 },
  scarecrow: { hp: 6, value: 0, radius: 0.7, speed: 0.8, riseTime: 1.6, dieTime: 0.8 },
  crow: { hp: 1, value: 0, radius: 0.35, speed: 3.2, riseTime: 0.4, dieTime: 0.4 },
  /** Never a target and never holds Code; a later passing run crumbles it. */
  grave: { hp: 1, value: 0, radius: 0.6, speed: 0, riseTime: 1.4, dieTime: 0.9 },
};

export interface StyleSpec {
  damage: number;
  /** Swing duration in seconds; the hit lands at `hitAt` of it. */
  swing: number;
  hitAt: number;
  reach: number;
  /** Radius of splash damage around the target, 0 for single target. */
  splash: number;
}

export const STYLES: Record<StrikeStyle, StyleSpec> = {
  nova: { damage: 3, swing: 0.5, hitAt: 0.45, reach: 1.5, splash: 2.4 },
  blade: { damage: 2, swing: 0.34, hitAt: 0.4, reach: 1.6, splash: 0.9 },
  swift: { damage: 1, swing: 0.17, hitAt: 0.35, reach: 1.4, splash: 0 },
  lance: { damage: 2, swing: 0.36, hitAt: 0.5, reach: 2.6, splash: 0 },
};

export const HERO = {
  runSpeed: 5.2,
  dashSpeed: 21,
  dashTime: 0.17,
  dashCooldown: 0.8,
  dashMinDistance: 5.5,
  staggerTime: 0.55,
  wanderSpeed: 1.4,
  /** Heroes without a target closer than this push apart, at `separationRate` per second. */
  separation: 2.1,
  separationRate: 5,
  /** The tighter radius while a hero fights. */
  combatSeparation: 1.3,
  /** Idle spirits hold a slot on rings this far from the lead hero (inner ring, then each step out). */
  ringRadius: 3.2,
  ringStep: 1.3,
};

/** Which foe a tool category grows, and how many. */
export const CATEGORY_SPAWNS: Record<ToolCategory, { kind: FoeKind; count: number }> = {
  write: { kind: 'brute', count: 1 },
  read: { kind: 'sprout', count: 1 },
  shell: { kind: 'sprout', count: 2 },
  // Spitters are worth the same 14 Code a wisp was, so the Code of a stream is unchanged.
  web: { kind: 'spitter', count: 1 },
  mcp: { kind: 'spitter', count: 2 },
  workflow: { kind: 'sprout', count: 3 },
  other: { kind: 'sprout', count: 1 },
};

/** A surprise boss rises on this share of tool events, and always on a failing test. */
export const BOSS_CHANCE = 0.035;
export const BOSS_SLAM_EVERY = 3.4;
export const BOSS_SLAM_RADIUS = 4.2;
export const NOVA_COOLDOWN = 12;
export const NOVA_RADIUS = 7;
export const NOVA_FREEZE = 2.5;
export const EMPOWER_STRIKES = 4;

/** Code a write event adds on top of its brute's base value, per line written. */
export const CODE_PER_LINE = 0.5;
export const CODE_PER_LINE_CAP = 80;
export const CODE_PER_COMMIT = 40;
/** Line Code of one git contribution at Stop: lines x CODE_PER_LINE, capped here, plus CODE_PER_COMMIT each. */
export const GIT_LINE_CODE_CAP = 400;
/** Zero-value pumpkins an online spirit's activity pulses keep alive at once. */
export const PULSES_PER_SPIRIT = 3;
