import type { DuelResult, DuelSide, DuelSnapshot, WeaponFamily } from '@kiro-boss/protocol';
import type { ReplayPlayer } from '../show-types.js';
import { TICK } from '../tuning.js';
import type { World } from '../types.js';
import { DuelProjection } from './project.js';
import type { DuelHud } from './session.js';

/** Snapshots kept for the knockout replay, in sim seconds. */
export const RING_SECONDS = 2;
/** The replay shows the last stretch before the final blow, slowed down. */
export const KNOCKOUT_REPLAY = { simSeconds: 1.6, speed: 0.4 } as const;

/** The last RING_SECONDS of snapshots of a duel, oldest first. */
export class SnapshotRing {
  private readonly frames: DuelSnapshot[] = [];

  push(snapshot: DuelSnapshot): void {
    this.frames.push(snapshot);
    const keepFrom = snapshot.tick - Math.round(RING_SECONDS / TICK);
    let drop = 0;
    while (drop < this.frames.length && this.frames[drop]!.tick < keepFrom) drop++;
    if (drop > 0) this.frames.splice(0, drop);
  }

  /** Frames of the last `seconds` of sim time. */
  last(seconds: number): DuelSnapshot[] {
    const end = this.frames[this.frames.length - 1];
    if (!end) return [];
    const from = end.tick - Math.round(seconds / TICK);
    return this.frames.filter((f) => f.tick >= from);
  }
}

export interface ReplaySetup {
  seed: number;
  you: DuelSide;
  opponent: DuelHud['opponent'];
  weapons: [WeaponFamily, WeaponFamily];
}

/** Replays the final blow into a fresh, quiet projection; the live duel view is never touched. */
class KnockoutReplay implements ReplayPlayer {
  readonly kind = 'knockout' as const;
  readonly seconds: number;
  private readonly view: DuelProjection;
  private readonly frames: DuelSnapshot[];
  private readonly result: DuelResult;
  private next = 1;
  /** Real seconds played. */
  private t = 0;

  constructor(setup: ReplaySetup, frames: DuelSnapshot[], result: DuelResult) {
    this.frames = frames;
    this.result = result;
    this.seconds = KNOCKOUT_REPLAY.simSeconds / KNOCKOUT_REPLAY.speed;
    this.view = new DuelProjection(setup.seed, setup.you, setup.opponent, setup.weapons, true);
    // The first frame sets the stage; its effects happened before the stretch.
    this.view.apply({ ...frames[0]!, fx: [] });
    this.view.jump();
    this.mark();
  }

  get world(): World {
    return this.view.world;
  }

  get done(): boolean {
    return this.t >= this.seconds;
  }

  private mark(): void {
    this.view.world.replay = { kind: 'knockout', t: this.t, seconds: this.seconds, speed: KNOCKOUT_REPLAY.speed };
  }

  /** Plays `dt` real seconds: the duel moves at KNOCKOUT_REPLAY.speed. */
  advance(dt: number): void {
    if (this.done) return;
    const step = Math.min(Math.max(dt, 0), 0.25);
    this.t = Math.min(this.seconds, this.t + step);
    const simAt = this.frames[0]!.tick + Math.round((this.t * KNOCKOUT_REPLAY.speed) / TICK);
    while (this.next < this.frames.length && this.frames[this.next]!.tick <= simAt) {
      this.view.apply(this.frames[this.next]!);
      this.next++;
    }
    if (this.next >= this.frames.length) this.view.applyResult(this.result);
    this.view.step(step * KNOCKOUT_REPLAY.speed);
    this.mark();
  }
}

/** Null unless the duel ended by knockout with frames to show. */
export function knockoutReplay(setup: ReplaySetup, ring: SnapshotRing, result: DuelResult | null): ReplayPlayer | null {
  if (!result || result.reason !== 'knockout' || result.winner === null) return null;
  const frames = ring.last(KNOCKOUT_REPLAY.simSeconds);
  return frames.length > 0 ? new KnockoutReplay(setup, frames, result) : null;
}
