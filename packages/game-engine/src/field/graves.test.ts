import { describe, expect, it } from 'vitest';
import { applyCommand } from '../commands.js';
import { damageFoe } from '../combat.js';
import { addFoe, addHero, fieldWorld, runTicks } from '../testing/combat-fixtures.js';
import { FieldRun } from '../testing/field-fixtures.js';
import { FOES } from '../tuning.js';
import type { FxEvent } from '../types.js';
import { GRAVES, MIDNIGHT } from './field-tuning.js';
import { standingGraves } from './graves.js';

function working(seed = 1): FieldRun {
  const run = new FieldRun(seed);
  run.push({ trigger: 'UserPromptSubmit', prompt: 'fix it' });
  run.run(1);
  return run;
}

describe('graves', () => {
  it('raises a scattered cluster of three on a failing shell command', () => {
    const run = working();
    run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' });
    run.run(0.1);
    const graves = standingGraves(run.world);
    expect(graves).toHaveLength(GRAVES.cluster);
    expect(graves.every((g) => g.source === 'field' && g.value === 0)).toBe(true);
    expect(graves.filter((g) => g.attacks === 0)).toHaveLength(1);
    for (const a of graves) {
      for (const b of graves) {
        if (a !== b) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThanOrEqual(GRAVES.minGap - 1e-9);
      }
    }
  });

  it('caps the graves at nine and crumbles them all on a later pass', () => {
    const run = working();
    for (let i = 0; i < 5; i++) {
      run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' });
      run.run(0.2);
    }
    expect(standingGraves(run.world)).toHaveLength(GRAVES.max);
    run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'pass' });
    run.run(0.1);
    expect(standingGraves(run.world)).toHaveLength(0);
    const crumbles = run.ofType('crumble');
    expect(crumbles).toHaveLength(GRAVES.max);
    expect(crumbles.map((c) => c.delay)).toEqual(crumbles.map((_, i) => i * GRAVES.crumbleStagger));
    run.run(3);
    expect(run.world.foes.some((f) => f.kind === 'grave')).toBe(false);
  });

  it('crumbles on a passing test too', () => {
    const run = working(2);
    run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' });
    run.run(0.2);
    run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'pass' });
    run.run(0.1);
    expect(standingGraves(run.world)).toHaveLength(0);
  });

  it('raises graves and a boss on a failing test', () => {
    const run = working(3);
    run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail' });
    run.run(0.1);
    expect(standingGraves(run.world)).toHaveLength(GRAVES.cluster);
    expect(run.world.foes.some((f) => f.kind === 'boss' && f.phase !== 'dying')).toBe(true);
  });

  it('lets a scarecrow climb out once after the delay', () => {
    const run = working(4);
    run.push({ trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' });
    const climb = FOES.grave.riseTime + MIDNIGHT.climbDelay;
    run.run(climb - 0.2);
    const scarecrows = () => run.fieldSpawns().filter((s) => s.kind === 'scarecrow').length;
    expect(scarecrows()).toBe(0);
    run.run(0.4);
    expect(scarecrows()).toBe(1);
    run.run(8);
    expect(scarecrows()).toBe(1);
  });

  it('is never struck and never changes Code', () => {
    const world = fieldWorld();
    const hero = addHero(world, 0, 0);
    const grave = addFoe(world, 'grave', 1.2, 0, { source: 'field', value: 0, attacks: 1 });
    const fx: FxEvent[] = [];
    expect(applyCommand(world, { type: 'mark', x: 1.2, z: 0 })).toBe(false);
    expect(applyCommand(world, { type: 'nova' })).toBe(true);
    damageFoe(world, grave, 5, hero);
    runTicks(world, 180, (f) => fx.push(f));
    expect(grave.hp).toBe(FOES.grave.hp);
    expect(grave.frozen).toBe(0);
    expect(grave.phase).toBe('active');
    expect(fx.some((f) => f.type === 'strike' && f.foeId === grave.id)).toBe(false);
    expect(hero.targetId === grave.id).toBe(false);
    expect(world.stats.code).toBe(0);
    expect(world.stats.pendingCode).toBe(0);
  });
});
