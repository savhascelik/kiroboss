import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { drainRoomHits, GameEngine, heroByPeer } from './index.js';
let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}
const TOOLS = ['fs_write', 'read_file', 'execute_pwsh', 'web_fetch', 'mcp_db_query', 'run_workflow', 'read_file', 'fs_write'];
function playStream(engine: GameEngine, between?: (i: number) => void): void {
  engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go', credits: 1 }));
  engine.runFor(0.5);
  for (let i = 0; i < 20; i++) {
    const toolName = TOOLS[i % TOOLS.length]!;
    engine.push(ev({ trigger: 'PostToolUse', toolName, credits: 0.2, ...(toolName === 'fs_write' ? { lines: 30 } : {}) }));
    between?.(i);
    engine.runFor(0.9);
  }
  engine.runFor(60);
}
function joinSpirits(engine: GameEngine): void {
  engine.peer({ type: 'spiritJoin', peerId: 'pamber01', handle: 'mira', color: 'amber', style: 'blade' });
  engine.peer({ type: 'spiritJoin', peerId: 'pemerald1', handle: 'oren', color: 'emerald', style: 'swift' });
  engine.peer({ type: 'spiritJoin', peerId: 'psapph01', handle: 'sol', color: 'sapphire', style: 'nova' });
}
describe('peer input', () => {
  it('shows another window as a resting presence hero until it leaves', () => {
    const engine = new GameEngine(3);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.peer({ type: 'windowJoin', windowId: 'w1' });
    engine.runFor(1);
    const presence = engine.world.heroes.find((h) => h.sessionId === 'win:w1');
    expect(presence?.role).toBe('window');
    expect(presence?.action).toBe('rest');
    engine.peer({ type: 'windowLeave', windowId: 'w1' });
    engine.runFor(3);
    expect(engine.world.heroes.some((h) => h.sessionId === 'win:w1')).toBe(false);
  });
  it('adds remote spirits with color, label and peer id, and lets them leave', () => {
    const engine = new GameEngine(4);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    joinSpirits(engine);
    engine.runFor(1);
    const mira = heroByPeer(engine.world, 'pamber01');
    expect(mira).toMatchObject({ spirit: 'amber', label: '@mira', role: 'window', style: 'blade' });
    engine.peer({ type: 'spiritState', peerId: 'pamber01', style: 'lance' });
    engine.runFor(0.1);
    expect(heroByPeer(engine.world, 'pamber01')?.style).toBe('lance');
    engine.peer({ type: 'spiritLeave', peerId: 'pamber01' });
    engine.runFor(3);
    expect(heroByPeer(engine.world, 'pamber01')).toBeNull();
    expect(engine.world.heroes).toHaveLength(3);
  });
  it('grows at most 3 zero-value pumpkins per spirit from pulses', () => {
    const engine = new GameEngine(5);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    joinSpirits(engine);
    engine.runFor(0.1);
    for (let i = 0; i < 6; i++) engine.peer({ type: 'spiritPulse', peerId: 'pamber01', category: 'write' });
    engine.runFor(0.1);
    const pulsed = engine.world.foes.filter((f) => f.pulsePeer === 'pamber01');
    expect(pulsed).toHaveLength(3);
    expect(pulsed.every((f) => f.value === 0 && f.practice)).toBe(true);
    expect(engine.world.stats.pendingCode).toBe(0);
  });
  it('remote spirits never change Code for the same local event stream', () => {
    clock = 0;
    const alone = new GameEngine(42);
    playStream(alone);
    clock = 0;
    const shared = new GameEngine(42);
    joinSpirits(shared);
    playStream(shared, (i) => shared.peer({ type: 'spiritPulse', peerId: i % 2 ? 'pamber01' : 'psapph01', category: 'read' }));
    expect(alone.world.stats.code).toBeGreaterThan(0);
    expect(shared.world.stats.code).toBe(alone.world.stats.code);
    expect(shared.world.stats.creditsUsed).toBe(alone.world.stats.creditsUsed);
    expect(shared.world.stats.bosses).toBe(alone.world.stats.bosses);
  });
  it('collects local damage on a room boss without touching its HP, then drains it', () => {
    const engine = new GameEngine(6);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.peer({ type: 'roomBoss', bossId: 'bboss0001', hp: 60, maxHp: 60 });
    engine.runFor(6);
    const boss = engine.world.foes.find((f) => f.roomBossId === 'bboss0001')!;
    expect(boss.value).toBe(0);
    expect(boss.hp).toBe(60);
    const hits = drainRoomHits(engine.world);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.bossId).toBe('bboss0001');
    expect(Number.isInteger(hits[0]!.damage) && hits[0]!.damage > 0).toBe(true);
    expect(engine.world.roomHits).toEqual({});
    engine.peer({ type: 'roomBossHp', bossId: 'bboss0001', hp: 12 });
    engine.runFor(0.1);
    expect(boss.hp).toBe(12);
    engine.peer({ type: 'roomBossDown', bossId: 'bboss0001' });
    engine.runFor(5);
    expect(engine.world.foes.some((f) => f.roomBossId === 'bboss0001')).toBe(false);
    expect(engine.world.stats.code).toBe(0);
    expect(engine.world.stats.bosses).toBe(0);
  });
  it('ignores room-boss damage dealt by remote spirits', () => {
    const engine = new GameEngine(7);
    engine.peer({ type: 'spiritJoin', peerId: 'pamber01', handle: 'mira', color: 'amber', style: 'nova' });
    engine.push(ev({ trigger: 'UserPromptSubmit', sessionId: 'sess_other', prompt: 'x', origin: 'other', scored: false }));
    engine.peer({ type: 'roomBoss', bossId: 'bboss0002', hp: 90, maxHp: 90 });
    engine.runFor(0.1);
    // Only remote heroes strike: keep the local one out of reach.
    engine.world.heroes = engine.world.heroes.filter((h) => h.peerId !== null);
    engine.runFor(8);
    expect(engine.world.roomHits).toEqual({});
  });
  it('lets a local boss rise while a room boss is alive', () => {
    const engine = new GameEngine(8);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.peer({ type: 'roomBoss', bossId: 'bboss0003', hp: 200, maxHp: 200 });
    for (let i = 0; i < 15; i++) engine.push(ev({ trigger: 'PostToolUse', toolName: 'read_file' }));
    engine.runFor(0.1);
    expect(engine.world.stats.bosses).toBe(1);
    expect(engine.world.foes.filter((f) => f.kind === 'boss')).toHaveLength(2);
  });
});
