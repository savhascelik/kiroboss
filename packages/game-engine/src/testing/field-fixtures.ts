import type { KiroEvent } from '@kiro-boss/protocol';
import { GameEngine } from '../engine.js';
import type { FxEvent, World } from '../types.js';

let clock = 0;

/** A stream event of the main session. */
export function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}

/** An effect with the world time and field work time it was emitted at. */
export interface SeenFx {
  fx: FxEvent;
  time: number;
  workTime: number;
}

export type SpawnFx = Extract<FxEvent, { type: 'spawn' }> & { time: number };

/** Wraps an engine and records every new effect, and which foes came from field life, after each tick. */
export class FieldRun {
  readonly engine: GameEngine;
  readonly seen: SeenFx[] = [];
  readonly fieldIds = new Set<number>();
  private seq = 0;

  constructor(seed = 1) {
    this.engine = new GameEngine(seed);
  }

  get world(): World {
    return this.engine.world;
  }

  push(event: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): void {
    this.engine.push(ev(event));
  }

  /** Runs `seconds` of ticks; `each` runs before every tick. */
  run(seconds: number, each?: (world: World) => void): void {
    const ticks = Math.round(seconds * 60);
    for (let i = 0; i < ticks; i++) {
      each?.(this.world);
      this.engine.tick();
      const world = this.world;
      for (const foe of world.foes) if (foe.source === 'field') this.fieldIds.add(foe.id);
      for (const record of world.fx) {
        if (record.seq <= this.seq) continue;
        this.seen.push({ fx: record.fx, time: record.time, workTime: world.field.workTime });
      }
      this.seq = world.fxSeq;
    }
  }

  /** Spawn effects of field-life foes, in order. */
  fieldSpawns(): SpawnFx[] {
    const out: SpawnFx[] = [];
    for (const s of this.seen) {
      if (s.fx.type === 'spawn' && this.fieldIds.has(s.fx.foeId)) out.push({ ...s.fx, time: s.time });
    }
    return out;
  }

  /** Every effect of one type, in order. */
  ofType<T extends FxEvent['type']>(type: T): Array<Extract<FxEvent, { type: T }> & { time: number; workTime: number }> {
    return this.seen
      .filter((s) => s.fx.type === type)
      .map((s) => ({ ...(s.fx as Extract<FxEvent, { type: T }>), time: s.time, workTime: s.workTime }));
  }
}
