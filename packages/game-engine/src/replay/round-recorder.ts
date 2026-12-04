import type { EngineInput } from '../inputs.js';
import type { World } from '../types.js';

/** A world checkpoint every this many ticks (10 s) while a round runs. */
export const CHECKPOINT_TICKS = 600;
/** Past this many inputs the round has no replay (the recording stops growing). */
export const MAX_TAPE_INPUTS = 20_000;
/** Inputs keep being recorded this long after the pause, for best stretches that run into the rest. */
const TAIL_TICKS = 600;

export interface TimedInput {
  /** `world.tick` before the input was applied. */
  tick: number;
  input: EngineInput;
}
export interface Checkpoint {
  /** `world.tick` of the copy, taken at a tick boundary before that tick's inputs. */
  tick: number;
  world: World;
}
/** The recording of one round: where it started and every input since. */
export interface RoundTape {
  round: number;
  checkpoints: Checkpoint[];
  inputs: TimedInput[];
  overflow: boolean;
  pausedAt: number | null;
}

const nativeClone = (globalThis as { structuredClone?: <T>(value: T) => T }).structuredClone;
/** Deep copy of a world. Worlds are plain data, so both paths give the same copy. */
export function cloneWorld(world: World): World {
  return nativeClone ? nativeClone(world) : (JSON.parse(JSON.stringify(world)) as World);
}

/**
 * Records the live round for its replay. It only copies: the live world is never changed.
 * A new round drops the previous recording (and its checkpoints).
 */
export class RoundRecorder {
  private tape: RoundTape | null = null;
  private lastCheckpoint = 0;

  /** Call before a tick's inputs apply; returns the copy a round starting now would rewind to. */
  before(world: World, inputs: readonly EngineInput[]): World | null {
    return !world.running && inputs.length > 0 ? cloneWorld(world) : null;
  }

  /** Call after a tick's inputs applied (before the step). */
  inputs(world: World, tick: number, inputs: readonly EngineInput[], wasRunning: boolean, before: World | null): void {
    if (!wasRunning && world.running && before) {
      this.tape = { round: world.round.index, checkpoints: [{ tick, world: before }], inputs: [], overflow: false, pausedAt: null };
      this.lastCheckpoint = tick;
    }
    const tape = this.tape;
    if (!tape || tape.overflow) return;
    if (wasRunning && !world.running && tape.pausedAt === null) tape.pausedAt = tick;
    if (tape.pausedAt !== null && tick > tape.pausedAt + TAIL_TICKS) return;
    for (const input of inputs) tape.inputs.push({ tick, input });
    if (tape.inputs.length > MAX_TAPE_INPUTS) {
      tape.overflow = true;
      tape.inputs = [];
      tape.checkpoints = [];
    }
  }

  /** Call after the step: a checkpoint every CHECKPOINT_TICKS while the round runs. */
  after(world: World): void {
    const tape = this.tape;
    if (!tape || tape.overflow || tape.pausedAt !== null || !world.running) return;
    if (world.tick - this.lastCheckpoint < CHECKPOINT_TICKS) return;
    this.lastCheckpoint = world.tick;
    tape.checkpoints.push({ tick: world.tick, world: cloneWorld(world) });
  }

  tapeFor(round: number): RoundTape | null {
    const tape = this.tape;
    return tape && tape.round === round && !tape.overflow ? tape : null;
  }
}
