import { appendFileSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir, removeDir } from '../testing/temp-home.js';
import { parseCliSession, parseUsageLine } from './parse.js';
import { SessionUsageReader } from './reader.js';
const SECRET = 'SECRET-PROMPT-TEXT';
let home = '';
let ideDir = '';
let cliDir = '';
const usageLine = (usage: number, timestamp = '2026-12-04T10:00:00.000Z') =>
  JSON.stringify({ id: 'm1', timestamp, payload: { type: 'usage_summary', promptTurnSummaries: [{ unit: 'credit', unitPlural: 'credits', usage, usedTools: ['fs_write'] }], status: 'success' } }) + '\n';
// A prompt that even names the marker must never be taken for a usage line.
const promptLine = () => JSON.stringify({ id: 'm0', timestamp: '2026-12-04T09:59:00.000Z', payload: { type: 'user', text: `${SECRET} "usage_summary" please` } }) + '\n';
const reader = (since = 0) => new SessionUsageReader({ home, since, rescanMs: 0 });
beforeEach(() => {
  home = makeTempDir('kb-usage-');
  ideDir = join(home, '.kiro', 'sessions', 'a1b2c3d4e5f6a7b8', 'sess_one');
  cliDir = join(home, '.kiro', 'sessions', 'cli');
  mkdirSync(ideDir, { recursive: true });
  mkdirSync(cliDir, { recursive: true });
  writeFileSync(join(ideDir, 'session.json'), JSON.stringify({ title: SECRET, modelId: 'model-large', workspacePaths: [SECRET] }));
});
afterEach(() => removeDir(home));
describe('SessionUsageReader', () => {
  it('reads only the numeric usage of IDE turns, by byte offset', () => {
    const file = join(ideDir, 'messages.jsonl');
    writeFileSync(file, promptLine() + usageLine(0.75) + promptLine());
    const r = reader();
    const first = r.poll();
    expect(first).toEqual([{ session: 'one', at: Date.parse('2026-12-04T10:00:00.000Z'), credits: 0.75 }]);
    expect(r.poll()).toEqual([]);
    appendFileSync(file, promptLine() + usageLine(1.25, '2026-12-04T10:05:00.000Z'));
    expect(r.poll().map((u) => u.credits)).toEqual([1.25]);
    expect(r.available).toBe(true);
    expect(r.has('sess_one')).toBe(true);
    expect(r.modelOf('sess_one')).toBe('model-large');
    expect(JSON.stringify([first, r.modelOf('sess_one')])).not.toContain(SECRET);
  });
  it('waits for a line that is still being written, and takes a final line without a newline', () => {
    const file = join(ideDir, 'messages.jsonl');
    const line = usageLine(0.5);
    writeFileSync(file, line.slice(0, 40));
    const r = reader();
    expect(r.poll()).toEqual([]);
    appendFileSync(file, line.slice(40, -1));
    expect(r.poll().map((u) => u.credits)).toEqual([0.5]);
    appendFileSync(file, '\n' + usageLine(0.25));
    expect(r.poll().map((u) => u.credits)).toEqual([0.25]);
  });
  it('skips very long lines and stays in step', () => {
    const file = join(ideDir, 'messages.jsonl');
    writeFileSync(file, JSON.stringify({ payload: { type: 'tool', text: 'x'.repeat(400_000) + '"usage_summary"' } }) + '\n' + usageLine(2));
    expect(reader().poll().map((u) => u.credits)).toEqual([2]);
  });
  it('reads CLI sessions from their metering and model', () => {
    const turn = (value: number) => ({ result: { Ok: { content: [{ data: { text: SECRET } }] } }, end_timestamp: '2026-12-04T11:00:00Z', model: 'model-mini', metering_usage: [{ value, unit: 'credit', unitPlural: 'credits' }] });
    const doc = (turns: unknown[]) =>
      JSON.stringify({ session_id: 'uuid-1', title: SECRET, session_state: { conversation_metadata: { user_turn_metadatas: turns }, rts_model_state: { model_info: { model_id: 'model-mini' } } } });
    writeFileSync(join(cliDir, 'uuid-1.json'), doc([turn(0.66)]));
    const r = reader();
    const out = r.poll();
    expect(out).toEqual([{ session: 'uuid-1', at: Date.parse('2026-12-04T11:00:00Z'), credits: 0.66 }]);
    expect(r.modelOf('uuid-1')).toBe('model-mini');
    writeFileSync(join(cliDir, 'uuid-1.json'), doc([turn(0.66), turn(0.34)]));
    utimesSync(join(cliDir, 'uuid-1.json'), new Date(), new Date(Date.now() + 5000));
    expect(r.poll().map((u) => u.credits)).toEqual([0.34]);
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });
  it('skips files last written before the reset date, and is silent without records', () => {
    const file = join(ideDir, 'messages.jsonl');
    writeFileSync(file, usageLine(3));
    utimesSync(file, new Date('2026-01-01'), new Date('2026-01-01'));
    expect(reader(Date.parse('2026-11-01')).poll()).toEqual([]);
    const empty = new SessionUsageReader({ home: makeTempDir('kb-none-'), since: 0, rescanMs: 0 });
    expect(empty.poll()).toEqual([]);
    expect(empty.available).toBe(false);
    expect(empty.has('sess_one')).toBe(false);
    expect(empty.modelOf('sess_one')).toBeNull();
  });
});
describe('usage parsers', () => {
  it('rejects anything that is not a credit usage summary', () => {
    expect(parseUsageLine('{"payload":{"type":"user","text":"usage_summary"}}', 1)).toBeNull();
    expect(parseUsageLine('not json "usage_summary"', 1)).toBeNull();
    expect(parseUsageLine(JSON.stringify({ payload: { type: 'usage_summary', promptTurnSummaries: [{ unit: 'token', usage: 9 }] } }), 1)).toBeNull();
    expect(parseUsageLine(JSON.stringify({ payload: { type: 'usage_summary', promptTurnSummaries: [{ unit: 'credit', usage: -1 }] } }), 1)).toBeNull();
    expect(parseUsageLine(JSON.stringify({ payload: { type: 'usage_summary', promptTurnSummaries: [{ unit: 'credit', usage: 0.5 }] } }), 7)).toEqual({ at: 7, credits: 0.5 });
    expect(parseCliSession('[]', 1)).toBeNull();
  });
});
