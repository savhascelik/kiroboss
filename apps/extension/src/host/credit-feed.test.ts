import type { KiroEvent } from '@kiro-boss/protocol';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CreditView } from '../shared/messages.js';
import { CreditFeed } from './credit-feed.js';
const SECRET = 'SECRET-PROMPT-TEXT';
let home = '';
let file = '';
const now = Date.now();
const usageLine = (usage: number, at: number) => JSON.stringify({ id: 'u', timestamp: new Date(at).toISOString(), payload: { type: 'usage_summary', promptTurnSummaries: [{ unit: 'credit', usage }] } }) + '\n';
const ev = (at: number, trigger: KiroEvent['trigger'], credits: number, sessionId = 'sess_one'): KiroEvent => ({ v: 1, at, trigger, sessionId, credits, origin: 'self', scored: true });
function feed(settings = { allowance: 1000, resetDay: 1 }) {
  const out = { usage: [] as KiroEvent[], settled: [] as number[], views: [] as CreditView[] };
  const f = new CreditFeed({
    home,
    allowance: () => settings.allowance,
    resetDay: () => settings.resetDay,
    onUsage: (e) => out.usage.push(...e),
    onSettled: (c) => out.settled.push(c),
    onView: (v) => out.views.push(v),
  });
  return { f, out };
}
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'kb-feed-'));
  const dir = join(home, '.kiro', 'sessions', 'a1b2c3d4e5f6a7b8', 'sess_one');
  mkdirSync(dir, { recursive: true });
  file = join(dir, 'messages.jsonl');
  writeFileSync(file, JSON.stringify({ payload: { type: 'user', text: SECRET } }) + '\n' + usageLine(430, now - 60_000));
  writeFileSync(join(dir, 'session.json'), JSON.stringify({ title: SECRET, modelId: 'model-large' }));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));
describe('CreditFeed', () => {
  it('replaces a live estimate with the real value and scores it once', () => {
    const { f, out } = feed();
    f.tick(now);
    expect(f.view).toEqual({ used: 430, allowance: 1000, source: 'real' });
    f.note([ev(now, 'UserPromptSubmit', 2.2), ev(now + 1000, 'PostToolUse', 0.44)], now);
    expect(f.view).toEqual({ used: 432.64, allowance: 1000, source: 'mixed' });
    expect(out.settled).toEqual([]);
    appendFileSync(file, usageLine(0.76, now + 3000));
    f.tick(now + 4000);
    expect(out.usage).toEqual([{ v: 1, at: now + 3000, trigger: 'CreditUsage', sessionId: 'sess_one', credits: 0.76, replaces: 2.64, origin: 'self', scored: true }]);
    expect(out.settled).toEqual([0.76]);
    expect(f.view).toEqual({ used: 430.76, allowance: 1000, source: 'real' });
    f.tick(now + 6000);
    expect(out.settled).toEqual([0.76]);
    expect(f.modelOf('sess_one')).toBe('model-large');
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });
  it('never settles a usage record twice after a setting change or a re-read', () => {
    const settings = { allowance: 1000, resetDay: 1 };
    const { f, out } = feed(settings);
    f.tick(now);
    f.note([ev(now, 'UserPromptSubmit', 2.2)], now);
    appendFileSync(file, usageLine(0.76, now + 3000));
    f.tick(now + 4000);
    const settled = [...out.settled];
    const usage = [...out.usage];
    const used = f.view.used;
    settings.allowance = 2000;
    f.reconfigure(now + 5000);
    f.tick(now + 6000);
    // A reset day whose period still holds both records forces a fresh read of the month.
    settings.resetDay = new Date(now - 120_000).getDate();
    f.reconfigure(now + 7000);
    f.tick(now + 8000);
    // A shrunk record file is read again from the start.
    writeFileSync(file, usageLine(430, now - 60_000) + usageLine(0.76, now + 3000));
    f.tick(now + 9000);
    expect(out.settled).toEqual(settled);
    expect(out.usage).toEqual(usage);
    expect(f.view).toEqual({ used, allowance: 2000, source: 'real' });
  });
  it('falls back to final estimates for a session without a local record', () => {
    const { f, out } = feed();
    f.note([ev(now, 'UserPromptSubmit', 2.2, 'sess_none')], now);
    f.tick(now);
    expect(out.settled).toEqual([2.2]);
    expect(f.view.source).toBe('mixed');
    expect(f.modelOf('sess_none')).toBeNull();
  });
  it('shows estimates, labeled, when there are no local records at all', () => {
    rmSync(join(home, '.kiro'), { recursive: true, force: true });
    const { f, out } = feed();
    f.note([ev(now, 'UserPromptSubmit', 1)], now);
    f.tick(now);
    expect(f.view).toEqual({ used: 1, allowance: 1000, source: 'estimated' });
    expect(out.settled).toEqual([1]);
    expect(out.usage).toEqual([]);
  });
});
