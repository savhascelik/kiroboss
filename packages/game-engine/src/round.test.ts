import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { GameEngine, type World } from './index.js';

let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}

function fingerprint(world: World): string {
  return JSON.stringify({
    tick: world.tick,
    stats: world.stats,
    heroes: world.heroes.map((h) => [h.pos.x.toFixed(5), h.pos.z.toFixed(5), h.action, h.strikes]),
    foes: world.foes.map((f) => [f.kind, f.hp, f.pos.x.toFixed(5), f.phase]),
    orbs: world.orbs.length,
  });
}

/** One round: a prompt, real work (with a failing test, so a boss rises), then Stop and a rest. */
function playRound(seed = 12): GameEngine {
  clock = 0;
  const engine = new GameEngine(seed);
  engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'build it', credits: 1 }));
  engine.runFor(0.5);
  const tools = ['fs_write', 'read_file', 'execute_pwsh', 'web_fetch', 'read_file', 'fs_write'];
  for (const toolName of tools) {
    engine.push(ev({ trigger: 'PostToolUse', toolName, credits: 0.5 }));
    engine.runFor(1.5);
  }
  engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail', credits: 0.5 }));
  engine.runFor(14);
  engine.push(ev({ trigger: 'Stop' }));
  engine.runFor(6);
  return engine;
}

function playOut(engine: GameEngine): World {
  const player = engine.roundReplay()!;
  for (let i = 0; i < 2000 && !player.done; i++) player.advance(1 / 30);
  expect(player.done).toBe(true);
  return player.world;
}

describe('round summary', () => {
  it('sums the round at Stop and keeps late Code in it while resting', () => {
    const engine = playRound();
    const { stats, lastRound } = engine.world;
    expect(engine.world.running).toBe(false);
    expect(lastRound).not.toBeNull();
    expect(lastRound!.round).toBe(1);
    expect(lastRound!.code).toBe(stats.code + stats.pendingCode);
    expect(lastRound!.credits).toBe(4.5);
    expect(lastRound!.efficiency).toBeCloseTo((lastRound!.code / 4.5) * 100);
    expect(lastRound!.bestCombo).toBeGreaterThan(0);
    expect(lastRound!.bestCombo).toBeLessThanOrEqual(stats.bestCombo);
    expect(lastRound!.harvests).toBe(stats.harvests);
    expect(lastRound!.best).not.toBeNull();
    const codeAtStop = lastRound!.code;
    engine.push(ev({ trigger: 'GitContribution', lines: 10, commits: 1 }));
    engine.runFor(0.1);
    expect(engine.world.lastRound!.code).toBe(codeAtStop + 5 + 40);
  });

  it('starts the next round from zero', () => {
    const engine = playRound();
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'again', credits: 2 }));
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'read_file', credits: 1 }));
    engine.runFor(10);
    engine.push(ev({ trigger: 'Stop' }));
    engine.runFor(3);
    const last = engine.world.lastRound!;
    expect(last.round).toBe(2);
    expect(last.credits).toBe(3);
    expect(last.code).toBe(8);
  });
});

describe('round replay', () => {
  it('rebuilds the best stretch as a 6-8 s replay', () => {
    const engine = playRound();
    const player = engine.roundReplay();
    expect(player).not.toBeNull();
    expect(player!.kind).toBe('round');
    expect(player!.seconds).toBeGreaterThanOrEqual(6);
    expect(player!.seconds).toBeLessThanOrEqual(8);
    expect(player!.world.replay).toMatchObject({ kind: 'round', t: 0, speed: 1 });
    expect(player!.world).not.toBe(engine.world);
    const best = engine.world.lastRound!.best!;
    expect(player!.world.tick).toBe(best.startTick);
  });

  it('never touches the live world', () => {
    const engine = playRound();
    const before = fingerprint(engine.world);
    const replay = playOut(engine);
    expect(replay.replay!.t).toBeCloseTo(replay.replay!.seconds);
    expect(fingerprint(engine.world)).toBe(before);
    engine.runFor(1);
    const twin = playRound();
    twin.runFor(1);
    expect(fingerprint(engine.world)).toBe(fingerprint(twin.world));
  });

  it('plays the same stretch every time', () => {
    const engine = playRound();
    expect(fingerprint(playOut(engine))).toBe(fingerprint(playOut(engine)));
  });

  it('has nothing to replay before the first round ends', () => {
    const engine = new GameEngine(1);
    expect(engine.roundReplay()).toBeNull();
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.runFor(1);
    expect(engine.roundReplay()).toBeNull();
  });
});
