import { HEADLINE_GAP_SECONDS, type KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { GameEngine, type FxEvent, type World } from './index.js';

let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}

/** Collects every effect emitted since the last call, by sequence number. */
function collector(world: World): () => FxEvent[] {
  let seen = 0;
  return () => {
    const fresh = world.fx.filter((r) => r.seq > seen).map((r) => r.fx);
    seen = world.fxSeq;
    return fresh;
  };
}

const ofType = <T extends FxEvent['type']>(list: FxEvent[], type: T) =>
  list.filter((fx): fx is Extract<FxEvent, { type: T }> => fx.type === type);

describe('field words', () => {
  it('hangs one whisper per tool event with the right word', () => {
    const engine = new GameEngine(3);
    const take = collector(engine.world);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.runFor(0.2);
    take();
    const cases: Array<[Partial<KiroEvent>, string | null]> = [
      [{ toolName: 'fs_write' }, 'write'],
      [{ toolName: 'read_file' }, 'read'],
      [{ toolName: 'execute_pwsh' }, 'shell'],
      [{ toolName: 'web_fetch' }, 'web'],
      [{ toolName: 'mcp_db_query' }, 'mcp'],
      [{ toolName: 'run_workflow' }, 'workflow'],
      [{ toolName: 'execute_pwsh', test: 'pass' }, 'test'],
      [{ toolName: 'mystery' }, null],
      [{ toolName: 'read_file', scored: false }, 'read'],
    ];
    for (const [partial, word] of cases) {
      engine.push(ev({ trigger: 'PostToolUse', ...partial }));
      engine.tick();
      const whispers = ofType(take(), 'whisper');
      expect(whispers.map((w) => w.word)).toEqual(word ? [word] : []);
      if (whispers[0]) {
        const foe = engine.world.foes.find((f) => f.id === whispers[0]!.foeId);
        expect(foe).toBeDefined();
        expect(whispers[0].x).toBe(foe!.pos.x);
      }
    }
  });

  it('allows one headline per gap, counting ticks while the world rests', () => {
    const engine = new GameEngine(5);
    const take = collector(engine.world);
    engine.peer({ type: 'roomBoss', bossId: 'b0000001', hp: 100, maxHp: 100 });
    engine.runFor(1);
    engine.peer({ type: 'roomBoss', bossId: 'b0000002', hp: 100, maxHp: 100 });
    engine.runFor(0.1);
    let fx = take();
    expect(ofType(fx, 'spawn').filter((s) => s.kind === 'boss')).toHaveLength(2);
    expect(ofType(fx, 'headline').map((h) => h.word)).toEqual(['BOSS']);
    expect(engine.world.running).toBe(false);
    expect(engine.world.time).toBe(0);
    engine.runFor(HEADLINE_GAP_SECONDS - 1);
    engine.peer({ type: 'roomBoss', bossId: 'b0000003', hp: 100, maxHp: 100 });
    engine.runFor(0.1);
    fx = take();
    expect(ofType(fx, 'headline').map((h) => h.word)).toEqual(['BOSS']);
  });

  it('raises FAILED and COMMIT headlines from real work', () => {
    const headlinesAfter = (event: Partial<KiroEvent>) => {
      const engine = new GameEngine(8);
      const take = collector(engine.world);
      engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
      engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', ...event }));
      engine.runFor(0.1);
      return ofType(take(), 'headline').map((h) => h.word);
    };
    // A failing test also raises a boss; its BOSS headline waits out the gap.
    expect(headlinesAfter({ test: 'fail' })).toEqual(['FAILED']);
    expect(headlinesAfter({ commit: true })).toEqual(['COMMIT']);
    expect(headlinesAfter({ test: 'fail', scored: false })).toEqual([]);
  });
});

describe('local session spirits', () => {
  const build = () => {
    const engine = new GameEngine(4);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go', cwd: 'C:\\work\\kiro-boss' }));
    engine.push(ev({ trigger: 'SessionStart', sessionId: 'sess_cli', host: 'cli', cwd: '/home/a/api/' }));
    engine.push(ev({ trigger: 'UserPromptSubmit', sessionId: 'sess_crew', prompt: '<workflow_prompt>x' }));
    engine.push(ev({ trigger: 'SessionStart', sessionId: 'sess_other', origin: 'other', scored: false }));
    engine.peer({ type: 'windowJoin', windowId: 'w-two', folder: 'docs-site' });
    engine.runFor(0.2);
    return engine;
  };

  it('gives every other local session a stable non-pearl color and its folder label', () => {
    const a = build().world.heroes;
    const b = build().world.heroes;
    const main = a.find((h) => h.role === 'main')!;
    expect(main.spirit).toBeNull();
    expect(main.folder).toBeNull();
    const others = a.filter((h) => h.role !== 'main');
    expect(others.map((h) => h.role).sort()).toEqual(['cli', 'crew', 'window', 'window']);
    for (const hero of others) {
      expect(hero.spirit).not.toBeNull();
      expect(hero.spirit).not.toBe('pearl');
      expect(b.find((h) => h.sessionId === hero.sessionId)!.spirit).toBe(hero.spirit);
    }
    expect(a.find((h) => h.sessionId === 'sess_cli')!.folder).toBe('api');
    expect(a.find((h) => h.sessionId === 'win:w-two')!.folder).toBe('docs-site');
  });

  it('fills a missing folder from a later event', () => {
    const engine = build();
    const crew = () => engine.world.heroes.find((h) => h.sessionId === 'sess_crew')!;
    expect(crew().folder).toBeNull();
    engine.push(ev({ trigger: 'PostToolUse', sessionId: 'sess_crew', toolName: 'read_file', cwd: 'C:\\work\\kiro-boss\\' }));
    engine.tick();
    expect(crew().folder).toBe('kiro-boss');
  });
});

describe('weapon shift', () => {
  it('plays a transformation when the model changes the weapon family', () => {
    const engine = new GameEngine(2);
    const take = collector(engine.world);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.runFor(0.1);
    take();
    engine.setModel('claude-opus-4');
    engine.tick();
    const main = engine.world.heroes[0]!;
    expect(ofType(take(), 'weaponShift')).toEqual([{ type: 'weaponShift', heroId: main.id, from: 'lance', to: 'hammer' }]);
    engine.setModel('claude-opus-4.1');
    engine.tick();
    expect(ofType(take(), 'weaponShift')).toEqual([]);
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'read_file', model: 'claude-haiku-4' }));
    engine.tick();
    expect(ofType(take(), 'weaponShift').map((s) => s.to)).toEqual(['daggers']);
  });
});

describe('Code stays real work only', () => {
  it('keeps the Code totals with words, colors and replays in play', () => {
    clock = 0;
    const engine = new GameEngine(3);
    engine.peer({ type: 'windowJoin', windowId: 'w-two', folder: 'docs' });
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'build it' }));
    engine.runFor(0.5);
    for (const toolName of ['fs_write', 'read_file', 'execute_pwsh', 'web_fetch']) {
      engine.push(ev({ trigger: 'PostToolUse', toolName, credits: 0.5 }));
      engine.runFor(1.2);
    }
    engine.push(ev({ trigger: 'Stop' }));
    engine.runFor(40);
    engine.roundReplay()?.advance(10);
    expect(engine.world.stats.code + engine.world.stats.pendingCode).toBe(20 + 8 + 16 + 14);
  });
});
