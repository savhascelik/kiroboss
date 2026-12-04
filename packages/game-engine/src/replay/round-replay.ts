import { applyInput } from '../inputs.js';
import type { BestMoment, ReplayPlayer } from '../show-types.js';
import { stepWorld } from '../step.js';
import { TICK } from '../tuning.js';
import type { World } from '../types.js';
import { cloneWorld, type RoundTape } from './round-recorder.js';

/**
 * Rebuilds the best stretch of a round from its recording: a copy of the nearest checkpoint,
 * the recorded inputs re-applied headless up to the start, then played at speed 1.
 * It owns its world; the live world and its stats are never touched.
 */
export class RoundReplay implements ReplayPlayer {
  readonly kind = 'round' as const;
  readonly world: World;
  readonly seconds: number;
  private readonly tape: RoundTape;
  private next = 0;
  private accumulator = 0;
  private played = 0;
  private readonly total: number;

  constructor(tape: RoundTape, best: BestMoment) {
    this.tape = tape;
    this.seconds = best.seconds;
    this.total = Math.round(best.seconds / TICK);
    let checkpoint = tape.checkpoints[0]!;
    for (const c of tape.checkpoints) if (c.tick <= best.startTick) checkpoint = c;
    this.world = cloneWorld(checkpoint.world);
    while (this.next < tape.inputs.length && tape.inputs[this.next]!.tick < checkpoint.tick) this.next++;
    while (this.world.tick < best.startTick) this.step();
    // Effects from before the start would flash again on the first frame.
    this.world.fx = [];
    this.world.replay = { kind: 'round', t: 0, seconds: this.seconds, speed: 1 };
  }

  get done(): boolean {
    return this.played >= this.total;
  }

  private step(): void {
    const { inputs } = this.tape;
    while (this.next < inputs.length && inputs[this.next]!.tick <= this.world.tick) {
      applyInput(this.world, inputs[this.next]!.input);
      this.next++;
    }
    stepWorld(this.world, TICK);
  }

  /** Plays `dt` real seconds of the stretch. */
  advance(dt: number): void {
    if (this.done) return;
    this.accumulator += Math.min(Math.max(dt, 0), 0.25);
    while (this.accumulator >= TICK && !this.done) {
      this.accumulator -= TICK;
      this.step();
      this.played += 1;
    }
    this.world.replay = { kind: 'round', t: Math.min(this.seconds, this.played * TICK), seconds: this.seconds, speed: 1 };
  }
}
