import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { GameEngine, leadHero, type FxEvent } from './index.js';
import { sumStolen } from './testing/combat-fixtures.js';

/**
 * Leaderboard invariant: combat moves Code around (theft, recovery, dodges, counters)
 * but the final Code is fixed by the real events alone.
 */
const STREAM: Array<Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>> = [
  { trigger: 'UserPromptSubmit', prompt: 'build it', credits: 1 },
  { trigger: 'PostToolUse', toolName: 'fs_write', lines: 40, credits: 0.5 },
  { trigger: 'PostToolUse', toolName: 'fs_write', lines: 100, credits: 0.5 },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh' },
  { trigger: 'PostToolUse', toolName: 'web_fetch' },
  { trigger: 'PostToolUse', toolName: 'mcp_x' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail' },
  { trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'pass' },
];

/** brute 20 + 20 lines, brute 20 + 50 lines, 3 x two sprouts, a wisp, two wisps, two sprouts + boss, two sprouts. */
const EXPECTED_CODE = 40 + 70 + 3 * 16 + 14 + 28 + (16 + 120) + 16;

/** Ticks between stream events: a burst of tool calls, so the boss rises while the field is still busy. */
const GAP = 30;

interface Outcome {
  code: number;
  pending: number;
  stolenLeft: number;
  steals: number;
  dodges: number;
  hits: number;
}

function play(seed: number, interact: boolean): Outcome {
  const engine = new GameEngine(seed);
  const world = engine.world;
  let clock = 0;
  let seen = 0;
  const fx: FxEvent[] = [];
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) {
      if (interact && world.tick % 42 === 0) {
        const lead = leadHero(world);
        if (lead) engine.command({ type: 'dodge', x: lead.pos.x + Math.sin(world.tick), z: lead.pos.z + Math.cos(world.tick) });
      }
      if (interact && world.tick % 300 === 150) {
        const foe = world.foes.find((f) => f.phase === 'active');
        if (foe) engine.command({ type: 'mark', x: foe.pos.x, z: foe.pos.z });
        engine.command({ type: 'nova' });
        const lead = leadHero(world);
        if (lead) engine.command({ type: 'plant', x: lead.pos.x + 3, z: lead.pos.z - 2 });
      }
      engine.tick();
      for (const r of world.fx) if (r.seq > seen) fx.push(r.fx);
      seen = world.fxSeq;
    }
  };
  for (const event of STREAM) {
    engine.push({ v: 1, at: (clock += 1000), sessionId: 'sess_main', ...event });
    tick(GAP);
  }
  tick(60 * 90 - GAP * STREAM.length);
  engine.push({ v: 1, at: (clock += 1000), sessionId: 'sess_main', trigger: 'Stop' });
  tick(60 * 10);
  return {
    code: world.stats.code,
    pending: world.stats.pendingCode,
    stolenLeft: sumStolen(world),
    steals: fx.filter((f) => f.type === 'steal' && f.value > 0).length,
    dodges: fx.filter((f) => f.type === 'dodge' && f.player).length,
    hits: fx.filter((f) => f.type === 'heroHit').length,
  };
}

describe('combat economy', () => {
  it('lands the event total without player input', () => {
    const a = play(1, false);
    expect(a.code).toBe(EXPECTED_CODE);
    expect(a.pending).toBe(0);
    expect(a.stolenLeft).toBe(0);
  });

  it('lands the same total with dodges, marks, novas and planted pumpkins', () => {
    const b = play(1, true);
    expect(b.dodges).toBeGreaterThan(10);
    expect(b.code).toBe(EXPECTED_CODE);
    expect(b.pending).toBe(0);
    expect(b.stolenLeft).toBe(0);
  });

  it('lands the same total on every seed, theft included', () => {
    let steals = 0;
    let hits = 0;
    for (let seed = 1; seed <= 12; seed++) {
      // The auto hero reads boss telegraphs; player dodges spend its cooldown, so bosses land and steal.
      for (const interact of [false, true]) {
        const c = play(seed, interact);
        steals += c.steals;
        hits += c.hits;
        expect(c.code).toBe(EXPECTED_CODE);
        expect(c.pending).toBe(0);
        expect(c.stolenLeft).toBe(0);
      }
    }
    expect(hits).toBeGreaterThan(0);
    expect(steals).toBeGreaterThan(0);
  });
});
