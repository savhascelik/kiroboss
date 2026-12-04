import { describe, expect, it } from 'vitest';
import { FieldRun } from '../testing/field-fixtures.js';
import { MIDNIGHT } from './field-tuning.js';

/** Works for `seconds` with a read every 6 s, sampling the midnight ease. */
function workDay(seed: number, seconds: number): { run: FieldRun; peak: number; samples: Array<[number, number]> } {
  const run = new FieldRun(seed);
  run.push({ trigger: 'UserPromptSubmit', prompt: 'long task' });
  let peak = 0;
  const samples: Array<[number, number]> = [];
  for (let t = 0; t < seconds; t += 6) {
    run.run(6, (world) => {
      peak = Math.max(peak, world.field.midnight);
      if (world.tick % 30 === 0) samples.push([world.field.workTime, world.field.midnight]);
    });
    run.push({ trigger: 'PostToolUse', toolName: 'read_file' });
  }
  return { run, peak, samples };
}

describe('midnight', () => {
  it('falls after 240 s of work and raises climber graves', () => {
    const { run } = workDay(1, 250);
    const on = run.ofType('midnight').filter((m) => m.on);
    expect(on).toHaveLength(1);
    expect(on[0]!.workTime).toBeGreaterThanOrEqual(MIDNIGHT.every);
    expect(on[0]!.workTime).toBeLessThan(MIDNIGHT.every + 1);
    const start = on[0]!.time;
    const spawns = run.fieldSpawns().filter((s) => s.time >= start);
    const graves = spawns.filter((s) => s.kind === 'grave');
    expect(graves.length).toBeGreaterThanOrEqual(MIDNIGHT.graves[0]);
    expect(graves.length).toBeLessThanOrEqual(MIDNIGHT.graves[1]);
    // Every midnight grave is a climber (a rare surprise scarecrow may add one more).
    expect(spawns.filter((s) => s.kind === 'scarecrow').length).toBeGreaterThanOrEqual(graves.length);
  });

  it('eases in to 1 and back to 0 after 30 s', () => {
    const { run, peak, samples } = workDay(2, 280);
    expect(peak).toBe(1);
    const off = run.ofType('midnight').filter((m) => !m.on);
    expect(off).toHaveLength(1);
    expect(off[0]!.workTime).toBeGreaterThanOrEqual(MIDNIGHT.every + MIDNIGHT.seconds);
    expect(off[0]!.workTime).toBeLessThan(MIDNIGHT.every + MIDNIGHT.seconds + 1);
    const late = samples.filter(([work]) => work > off[0]!.workTime + 1 / MIDNIGHT.fogEase + 0.1);
    expect(late.length).toBeGreaterThan(0);
    expect(late.every(([, m]) => m === 0)).toBe(true);
    expect(run.world.field.midnight).toBe(0);
  });

  it('runs the same night twice', () => {
    const night = () =>
      workDay(3, 260).run.seen
        .filter((s) => s.fx.type === 'midnight' || s.fx.type === 'spawn')
        .map((s) => [s.workTime, s.fx]);
    expect(night()).toEqual(night());
  });

  it('does not advance while Kiro is stopped', () => {
    const run = new FieldRun(4);
    run.push({ trigger: 'UserPromptSubmit', prompt: 'part one' });
    run.run(100);
    run.push({ trigger: 'Stop' });
    run.run(300);
    const workTime = run.world.field.workTime;
    expect(workTime).toBeLessThan(101);
    expect(run.ofType('midnight')).toHaveLength(0);
    run.push({ trigger: 'UserPromptSubmit', prompt: 'part two' });
    run.run(MIDNIGHT.every - workTime + 2);
    const on = run.ofType('midnight').filter((m) => m.on);
    expect(on).toHaveLength(1);
    expect(on[0]!.workTime).toBeGreaterThanOrEqual(MIDNIGHT.every);
  });
});
