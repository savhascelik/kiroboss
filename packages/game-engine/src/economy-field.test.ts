import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { leadHero } from './index.js';
import { sumStolen } from './testing/combat-fixtures.js';
import { FieldRun } from './testing/field-fixtures.js';

/**
 * Leaderboard fairness for event-less monsters: field life, graves and midnight give essence
 * and a grade, never Code. The Code of a stream is fixed by its real events alone.
 */
const STREAM: Array<Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>> = [
  { trigger: 'UserPromptSubmit', prompt: 'build it', credits: 1 },
  { trigger: 'PostToolUse', toolName: 'fs_write', lines: 40, credits: 0.5 },
  { trigger: 'PostToolUse', toolName: 'fs_write', lines: 100, credits: 0.5 },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'fail' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', shell: 'pass' },
  { trigger: 'PostToolUse', toolName: 'web_fetch' },
  { trigger: 'PostToolUse', toolName: 'mcp_x' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail', shell: 'fail' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'pass', shell: 'pass' },
];

/** The same hand-computed total as the combat economy: shell outcomes add graves, never Code. */
const EXPECTED_CODE = 40 + 70 + 3 * 16 + 14 + 28 + (16 + 120) + 16;

function play(seed: number, interact: boolean, seconds: number) {
  const run = new FieldRun(seed);
  const command = (world: typeof run.world) => {
    if (!interact) return;
    const lead = leadHero(world);
    if (lead && world.tick % 42 === 0) run.engine.command({ type: 'dodge', x: lead.pos.x + Math.sin(world.tick), z: lead.pos.z + Math.cos(world.tick) });
    if (world.tick % 300 !== 150) return;
    const foe = world.foes.find((f) => f.phase === 'active');
    if (foe) run.engine.command({ type: 'mark', x: foe.pos.x, z: foe.pos.z });
    run.engine.command({ type: 'nova' });
    if (lead) run.engine.command({ type: 'plant', x: lead.pos.x + 3, z: lead.pos.z - 2 });
  };
  for (const event of STREAM) {
    run.push(event);
    run.run(0.5, command);
  }
  run.run(seconds - 0.5 * STREAM.length, command);
  run.push({ trigger: 'Stop' });
  run.run(10, command);
  return run;
}

describe('field economy', () => {
  it('gives essence and no Code to a prompt-only round of field harvests', () => {
    const run = new FieldRun(7);
    run.push({ trigger: 'UserPromptSubmit', prompt: 'think hard', credits: 2 });
    run.run(120);
    run.push({ trigger: 'Stop' });
    run.run(10);
    const { stats, lastRound } = run.world;
    expect(run.ofType('harvest').length).toBeGreaterThan(0);
    expect(stats.code).toBe(0);
    expect(stats.pendingCode).toBe(0);
    expect(run.world.essence).toBeGreaterThan(0);
    expect(lastRound!.essence).toBe(run.world.essence);
    expect(lastRound!.code).toBe(0);
    expect(['S', 'A', 'B', 'C']).toContain(lastRound!.grade);
  });

  it('keeps the hand-computed Code through graves, midnight and player commands', () => {
    for (const seed of [1, 2, 3]) {
      for (const interact of [false, true]) {
        const run = play(seed, interact, 260);
        const world = run.world;
        expect(run.ofType('midnight').some((m) => m.on)).toBe(true);
        expect(run.fieldSpawns().some((s) => s.kind === 'grave')).toBe(true);
        expect(run.ofType('crumble').length).toBeGreaterThan(0);
        expect(world.essence).toBeGreaterThan(0);
        expect(world.stats.code).toBe(EXPECTED_CODE);
        expect(world.stats.pendingCode).toBe(0);
        expect(sumStolen(world)).toBe(0);
        // Code never goes down while it lands.
        let last = 0;
        for (const c of run.ofType('collect')) {
          expect(c.value).toBeGreaterThanOrEqual(0);
          last += c.value;
        }
        expect(last).toBe(EXPECTED_CODE);
      }
    }
  });
});
