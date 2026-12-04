import {
  GHOST_NAME,
  type DuelInput,
  type DuelResult,
  type DuelSnapshot,
  type DuelStartMessage,
} from '@kiro-boss/protocol';
import type { World } from '../types.js';
import { DuelProjection } from './project.js';
import type { DuelHud, DuelSession } from './session.js';
/**
 * A duel the arena server runs. Snapshots arrive at about 10 Hz; the projection
 * glides toward each one, and this side's inputs go straight to the server.
 */
export class RemoteDuel implements DuelSession {
  readonly duelId: string;
  private readonly view: DuelProjection;
  private ended: DuelResult | null = null;
  private lastTick = -1;
  constructor(start: DuelStartMessage, private readonly send: (input: DuelInput) => void) {
    this.duelId = start.duelId;
    const o = start.opponent;
    const ghost = o.kind === 'ghost';
    this.view = new DuelProjection(start.seed, start.you, {
      handle: o.handle,
      name: ghost ? GHOST_NAME : o.handle,
      color: o.color,
      ghost,
    });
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
    this.view.apply(snapshot);
  }
  finish(result: DuelResult): void {
    if (this.ended) return;
    this.ended = result;
    this.view.hud.hp = [result.hp[0], result.hp[1]];
  }
}
