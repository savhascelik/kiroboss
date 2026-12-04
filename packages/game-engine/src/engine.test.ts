import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { BOSS_EVERY_TOOL_EVENTS, efficiency, GameEngine, type World } from './index.js';

let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}

function playRound(engine: GameEngine, tools: string[], extra: Partial<KiroEvent> = {}): void {
  engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'build it' }));
  engine.runFor(0.5);
  for (const toolName of tools) {
    engine.push(ev({ trigger: 'PostToolUse', toolName, credits: 0.5, ...extra }));
    engine.runFor(1.2);
  }
}

function settle(engine: GameEngine, seconds = 40): void {
  engine.runFor(seconds);
}

function fingerprint(world: World): string {
  return JSON.stringify({
    stats: world.stats,
    heroes: world.heroes.map((h) => [h.pos.x.toFixed(5), h.pos.z.toFixed(5), h.action]),
    foes: world.foes.map((f) => [f.kind, f.hp, f.pos.x.toFixed(5)]),
  });
}

describe('GameEngine', () => {
  it('creates the main hero and starts running on a prompt', () => {
    const engine = new GameEngine(7);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'hello' }));
    engine.runFor(1);
    expect(engine.world.heroes).toHaveLength(1);
    expect(engine.world.heroes[0]!.role).toBe('main');
    expect(engine.world.running).toBe(true);
    expect(engine.world.timeScale).toBeGreaterThan(0.9);
  });

  it('grows foes from tool events and harvests them into Code', () => {
    const engine = new GameEngine(3);
    playRound(engine, ['fs_write', 'read_file', 'execute_pwsh', 'web_fetch']);
    expect(engine.world.stats.toolEvents).toBe(4);
    settle(engine);
    const { stats } = engine.world;
    expect(stats.harvests).toBeGreaterThanOrEqual(5);
    expect(stats.code).toBe(20 + 8 + 16 + 14);
    expect(stats.pendingCode).toBe(0);
    expect(efficiency(engine.world)).toBeCloseTo((stats.code / 2) * 100);
  });

  it('adds Code for written lines and commits', () => {
    const engine = new GameEngine(5);
    playRound(engine, ['fs_write'], { lines: 40 });
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', commit: true }));
    settle(engine);
    expect(engine.world.stats.linesWritten).toBe(40);
    expect(engine.world.stats.commits).toBe(1);
    expect(engine.world.stats.code).toBe(20 + 20 + 16 + 40);
  });

  it('raises a boss on a failing test and empowers on a passing one', () => {
    const engine = new GameEngine(11);
    playRound(engine, ['read_file']);
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail' }));
    engine.runFor(0.1);
    expect(engine.world.foes.some((f) => f.kind === 'boss')).toBe(true);
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'pass' }));
    engine.runFor(0.1);
    expect(engine.world.heroes[0]!.empowered).toBeGreaterThan(0);
    settle(engine, 60);
    expect(engine.world.foes.filter((f) => f.kind === 'boss')).toHaveLength(0);
  });

  it('raises a boss every N tool events', () => {
    const engine = new GameEngine(2);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    for (let i = 0; i < BOSS_EVERY_TOOL_EVENTS; i++) {
      engine.push(ev({ trigger: 'PostToolUse', toolName: 'read_file' }));
    }
    engine.runFor(0.1);
    expect(engine.world.stats.bosses).toBe(1);
  });

  it('eases to a pause on Stop and resumes on the next prompt', () => {
    const engine = new GameEngine(9);
    playRound(engine, ['read_file']);
    engine.push(ev({ trigger: 'Stop' }));
    engine.runFor(4);
    expect(engine.world.running).toBe(false);
    expect(engine.world.timeScale).toBe(0);
    expect(engine.world.stats.rounds).toBe(1);
    const frozenAt = engine.world.time;
    engine.runFor(2);
    expect(engine.world.time).toBe(frozenAt);
    expect(engine.world.orbs).toHaveLength(0);
    expect(engine.world.foes.some((f) => f.phase === 'dying')).toBe(false);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'again' }));
    engine.runFor(2);
    expect(engine.world.timeScale).toBe(1);
  });

  it('adds crew heroes for workflow briefs and lets them leave on Stop', () => {
    const engine = new GameEngine(4);
    playRound(engine, ['read_file']);
    engine.push(ev({ trigger: 'UserPromptSubmit', sessionId: 'sess_crew', prompt: '<workflow_prompt>x' }));
    engine.runFor(1);
    expect(engine.world.heroes.map((h) => h.role)).toEqual(['main', 'crew']);
    engine.push(ev({ trigger: 'Stop', sessionId: 'sess_crew' }));
    engine.runFor(3);
    expect(engine.world.heroes.map((h) => h.role)).toEqual(['main']);
    expect(engine.world.running).toBe(true);
  });

  it('keeps player commands out of the Code total', () => {
    const engine = new GameEngine(6);
    playRound(engine, ['read_file']);
    engine.command({ type: 'plant', x: 3, z: 3 });
    engine.command({ type: 'nova' });
    settle(engine);
    expect(engine.world.stats.code).toBe(8);
    expect(engine.world.novaCooldown).toBe(0);
  });

  it('replays the same inputs into the same world', () => {
    const run = () => {
      clock = 0;
      const engine = new GameEngine(42);
      playRound(engine, ['fs_write', 'mcp_db_query', 'execute_pwsh', 'run_workflow']);
      engine.command({ type: 'mark', x: 0, z: 6 });
      settle(engine, 10);
      return fingerprint(engine.world);
    };
    expect(run()).toBe(run());
  });
});
