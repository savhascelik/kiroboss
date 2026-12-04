import { strikeStyleForModel, type KiroEvent } from '@kiro-boss/protocol';
import { applyCommand, type PlayerCommand } from './commands.js';
import { applyEvent } from './events.js';
import { applyPeer, type PeerInput } from './peers.js';
import { followsLocalModel } from './sessions.js';
import type { ReplayPlayer } from './show-types.js';
import { stepWorld } from './step.js';
import { TICK } from './tuning.js';
import type { World } from './types.js';
import { createWorld } from './world.js';

type Input =
  | { kind: 'event'; event: KiroEvent }
  | { kind: 'command'; command: PlayerCommand }
  | { kind: 'peer'; input: PeerInput }
  | { kind: 'model'; model: string | null };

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
    for (const input of this.queue.splice(0)) {
      if (input.kind === 'event') applyEvent(this.world, input.event);
      else if (input.kind === 'command') applyCommand(this.world, input.command);
      else if (input.kind === 'peer') applyPeer(this.world, input.input);
      else this.applyModel(input.model);
    }
    stepWorld(this.world, TICK);
  }

  private applyModel(model: string | null): void {
    this.world.model = model;
    const style = strikeStyleForModel(model);
    for (const hero of this.world.heroes) if (followsLocalModel(hero)) hero.style = style;
  }
  /** Replay of the last round's best moment; null when there is none to show. */
  roundReplay(): ReplayPlayer | null {
    return null;
  }
  /** Runs whole ticks covering `seconds` of simulated time (tests and replays). */
  runFor(seconds: number): void {
    const ticks = Math.round(seconds / TICK);
    for (let i = 0; i < ticks; i++) this.tick();
  }
}
