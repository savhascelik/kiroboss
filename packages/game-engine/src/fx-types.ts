import type { HeadlineWord, PeakAttackName, StrikeStyle, Technique, WeaponFamily, WhisperWord } from '@kiro-boss/protocol';
import type { AttackKind } from './combat-types.js';
import type { FoeKind } from './types.js';

export type FxEvent =
  | {
      type: 'strike';
      heroId: number;
      foeId: number;
      style: StrikeStyle;
      x: number;
      z: number;
      facing: number;
      crit: boolean;
      weapon: WeaponFamily;
      technique: Technique;
      /** Step within the three-hit combo: 0, 1, then 2 = finisher. */
      combo: number;
    }
  | { type: 'dash'; heroId: number; x: number; z: number; facing: number }
  | { type: 'spawn'; foeId: number; kind: FoeKind; x: number; z: number }
  | { type: 'harvest'; foeId: number; kind: FoeKind; x: number; z: number; value: number }
  | { type: 'collect'; heroId: number; value: number }
  | { type: 'slam'; foeId: number; x: number; z: number }
  | { type: 'nova'; x: number; z: number }
  | { type: 'seed'; x: number; z: number }
  | { type: 'empower'; heroId: number }
  | { type: 'heroJoin'; heroId: number }
  | { type: 'heroLeave'; heroId: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'clash'; heroId: number; targetId: number; x: number; z: number; facing: number; damage: number; frost: boolean }
  | { type: 'charge'; heroId: number; charge: number }
  | { type: 'contribution'; heroId: number | null; value: number }
  | { type: 'whisper'; word: WhisperWord; foeId: number | null; x: number; z: number }
  /** The screen side is computed by the renderer from the camera. */
  | { type: 'headline'; word: HeadlineWord; x: number; z: number }
  | { type: 'weaponShift'; heroId: number; from: WeaponFamily; to: WeaponFamily }
  | { type: 'weaponClash'; heroId: number; targetId: number; x: number; z: number }
  | {
      type: 'peakAttack';
      heroId: number;
      targetId: number;
      weapon: WeaponFamily;
      attack: PeakAttackName;
      charge: number;
      hit: boolean;
      x: number;
      z: number;
      facing: number;
    }
  | { type: 'knockout'; winnerId: number; loserId: number; x: number; z: number }
  /** A foe starts winding up an attack; the shape is on `foe.attack`. */
  | { type: 'telegraph'; foeId: number; kind: AttackKind; x: number; z: number; facing: number; duration: number }
  | { type: 'foeAttack'; foeId: number; kind: AttackKind; x: number; z: number; facing: number }
  | { type: 'heroHit'; heroId: number; foeId: number; daze: number; x: number; z: number }
  | { type: 'dodge'; heroId: number; x: number; z: number; facing: number; perfect: boolean; player: boolean }
  | { type: 'counter'; heroId: number; foeId: number; x: number; z: number }
  | { type: 'steal'; foeId: number; heroId: number; value: number; x: number; z: number }
  /** Stolen Code goes back into orbs: the thief was harvested, or it dropped its loot (`flee`). */
  | { type: 'recover'; foeId: number; heroId: number; value: number; x: number; z: number; flee: boolean }
  /** A harvested field monster gave essence (never Code). */
  | { type: 'essence'; heroId: number; foeId: number; value: number; x: number; z: number }
  /** A grave crumbles `delay` seconds from now (a passing run). */
  | { type: 'crumble'; foeId: number; x: number; z: number; delay: number }
  | { type: 'midnight'; on: boolean };
