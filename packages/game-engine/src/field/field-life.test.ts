import { describe, expect, it } from 'vitest';
import { harvestFoe } from '../combat.js';
import { addFoe, addHero, fieldWorld } from '../testing/combat-fixtures.js';
import { FieldRun } from '../testing/field-fixtures.js';
import { EMPOWER_STRIKES } from '../tuning.js';
import { ESSENCE, RESTLESS } from './field-tuning.js';

const WAKE_KINDS = new Set(['sprout', 'brute', 'grave']);

function promptOnly(seed: number, seconds: number): FieldRun {
  const run = new FieldRun(seed);
  run.push({ trigger: 'UserPromptSubmit', prompt: 'think', credits: 1 });
  run.run(seconds);
  return run;
}

describe('restless field', () => {
  it('grows the same field monsters from the same seed and stream', () => {
    const play = () => {
      const run = new FieldRun(5);
      run.push({ trigger: 'UserPromptSubmit', prompt: 'go' });
      run.run(3);
      run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' });
      run.run(70);
      return run.fieldSpawns().map((s) => [s.foeId, s.kind, s.x, s.z]);
    };
    const a = play();
    expect(a.length).toBeGreaterThan(5);
    expect(play()).toEqual(a);
  });

  it('wakes sleeping pumpkins during a calm prompt, stronger ones later', () => {
    const run = promptOnly(2, 40);
    const wakes = run.fieldSpawns().filter((s) => WAKE_KINDS.has(s.kind));
    expect(wakes.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < wakes.length; i++) {
      expect(wakes[i]!.time - wakes[i - 1]!.time).toBeGreaterThanOrEqual(RESTLESS.every[0] - 0.05);
    }
    const brutes = wakes.filter((s) => s.kind === 'brute');
    expect(brutes.length).toBeGreaterThan(0);
    for (const brute of brutes) expect(brute.time).toBeGreaterThanOrEqual(RESTLESS.strongAfter);
    for (const sprout of wakes.filter((s) => s.kind === 'sprout')) expect(sprout.time).toBeLessThan(RESTLESS.strongAfter);
  });

  it('grows nothing and freezes work time after Stop', () => {
    const run = promptOnly(3, 12);
    run.push({ trigger: 'Stop' });
    run.run(0.1);
    const workTime = run.world.field.workTime;
    const spawns = run.ofType('spawn').length;
    run.run(60);
    expect(run.world.running).toBe(false);
    expect(run.ofType('spawn').length).toBe(spawns);
    expect(run.world.field.workTime).toBe(workTime);
  });

  it('calms down on every prompt and tool event', () => {
    const run = promptOnly(4, 10);
    expect(run.world.field.calm).toBeGreaterThan(9);
    run.push({ trigger: 'PostToolUse', toolName: 'read_file' });
    run.run(1 / 60);
    expect(run.world.field.calm).toBeLessThan(0.05);
    expect(run.world.field.wakeAt).toBeGreaterThanOrEqual(RESTLESS.every[0]);
    expect(run.world.field.wakeAt).toBeLessThanOrEqual(RESTLESS.every[1]);
    expect(run.world.field.workTime).toBeGreaterThan(9);
  });

  it('gives essence for field harvests and never Code', () => {
    const run = promptOnly(6, 60);
    const { stats } = run.world;
    expect(run.world.essence).toBeGreaterThan(0);
    expect(run.ofType('essence').length).toBeGreaterThan(0);
    expect(stats.code).toBe(0);
    expect(stats.pendingCode).toBe(0);
  });

  it('spends essence on the nova cooldown and empowered strikes', () => {
    const world = fieldWorld();
    const hero = addHero(world, 0, 0);
    world.novaCooldown = 10;
    const sprout = addFoe(world, 'sprout', 1, 0, { source: 'field', value: 0, essence: ESSENCE.sprout });
    harvestFoe(world, sprout, hero);
    expect(world.essence).toBe(2);
    expect(world.round.essence).toBe(2);
    expect(world.novaCooldown).toBeCloseTo(9.5);
    expect(world.orbs).toHaveLength(0);
    expect(hero.empowered).toBe(0);
    const scarecrow = addFoe(world, 'scarecrow', 2, 0, { source: 'field', value: 0, essence: 30 });
    harvestFoe(world, scarecrow, hero);
    expect(world.essence).toBe(32);
    expect(hero.empowered).toBe(2);
    const more = addFoe(world, 'brute', 3, 0, { source: 'field', value: 0, essence: 100 });
    harvestFoe(world, more, hero);
    expect(hero.empowered).toBe(EMPOWER_STRIKES);
    expect(world.stats.code + world.stats.pendingCode).toBe(0);
  });
});
