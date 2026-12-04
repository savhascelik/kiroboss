import {
  DEFAULT_DUEL_WEAPON,
  GHOST_COLOR,
  GHOST_HANDLE,
  GHOST_NAME,
  ghostWeapon,
  type DuelInput,
  type DuelResult,
  type DuelSide,
  type DuelSnapshot,
  type DuelStartMessage,
  type OnlineColor,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import type { ReplayPlayer } from '../show-types.js';
import { TICK } from '../tuning.js';
import type { World } from '../types.js';
import { knockoutReplay, SnapshotRing, type ReplaySetup } from './knockout-replay.js';
import { RemoteDuel } from './mirror.js';
import { DuelProjection } from './project.js';
import { DuelSim } from './sim.js';
export interface DuelHud {
  countdown: number;
  timeLeft: number;
  hp: [number, number];
  charge: [number, number];
  you: DuelSide;
  opponent: { handle: string; name: string; color: OnlineColor; ghost: boolean };
}
/** A running duel as the field view sees it: a World to draw plus a small HUD. */
export interface DuelSession {
  readonly duelId: string;
  readonly world: World;
  readonly hud: DuelHud;
  readonly result: DuelResult | null;
  /** Weapons by side. */
  readonly weapons: [WeaponFamily, WeaponFamily];
  input(input: DuelInput): void;
  advance(dt: number): void;
  /** Remote duels only; a no-op for local ones. */
  applySnapshot(snapshot: DuelSnapshot): void;
  /** Remote end message. */
  finish(result: DuelResult): void;
  /** Slow-motion replay of the final blow; null unless the duel ended by knockout. */
  knockoutReplay(): ReplayPlayer | null;
}
/** Runs DuelSim locally at a fixed 60 Hz with the Duel Champion Ghost on side 1. */
class GhostDuel implements DuelSession {
  readonly duelId: string;
  readonly weapons: [WeaponFamily, WeaponFamily];
  private readonly sim: DuelSim;
  private readonly view: DuelProjection;
  private readonly setup: ReplaySetup;
  private readonly ring = new SnapshotRing();
  private accumulator = 0;
  constructor(seed: number, weapon: WeaponFamily) {
    this.duelId = `dlocal${seed >>> 0}`;
    this.weapons = [weapon, ghostWeapon(seed)];
    this.sim = new DuelSim({ seed, ghost: 1, weapons: this.weapons });
    const opponent = { handle: GHOST_HANDLE, name: GHOST_NAME, color: GHOST_COLOR, ghost: true };
    this.setup = { seed, you: 0, opponent, weapons: this.weapons };
    this.view = new DuelProjection(seed, 0, opponent, this.weapons);
    this.view.apply(this.sim.snapshot());
  }
  get world(): World {
    return this.view.world;
  }
  get hud(): DuelHud {
    return this.view.hud;
  }
  get result(): DuelResult | null {
    return this.sim.result;
  }
  input(input: DuelInput): void {
    this.sim.input(0, input);
  }
  advance(dt: number): void {
    this.accumulator += Math.min(Math.max(dt, 0), 0.25);
    while (this.accumulator >= TICK) {
      this.accumulator -= TICK;
      if (this.sim.result) break;
      this.sim.tick();
      const snapshot = this.sim.snapshot();
      this.ring.push(snapshot);
      this.view.apply(snapshot);
    }
    const result = this.sim.result;
    if (result) this.view.applyResult(result);
    this.view.step(dt);
  }
  applySnapshot(): void {}
  finish(): void {}
  knockoutReplay(): ReplayPlayer | null {
    return knockoutReplay(this.setup, this.ring, this.sim.result);
  }
}
/** Local duel against the Duel Champion Ghost (side 1), with zero wait and zero network. */
export function createGhostDuel(seed: number, weapon: WeaponFamily = DEFAULT_DUEL_WEAPON): DuelSession {
  return new GhostDuel(seed, weapon);
}
/** Mirrors a server-run duel: applies snapshots and sends this side's inputs. */
export function createRemoteDuel(start: DuelStartMessage, send: (input: DuelInput) => void): DuelSession {
  return new RemoteDuel(start, send);
}
