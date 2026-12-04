import type { KiroEvent } from '@kiro-boss/protocol';
import { applyCommand, type PlayerCommand } from './commands.js';
import { applyEvent } from './events.js';
import { stepWorld } from './step.js';
import { TICK } from './tuning.js';
import type { World } from './types.js';
import { createWorld } from './world.js';

type Input = { kind: 'event'; event: KiroEvent } | { kind: 'command'; command: PlayerCommand };

/**
 * Fixed-step driver. Inputs are queued and applied at the next tick boundary,
 * so a recorded input sequence replays into the same world.
 */
export class GameEngine {
  readonly world: World;
  private readonly queue: Input[] = [];
  private accumulator = 0;

  constructor(seed = 1) {
    this.world = createWorld(seed);
  }

  push(event: KiroEvent): void {
    this.queue.push({ kind: 'event', event });
  }

  command(command: PlayerCommand): void {
    this.queue.push({ kind: 'command', command });
  }

  /** Runs as many fixed ticks as `realDt` seconds cover. Returns the number of ticks run. */
  advance(realDt: number): number {
    this.accumulator += Math.min(Math.max(realDt, 0), 0.25);
    let ticks = 0;
    while (this.accumulator >= TICK) {
      this.accumulator -= TICK;
      this.tick();
      ticks++;
    }
    return ticks;
  }

  /** Runs exactly one tick: drain queued inputs, then simulate. */
  tick(): void {
    for (const input of this.queue.splice(0)) {
      if (input.kind === 'event') applyEvent(this.world, input.event);
      else applyCommand(this.world, input.command);
    }
    stepWorld(this.world, TICK);
  }

  /** Runs whole ticks covering `seconds` of simulated time (tests and replays). */
  runFor(seconds: number): void {
    const ticks = Math.round(seconds / TICK);
    for (let i = 0; i < ticks; i++) this.tick();
  }
}
