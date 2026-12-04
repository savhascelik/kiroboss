import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { GameEngine } from './index.js';
import { gitLineCode } from './live-lines.js';
import { CATEGORY_SPAWNS, FOES } from './tuning.js';

let clock = 0;
function ev(partial: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent {
  clock += 1000;
  return { v: 1, at: clock, sessionId: 'sess_main', ...partial };
}
/** Code the world holds: banked plus still in flight or in foes. Theft and harvest keep it constant. */
const held = (engine: GameEngine) => engine.world.stats.code + engine.world.stats.pendingCode;
/** One round: a prompt, writes (live lines when given, as a git repo's recorder sends them), Stop, git truth. */
function round(engine: GameEngine, live: number[] | null, writes: number, git: { lines: number; commits?: number; baseline?: boolean }): void {
  engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
  for (let i = 0; i < writes; i++) {
    const lines = live?.[i];
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'fs_write', ...(lines ? { lines, provisional: true } : {}) }));
  }
  engine.push(ev({ trigger: 'Stop' }));
  engine.push(ev({ trigger: 'GitContribution', lines: git.lines, commits: git.commits ?? 0, ...(git.baseline ? { baseline: true } : {}) }));
  engine.runFor(0.1);
}
const WRITE_BASE = FOES[CATEGORY_SPAWNS.write.kind].value;

describe('live line Code with git reconciliation', () => {
  it('earns line Code at once on a provisional write', () => {
    const engine = new GameEngine(11);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    const before = held(engine);
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'str_replace', lines: 30, provisional: true }));
    engine.runFor(0.1);
    expect(held(engine) - before).toBe(WRITE_BASE + 15);
    expect(engine.world.lineLedger.live.sess_main).toEqual({ lines: 30, code: 15 });
    expect(engine.world.stats.linesWritten).toBe(30);
  });

  it('live plus reconciled Code equals git-only Code, with no double count', () => {
    const gitOnly = new GameEngine(12);
    const live = new GameEngine(12);
    round(gitOnly, null, 3, { lines: 90, commits: 1 });
    round(live, [20, 30, 10], 3, { lines: 90, commits: 1 });
    expect(held(live)).toBe(held(gitOnly));
    expect(live.world.stats.linesWritten).toBe(90);
    expect(live.world.stats.linesWritten).toBe(gitOnly.world.stats.linesWritten);
    expect(live.world.lineLedger).toEqual({ live: {}, debt: 0 });
    const award = (engine: GameEngine) => engine.world.fx.filter((r) => r.fx.type === 'contribution').map((r) => (r.fx as { value: number }).value);
    expect(award(gitOnly)).toEqual([gitLineCode(90) + 40]);
    expect(award(live)).toEqual([gitLineCode(90) - 30 + 40]);
    live.runFor(30);
    gitOnly.runFor(30);
    expect(held(live)).toBe(held(gitOnly));
  });

  it('takes Code counted live above the git truth from later line Code, never from banked Code', () => {
    const gitOnly = new GameEngine(13);
    const live = new GameEngine(13);
    round(gitOnly, null, 2, { lines: 20 });
    round(live, [60, 60], 2, { lines: 20 });
    const debt = 60 - gitLineCode(20);
    expect(live.world.lineLedger.debt).toBe(debt);
    expect(held(live) - debt).toBe(held(gitOnly));
    const banked = live.world.stats.code;
    live.runFor(5);
    expect(live.world.stats.code).toBeGreaterThanOrEqual(banked);
    round(gitOnly, null, 1, { lines: 200 });
    round(live, null, 1, { lines: 200 });
    expect(live.world.lineLedger.debt).toBe(0);
    expect(held(live)).toBe(held(gitOnly));
  });

  it('keeps live lines when the first Stop in a repository only saves a baseline', () => {
    const engine = new GameEngine(14);
    round(engine, [40], 1, { lines: 0, baseline: true });
    expect(held(engine)).toBe(WRITE_BASE + gitLineCode(40));
    expect(engine.world.lineLedger).toEqual({ live: {}, debt: 0 });
    round(engine, null, 1, { lines: 10 });
    expect(held(engine)).toBe(2 * WRITE_BASE + gitLineCode(40) + gitLineCode(10));
  });

  it('caps one bucket at a contribution cap, so a long round needs no take-back', () => {
    const engine = new GameEngine(15);
    round(engine, Array.from({ length: 12 }, () => 160), 12, { lines: 4000 });
    expect(engine.world.lineLedger).toEqual({ live: {}, debt: 0 });
    expect(engine.world.fx.some((r) => r.fx.type === 'contribution')).toBe(false);
  });

  it('leaves non-git lines and unscored windows as before', () => {
    const engine = new GameEngine(16);
    engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'fs_write', lines: 40 }));
    engine.push(ev({ trigger: 'PostToolUse', toolName: 'fs_write', lines: 40, provisional: true, sessionId: 'sess_w', origin: 'other', scored: false }));
    engine.runFor(0.1);
    expect(held(engine)).toBe(WRITE_BASE + gitLineCode(40));
    expect(engine.world.lineLedger).toEqual({ live: {}, debt: 0 });
  });

  it('gives the same world for the same stream', () => {
    const play = () => {
      const engine = new GameEngine(17);
      clock = 0;
      round(engine, [12, 80], 2, { lines: 30, commits: 1 });
      round(engine, [5], 1, { lines: 9 });
      engine.runFor(6);
      return JSON.stringify(engine.world);
    };
    expect(play()).toBe(play());
  });
});
