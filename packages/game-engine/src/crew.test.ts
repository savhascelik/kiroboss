import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { CREW_VISIBLE, crewOverflow, GameEngine, IDLE_LEAVE_SECONDS, type World } from './index.js';

let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}
const crewPrompt = (sessionId: string) => ev({ trigger: 'UserPromptSubmit', sessionId, prompt: '<workflow_prompt>x', brief: true });
const crewHeroes = (world: World) => world.heroes.filter((h) => h.role === 'crew' && h.action !== 'leave');

function withCrew(seed: number, count: number): GameEngine {
  clock = 0;
  const engine = new GameEngine(seed);
  engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
  engine.runFor(0.5);
  for (let i = 0; i < count; i++) engine.push(crewPrompt(`sess_crew_${i}`));
  engine.runFor(1);
  return engine;
}

describe('crew cap', () => {
  it(`shows at most ${CREW_VISIBLE} Crew spirits and counts the rest`, () => {
    const engine = withCrew(11, 6);
    expect(crewHeroes(engine.world)).toHaveLength(CREW_VISIBLE);
    expect(crewOverflow(engine.world)).toBe(6 - CREW_VISIBLE);
    expect(engine.world.activeSessions).toHaveLength(7);
  });

  it('still counts the work of a held Crew session and promotes it when a spirit leaves', () => {
    const engine = withCrew(12, 4);
    const before = engine.world.stats.toolEvents;
    engine.push(ev({ trigger: 'PostToolUse', sessionId: 'sess_crew_3', toolName: 'read_file' }));
    engine.runFor(0.2);
    expect(engine.world.stats.toolEvents).toBe(before + 1);
    expect(engine.world.heroes.some((h) => h.sessionId === 'sess_crew_3')).toBe(false);
    engine.push(ev({ trigger: 'Stop', sessionId: 'sess_crew_0' }));
    engine.runFor(0.2);
    engine.push(ev({ trigger: 'PostToolUse', sessionId: 'sess_crew_3', toolName: 'read_file' }));
    engine.runFor(0.2);
    expect(engine.world.heroes.find((h) => h.sessionId === 'sess_crew_3')?.role).toBe('crew');
    expect(crewOverflow(engine.world)).toBe(0);
  });

  it('drops a held Crew session from the count when it stops', () => {
    const engine = withCrew(13, 5);
    engine.push(ev({ trigger: 'Stop', sessionId: 'sess_crew_4' }));
    engine.runFor(0.2);
    expect(crewOverflow(engine.world)).toBe(1);
  });
});

describe('idle leave', () => {
  it('lets a silent non-main session leave on event time, never the main hero', () => {
    clock = 0;
    const engine = new GameEngine(14);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.push(ev({ trigger: 'SessionStart', sessionId: 'sess_cli', host: 'cli' }));
    engine.runFor(1);
    expect(engine.world.heroes.map((h) => h.role)).toEqual(['main', 'cli']);
    clock += 4 * 60 * 1000;
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'read_file' }));
    engine.runFor(3);
    expect(engine.world.heroes.map((h) => h.role)).toEqual(['main']);
    // A later event brings it back.
    engine.push(ev({ trigger: 'PostToolUse', sessionId: 'sess_cli', host: 'cli', toolName: 'read_file' }));
    engine.runFor(1);
    expect(engine.world.heroes.map((h) => h.role)).toEqual(['main', 'cli']);
  });

  it('lets a silent Crew session leave on simulated time and stop counting as active', () => {
    const engine = withCrew(15, 2);
    // Only the main session keeps sending events, at a pace that never crosses the event-time limit for it.
    for (let t = 0; t < IDLE_LEAVE_SECONDS + 5; t += 20) {
      engine.push(ev({ trigger: 'PostToolUse', toolName: 'read_file' }));
      engine.runFor(20);
    }
    expect(crewHeroes(engine.world)).toHaveLength(0);
    expect(engine.world.activeSessions).toEqual(['sess_main']);
    expect(engine.world.heroes.find((h) => h.role === 'main')).toBeDefined();
  });

  it('is deterministic for the same event stream', () => {
    const run = () => {
      const engine = withCrew(16, 5);
      clock += 5 * 60 * 1000;
      engine.push(ev({ trigger: 'PostToolUse', toolName: 'fs_write', lines: 12 }));
      engine.runFor(10);
      return JSON.stringify([engine.world.heroes.map((h) => [h.sessionId, h.pos.x.toFixed(5)]), engine.world.crew, engine.world.stats]);
    };
    expect(run()).toBe(run());
  });
});

describe('spacing', () => {
  it('keeps idle spirits apart around the lead hero', () => {
    clock = 0;
    const engine = new GameEngine(17);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    for (let i = 0; i < 5; i++) engine.push(ev({ trigger: 'SessionStart', sessionId: `sess_win_${i}`, origin: 'other', scored: false }));
    engine.runFor(8);
    const heroes = engine.world.heroes;
    expect(heroes).toHaveLength(6);
    let closest = Infinity;
    for (const a of heroes) for (const b of heroes) if (a !== b) closest = Math.min(closest, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z));
    expect(closest).toBeGreaterThan(1.5);
  });
});
