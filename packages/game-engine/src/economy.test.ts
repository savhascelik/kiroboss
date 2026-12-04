import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { contributionCode } from './events.js';
import { GameEngine } from './index.js';
let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}
describe('economy', () => {
  it('shows unscored events but adds no Code and no credits', () => {
    const engine = new GameEngine(1);
    const other = { sessionId: 'sess_other', origin: 'other' as const, scored: false };
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'x', credits: 1, ...other }));
    for (const toolName of ['fs_write', 'read_file', 'execute_pwsh']) {
      engine.push(ev({ trigger: 'PostToolUse', toolName, credits: 0.2, lines: 50, ...other }));
    }
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail', commit: true, ...other }));
    engine.push(ev({ trigger: 'GitContribution', lines: 300, commits: 2, ...other }));
    engine.runFor(0.2);
    expect(engine.world.foes.length).toBeGreaterThan(0);
    expect(engine.world.heroes[0]!.role).toBe('window');
    engine.runFor(40);
    const { stats } = engine.world;
    expect(stats.code).toBe(0);
    expect(stats.creditsUsed).toBe(0);
    expect(stats.toolEvents).toBe(0);
    expect(stats.linesWritten).toBe(0);
    expect(stats.bosses).toBe(0);
    expect(stats.harvests).toBeGreaterThan(0);
  });
  it('computes git contribution Code with its caps', () => {
    expect(contributionCode(100, 0)).toBe(50);
    expect(contributionCode(100, 1)).toBe(90);
    expect(contributionCode(4000, 2)).toBe(480);
    expect(contributionCode(0, 0)).toBe(0);
  });
  it('awards a git contribution at the lead hero, even after Stop', () => {
    const engine = new GameEngine(2);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go', credits: 1 }));
    engine.push(ev({ trigger: 'Stop' }));
    engine.runFor(4);
    expect(engine.world.running).toBe(false);
    engine.push(ev({ trigger: 'GitContribution', lines: 120, commits: 1 }));
    engine.runFor(0.1);
    expect(engine.world.fx.some((r) => r.fx.type === 'contribution' && r.fx.value === 100)).toBe(true);
    expect(engine.world.stats.pendingCode).toBe(100);
    engine.runFor(3);
    const { stats } = engine.world;
    expect(stats.code).toBe(100);
    expect(stats.pendingCode).toBe(0);
    expect(stats.linesWritten).toBe(120);
    expect(stats.commits).toBe(1);
    expect(stats.creditsUsed).toBe(1);
  });
  it('switches the local strike style with the active model at once', () => {
    const engine = new GameEngine(3);
    engine.setModel('model-large');
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.runFor(0.1);
    const hero = engine.world.heroes[0]!;
    expect(hero.style).toBe('nova');
    engine.peer({ type: 'spiritJoin', peerId: 'pamber01', handle: 'mira', color: 'amber', style: 'blade' });
    engine.setModel('model-mini');
    engine.runFor(1 / 60);
    expect(engine.world.model).toBe('model-mini');
    expect(hero.style).toBe('swift');
    expect(engine.world.heroes.find((h) => h.peerId === 'pamber01')?.style).toBe('blade');
  });
});
