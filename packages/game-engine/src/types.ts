import type { SessionRole, SpiritColor, StrikeStyle, ToolCategory } from '@kiro-boss/protocol';
import type { CombatTotals, FieldState, FoeAttack, FoeSource, HeroCombat } from './combat-types.js';
import type { FxEvent } from './fx-types.js';
import type { LineLedger } from './live-lines.js';
import type { RngState } from './rng.js';
import type { ReplayInfo, RoundSummary, RoundTrack, WorldMode } from './show-types.js';

export type * from './combat-types.js';
export type { FxEvent } from './fx-types.js';

/** Ground-plane position. Height is a rendering concern. */
export interface Vec2 {
  x: number;
  z: number;
}

export type HeroAction = 'idle' | 'run' | 'dash' | 'strike' | 'stagger' | 'rest' | 'leave' | 'dodge';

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
  /** Spirit color of an online spirit or duel side; null = the role's own look. */
  spirit: SpiritColor | null;
  /** Plain label shown above the hero (`@handle`); null = none. */
  label: string | null;
  /** Local-only workspace folder basename drawn under the spirit (window, CLI, Crew); null = none. Never sent. */
  folder: string | null;
  /** Arena peer id of a remote spirit; null = a local hero. */
  peerId: string | null;
  combat: HeroCombat;
}

export type FoeKind = 'sprout' | 'brute' | 'wisp' | 'boss' | 'spitter' | 'scarecrow' | 'crow' | 'grave';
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
  /** Seconds until the next attack wind-up may start. */
  attackT: number;
  /** The telegraphed attack winding up now; null = none. */
  attack: FoeAttack | null;
  /** Attacks this foe has started; seeds its timing variety. */
  attacks: number;
  /** Code taken from in-flight orbs; harvesting this foe pays it back. */
  stolen: number;
  /** Field essence this foe carries (field life). */
  essence: number;
  source: FoeSource;
  /** Foe that called this one (a scarecrow's crows); 0 = none. */
  ownerId: number;
  /** Seconds of stun left (frost nova toy). */
  frozen: number;
  /** Stable cosmetic seed for the renderer. */
  look: number;
  hitFlash: number;
  /** Shared room boss id: local damage is collected in `world.roomHits`, never subtracted locally. */
  roomBossId: string | null;
  /** Peer whose activity pulse grew this zero-value practice pumpkin. */
  pulsePeer: string | null;
}

export interface CodeOrb {
  id: number;
  from: Vec2;
  heroId: number;
  /** 0..1 flight progress. */
  t: number;
  value: number;
}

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
  /** Damage local heroes dealt to shared room bosses since the last drain, by boss id. */
  roomHits: Record<string, number>;
  /** Active model id; styles local heroes when an event carries none. */
  model: string | null;
  mode: WorldMode;
  /** Caller-clock seconds of the last headline. */
  headlineAt: number;
  round: RoundTrack;
  lastRound: RoundSummary | null;
  replay: ReplayInfo | null;
  combat: CombatTotals;
  field: FieldState;
  /** Lifetime field essence harvested; never Code. */
  essence: number;
  crew: CrewState;
  /** Live write lines awaiting their git truth, and line Code counted above it. */
  lineLedger: LineLedger;
}

/** Crew cap and idle leave bookkeeping, on event and simulated time only. */
export interface CrewState {
  /** Crew sessions past the visible cap, oldest first: no spirit of their own. */
  overflow: string[];
  /** Last event of each session: event time `at` (ms) and world time (s). */
  seen: Record<string, { at: number; time: number }>;
}
