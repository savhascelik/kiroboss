import type { SessionRole, StrikeStyle, ToolCategory } from '@kiro-boss/protocol';
import type { RngState } from './rng.js';

/** Ground-plane position. Height is a rendering concern. */
export interface Vec2 {
  x: number;
  z: number;
}

export type HeroAction = 'idle' | 'run' | 'dash' | 'strike' | 'stagger' | 'rest' | 'leave';

export interface Hero {
  id: number;
  sessionId: string;
  role: SessionRole;
  style: StrikeStyle;
  pos: Vec2;
  vel: Vec2;
  /** Radians, 0 = facing +z. */
  facing: number;
  action: HeroAction;
  actionT: number;
  dashCooldown: number;
  targetId: number | null;
  /** Strikes left that land as critical hits (granted by a passing test). */
  empowered: number;
  strikes: number;
  /** Set once the hero's strike in the current swing has landed. */
  hitDone: boolean;
  /** 0..1, used by the renderer to fade crew heroes in and out. */
  presence: number;
}

export type FoeKind = 'sprout' | 'brute' | 'wisp' | 'boss';
export type FoePhase = 'rising' | 'active' | 'dying';

export interface Foe {
  id: number;
  kind: FoeKind;
  category: ToolCategory;
  pos: Vec2;
  hp: number;
  maxHp: number;
  phase: FoePhase;
  phaseT: number;
  age: number;
  /** Code this foe yields when harvested. Fixed by the event that spawned it. */
  value: number;
  /** Planted by the player: yields no Code. */
  practice: boolean;
  marked: boolean;
  /** Seconds until the next boss slam or brute lunge. */
  attackT: number;
  /** Seconds of stun left (frost nova toy). */
  frozen: number;
  /** Stable cosmetic seed for the renderer. */
  look: number;
  hitFlash: number;
}

export interface CodeOrb {
  id: number;
  from: Vec2;
  heroId: number;
  /** 0..1 flight progress. */
  t: number;
  value: number;
}

export type FxEvent =
  | { type: 'strike'; heroId: number; foeId: number; style: StrikeStyle; x: number; z: number; facing: number; crit: boolean }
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
  | { type: 'resume' };

export interface FxRecord {
  seq: number;
  time: number;
  fx: FxEvent;
}

export interface WorldStats {
  /** Harvested Code from real Kiro work. Drives the leaderboard. */
  code: number;
  /** Code still in flight or inside living foes. */
  pendingCode: number;
  creditsUsed: number;
  harvests: number;
  bosses: number;
  prompts: number;
  rounds: number;
  toolEvents: number;
  testsPassed: number;
  testsFailed: number;
  commits: number;
  linesWritten: number;
  combo: number;
  bestCombo: number;
}

export interface World {
  tick: number;
  time: number;
  /** 1 while Kiro works, eases to 0 after Stop. */
  timeScale: number;
  running: boolean;
  rng: RngState;
  nextId: number;
  heroes: Hero[];
  foes: Foe[];
  orbs: CodeOrb[];
  fx: FxRecord[];
  fxSeq: number;
  activeSessions: string[];
  stats: WorldStats;
  /** Cooldown of the frost nova toy, seconds. */
  novaCooldown: number;
  /** Heading (radians) the harvest slowly advances along through the endless field. */
  march: number;
}
