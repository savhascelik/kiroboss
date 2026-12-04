import type { Vec2, World } from './types.js';

/** What a World currently shows: the endless field or a 1v1 duel projection. */
export type WorldMode = 'field' | 'duel';

export type MomentKind =
  | 'boss'
  | 'bossDown'
  | 'critical'
  | 'commit'
  | 'failed'
  | 'harvest'
  | 'clash'
  | 'knockout'
  | 'perfect';

/** A notable moment of the round, weighted for picking the best stretch to replay. */
export interface RoundMoment {
  tick: number;
  time: number;
  kind: MomentKind;
  weight: number;
  x: number;
  z: number;
}

/** The round in progress (from the resume that started it). */
export interface RoundTrack {
  index: number;
  startTick: number;
  startTime: number;
  startCode: number;
  startCredits: number;
  startHarvests: number;
  bestCombo: number;
  moments: RoundMoment[];
  perfectDodges: number;
  hitsTaken: number;
  codeStolen: number;
  /** Stolen Code won back by cutting the thief. A drop at the pause does not count. */
  codeRecovered: number;
  /** Field essence harvested this round. */
  essence: number;
}

/** Local round grade from play quality; never sent anywhere. */
export type RoundGrade = 'S' | 'A' | 'B' | 'C';

export interface BestMoment {
  startTick: number;
  endTick: number;
  seconds: number;
  score: number;
  focus: Vec2;
}

/** Set at the pause that ends a round; code/credits keep updating while the world rests (late orbs, git contribution). */
export interface RoundSummary {
  round: number;
  code: number;
  credits: number;
  efficiency: number | null;
  bestCombo: number;
  harvests: number;
  best: BestMoment | null;
  grade: RoundGrade;
  perfectDodges: number;
  hitsTaken: number;
  codeRecovered: number;
  essence: number;
}

export interface ReplayInfo {
  kind: 'round' | 'knockout';
  t: number;
  seconds: number;
  speed: number;
}

/** Plays a rebuilt stretch of a world. Never touches the live world or its stats. */
export interface ReplayPlayer {
  readonly kind: 'round' | 'knockout';
  readonly world: World;
  readonly seconds: number;
  readonly done: boolean;
  advance(dt: number): void;
}
