import { appendFileSync, existsSync, mkdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { KiroEvent } from '@kiro-boss/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bossPaths } from './paths.js';
import { pruneStream, readFrom, StreamTail } from './stream.js';
import { makeTempDir, removeDir, waitFor } from './testing/temp-home.js';

const state = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>();
  const homedir = (): string => {
    if (!state.home) throw new Error('temp home not set');
    return state.home;
  };
  return { ...actual, homedir, default: { ...actual, homedir } };
});

let root = '';
const line = (sessionId: string, at: number, extra: Partial<KiroEvent> = {}): string =>
  `${JSON.stringify({ v: 1, at, trigger: 'PostToolUse', sessionId, ...extra })}\n`;

beforeAll(() => {
  root = makeTempDir();
  state.home = join(root, 'home');
  mkdirSync(state.home);
});
afterAll(() => removeDir(root));

describe('readFrom', () => {
  it('reads whole lines only and resumes at the byte offset', () => {
    const file = join(root, 'partial.jsonl');
    const first = line('sess_a', 1, { toolName: 'fs_write' });
    writeFileSync(file, first + '{"v":1,"at":2,"trig');
    const a = readFrom(file, 0);
    expect(a.events.map((e) => e.at)).toEqual([1]);
    expect(a.offset).toBe(Buffer.byteLength(first));
    appendFileSync(file, 'ger":"Stop","sessionId":"sess_a"}\nnot json\n' + line('sess_a', 3, { prompt: 'çğü' }));
    const b = readFrom(file, a.offset);
    expect(b.events.map((e) => [e.at, e.trigger])).toEqual([
      [2, 'Stop'],
      [3, 'PostToolUse'],
    ]);
    expect(b.events[1]?.prompt).toBe('çğü');
    expect(b.offset).toBe(statSync(file).size);
    expect(readFrom(file, b.offset)).toEqual({ events: [], offset: b.offset });
  });

  it('restarts at 0 after truncation and survives a missing file', () => {
    const file = join(root, 'trunc.jsonl');
    writeFileSync(file, line('sess_t', 1) + line('sess_t', 2));
    const a = readFrom(file, 0);
    writeFileSync(file, line('sess_t', 9));
    const b = readFrom(file, a.offset);
    expect(b.events.map((e) => e.at)).toEqual([9]);
    expect(readFrom(join(root, 'none.jsonl'), 50)).toEqual({ events: [], offset: 0 });
  });
});

describe('StreamTail', () => {
  it('starts at the end of existing files, then delivers new lines and new files', async () => {
    expect(bossPaths().home).toBe(state.home);
    const dir = bossPaths().streamDir;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'sess_old.jsonl'), line('sess_old', 1));
    const received: KiroEvent[] = [];
    const tail = new StreamTail({ onEvents: (events) => received.push(...events), pollMs: 50 });
    tail.start();
    tail.poke();
    expect(received).toEqual([]);
    appendFileSync(join(dir, 'sess_old.jsonl'), line('sess_old', 5));
    writeFileSync(join(dir, 'sess_new.jsonl'), line('sess_new', 4));
    writeFileSync(join(dir, 'ignored.txt'), line('sess_x', 3));
    await waitFor(() => received.length >= 2);
    expect(received.map((e) => [e.sessionId, e.at]).sort()).toEqual([
      ['sess_new', 4],
      ['sess_old', 5],
    ]);
    tail.stop();
    appendFileSync(join(dir, 'sess_old.jsonl'), line('sess_old', 6));
    tail.poke();
    expect(received).toHaveLength(2);
  });

  it('reads existing files from the start with startAtEnd false and creates a missing folder', () => {
    const home = join(root, 'home-2');
    const received: KiroEvent[] = [];
    const empty = new StreamTail({ home, onEvents: (events) => received.push(...events) });
    empty.start();
    expect(existsSync(empty.dir)).toBe(true);
    empty.stop();
    writeFileSync(join(empty.dir, 'sess_b.jsonl'), line('sess_b', 2) + line('sess_b', 1));
    const tail = new StreamTail({ home, startAtEnd: false, onEvents: (events) => received.push(...events) });
    tail.start();
    tail.stop();
    expect(received.map((e) => e.at)).toEqual([1, 2]);
  });
});

describe('pruneStream', () => {
  it('deletes files older than the age limit and keeps at most maxFiles, only .jsonl', () => {
    const home = join(root, 'home-3');
    const dir = bossPaths(home).streamDir;
    mkdirSync(dir, { recursive: true });
    const now = Date.now();
    const day = 86_400_000;
    const make = (name: string, ageDays: number): string => {
      const path = join(dir, name);
      writeFileSync(path, line('s', 1));
      const time = new Date(now - ageDays * day);
      utimesSync(path, time, time);
      return path;
    };
    const old = make('old.jsonl', 8);
    const keep = make('keep.txt', 30);
    const files = [1, 2, 3, 4].map((age) => make(`f${age}.jsonl`, age));
    const deleted = pruneStream(home, { now, maxFiles: 3 });
    expect(deleted.sort()).toEqual([old, files[3]].sort());
    expect(existsSync(keep)).toBe(true);
    expect(files.slice(0, 3).every((f) => existsSync(f))).toBe(true);
    expect(pruneStream(home, { now })).toEqual([]);
    expect(pruneStream(join(root, 'no-home'))).toEqual([]);
  });
});
