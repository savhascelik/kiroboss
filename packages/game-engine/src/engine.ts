import type { KiroEvent } from '@kiro-boss/protocol';
import type { PlayerCommand } from './commands.js';
import { applyInput, type EngineInput } from './inputs.js';
import type { PeerInput } from './peers.js';
import { RoundRecorder } from './replay/round-recorder.js';
import { RoundReplay } from './replay/round-replay.js';
import type { ReplayPlayer } from './show-types.js';
import { stepWorld } from './step.js';
import { TICK } from './tuning.js';
import type { World } from './types.js';
import { createWorld } from './world.js';

/**
 * Fixed-step driver. Inputs are queued and applied at the next tick boundary,
 * so a recorded input sequence replays into the same world.
 */
export class GameEngine {
  readonly world: World;
  private readonly queue: EngineInput[] = [];
  private readonly recorder = new RoundRecorder();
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

  /** Presence and room input from other windows and online peers. Applied at the next tick. */
  peer(input: PeerInput): void {
    this.queue.push({ kind: 'peer', input });
  }

  /** Sets the active model; the main hero and Crew switch strike style at the next tick. */
  setModel(model: string | null): void {
    this.queue.push({ kind: 'model', model });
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
    const world = this.world;
    const inputs = this.queue.splice(0);
    const tick = world.tick;
    const wasRunning = world.running;
    const before = this.recorder.before(world, inputs);
    for (const input of inputs) applyInput(world, input);
    this.recorder.inputs(world, tick, inputs, wasRunning, before);
    stepWorld(world, TICK);
    this.recorder.after(world);
  }

  /**
   * Replay of the last round's best moment, rebuilt from the recorded inputs; null when there is
   * none to show (no moments, or a round too long to record). Each call builds a fresh player.
   */
  roundReplay(): ReplayPlayer | null {
    const last = this.world.lastRound;
    if (!last?.best) return null;
    const tape = this.recorder.tapeFor(last.round);
    return tape ? new RoundReplay(tape, last.best) : null;
  }

  /** Runs whole ticks covering `seconds` of simulated time (tests and replays). */
  runFor(seconds: number): void {
    const ticks = Math.round(seconds / TICK);
    for (let i = 0; i < ticks; i++) this.tick();
  }
}
