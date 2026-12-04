import type { FoeKind } from '../types.js';

/** Sleeping field pumpkins wake during calm work: seconds between wakes, and stronger ones later. */
export const RESTLESS = {
  every: [4, 7] as const,
  /** Field monsters alive at once. */
  maxAwake: 6,
  /** Calm seconds after which a brute wakes instead of a sprout. */
  strongAfter: 14,
  /** Calm seconds after which a grave with a scarecrow rises. */
  strongerAfter: 26,
  /** Foe slots always left free for event spawns. */
  headroom: 8,
};

/** Every `every` seconds of work, `seconds` of midnight raise climber graves. */
export const MIDNIGHT = {
  every: 240,
  seconds: 30,
  graves: [2, 3] as const,
  /** Seconds after a grave has risen until its scarecrow climbs out. */
  climbDelay: 3,
  /** Per-second ease of `field.midnight` toward 1 or 0. */
  fogEase: 0.5,
};

export type SurpriseKind = 'scarecrow' | 'crow-flock' | 'brute';

/** Rare surprise monsters, every `every` seconds of work. */
export const SURPRISE = {
  every: [50, 90] as const,
  kinds: ['scarecrow', 'crow-flock', 'brute'] as readonly SurpriseKind[],
};

/** Essence a harvested field monster gives. Never Code. */
export const ESSENCE: Readonly<Record<FoeKind, number>> = {
  sprout: 2,
  brute: 5,
  spitter: 3,
  scarecrow: 8,
  crow: 1,
  wisp: 2,
  boss: 0,
  grave: 0,
};

/** What essence buys: nova cooldown seconds per point, and one empowered strike per `empowerEvery` lifetime points. */
export const ESSENCE_USE = { novaSecondsPerPoint: 0.25, empowerEvery: 12 };

/** Graves: cluster size and spread, distance from the lead hero, and how many may stand at once. */
export const GRAVES = {
  cluster: 3,
  spread: 2.2,
  minGap: 0.9,
  near: 8,
  far: 13,
  max: 9,
  /** Seconds between graves crumbling one after another. */
  crumbleStagger: 0.12,
};

/** A scarecrow calls a flock of crows every `every` seconds while it has fewer than `own` alive and the field keeps at most `total`. */
export const CROW_CALL = { every: 9, own: 2, total: 4, flock: 2 };
