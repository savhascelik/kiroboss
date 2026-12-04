import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { GameEngine } from './index.js';
const ev = (at: number, partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent => ({ v: 1, at, sessionId: 'sess_main', ...partial });
function turn(engine: GameEngine): void {
  engine.push(ev(1000, { trigger: 'UserPromptSubmit', prompt: 'go', credits: 2.2 }));
  engine.push(ev(2000, { trigger: 'PostToolUse', toolName: 'read_file', credits: 0.44 }));
  engine.push(ev(3000, { trigger: 'Stop', credits: 0 }));
}
const usage = (credits: number, replaces: number, extra: Partial<KiroEvent> = {}): KiroEvent =>
  ev(3500, { trigger: 'CreditUsage', credits, replaces, origin: 'self', scored: true, ...extra });
describe('real credits', () => {
  it('replaces the turn estimate with the real value', () => {
    const engine = new GameEngine(5);
    turn(engine);
    engine.runFor(0.5);
    expect(engine.world.stats.creditsUsed).toBeCloseTo(2.64);
    engine.push(usage(0.76, 2.64));
    engine.runFor(0.1);
    expect(engine.world.stats.creditsUsed).toBeCloseTo(0.76);
  });
  it('ignores unscored usage and never drops below zero', () => {
    const engine = new GameEngine(6);
    turn(engine);
    engine.push(usage(9, 0, { scored: false, origin: 'other' }));
    engine.runFor(0.1);
    expect(engine.world.stats.creditsUsed).toBeCloseTo(2.64);
    engine.push(usage(0, 50));
    engine.runFor(0.1);
    expect(engine.world.stats.creditsUsed).toBe(0);
  });
  it('changes nothing on the field: no hero, no round, same world otherwise', () => {
    const plain = new GameEngine(7);
    const settled = new GameEngine(7);
    turn(plain);
    turn(settled);
    plain.runFor(1);
    settled.runFor(1);
    settled.push(usage(1, 2.64, { sessionId: 'sess_late' }));
    plain.runFor(5);
    settled.runFor(5);
    expect(settled.world.running).toBe(false);
    expect(settled.world.heroes.map((h) => h.sessionId)).toEqual(plain.world.heroes.map((h) => h.sessionId));
    expect(settled.world.heroes.map((h) => h.pos)).toEqual(plain.world.heroes.map((h) => h.pos));
    expect(settled.world.foes.length).toBe(plain.world.foes.length);
    expect(settled.world.stats.code).toBe(plain.world.stats.code);
  });
});
