import {
  DEFAULT_DUEL_WEAPON,
  GHOST_NAME,
  type DuelInput,
  type DuelResult,
  type DuelSnapshot,
  type DuelStartMessage,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import type { ReplayPlayer } from '../show-types.js';
import type { World } from '../types.js';
import { knockoutReplay, SnapshotRing, type ReplaySetup } from './knockout-replay.js';
import { DuelProjection } from './project.js';
import type { DuelHud, DuelSession } from './session.js';
/**
 * A duel the arena server runs. Snapshots arrive at about 10 Hz; the projection
 * glides toward each one, and this side's inputs go straight to the server.
 */
export class RemoteDuel implements DuelSession {
  readonly duelId: string;
  readonly weapons: [WeaponFamily, WeaponFamily];
  private readonly view: DuelProjection;
  private readonly setup: ReplaySetup;
  private readonly ring = new SnapshotRing();
  private ended: DuelResult | null = null;
  private lastTick = -1;
  constructor(start: DuelStartMessage, private readonly send: (input: DuelInput) => void) {
    this.duelId = start.duelId;
    this.weapons = start.weapons ? [start.weapons[0], start.weapons[1]] : [DEFAULT_DUEL_WEAPON, DEFAULT_DUEL_WEAPON];
    const o = start.opponent;
    const ghost = o.kind === 'ghost';
    const opponent = { handle: o.handle, name: ghost ? GHOST_NAME : o.handle, color: o.color, ghost };
    this.setup = { seed: start.seed, you: start.you, opponent, weapons: this.weapons };
    this.view = new DuelProjection(start.seed, start.you, opponent, this.weapons);
  }
  get world(): World {
    return this.view.world;
  }
  get hud(): DuelHud {
    return this.view.hud;
  }
  get result(): DuelResult | null {
    return this.ended;
  }
  input(input: DuelInput): void {
    if (!this.ended) this.send(input);
  }
  advance(dt: number): void {
    this.view.step(dt);
  }
  applySnapshot(snapshot: DuelSnapshot): void {
    // Out-of-order frames would pull spirits backwards; keep only newer ones.
    if (this.ended || snapshot.tick <= this.lastTick) return;
    this.lastTick = snapshot.tick;
    this.ring.push(snapshot);
    this.view.apply(snapshot);
  }
  finish(result: DuelResult): void {
    if (this.ended) return;
    this.ended = result;
    this.view.hud.hp = [result.hp[0], result.hp[1]];
    this.view.applyResult(result);
  }
  knockoutReplay(): ReplayPlayer | null {
    return knockoutReplay(this.setup, this.ring, this.ended);
  }
}
