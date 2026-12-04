import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { classifyOrigin } from './origin.js';
import { bossPaths } from './paths.js';
import { makeTempDir, removeDir, waitFor } from './testing/temp-home.js';
import { WINDOW_STALE_MS, WindowRegistry, windowFileName, type WindowEntry } from './windows.js';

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
beforeAll(() => {
  root = makeTempDir();
  state.home = join(root, 'home');
  mkdirSync(state.home);
});
afterAll(() => removeDir(root));

const entry = (windowId: string, folders: string[], startedAt = 1): WindowEntry => ({
  v: 1,
  windowId,
  pid: process.pid,
  label: windowId,
  folders,
  startedAt,
  heartbeatAt: Date.now(),
});

describe('WindowRegistry', () => {
  it('lets two windows see each other at once and reports the eldest', async () => {
    expect(bossPaths().home).toBe(state.home);
    const base = Date.now();
    const seenByA: WindowEntry[][] = [];
    const a = new WindowRegistry({ windowId: 'win-a', label: 'repo-a', folders: ['E:\\repo-a'], onChange: (o) => seenByA.push(o), now: () => base });
    const b = new WindowRegistry({ windowId: 'win-b', label: 'repo-b', folders: ['E:\\repo-b'], onChange: () => {}, now: () => base + 5 });
    a.start();
    expect(seenByA).toEqual([[]]);
    b.start();
    expect(a.others().map((o) => o.windowId)).toEqual(['win-b']);
    expect(b.others().map((o) => [o.windowId, o.folders])).toEqual([['win-a', ['E:\\repo-a']]]);
    expect(a.isEldest()).toBe(true);
    expect(b.isEldest()).toBe(false);
    await waitFor(() => seenByA.some((o) => o.length === 1), 3000).catch(() => a.refresh());
    expect(seenByA.at(-1)?.map((o) => o.windowId)).toEqual(['win-b']);
    b.stop();
    expect(existsSync(join(bossPaths().windowsDir, windowFileName('win-b')))).toBe(false);
    a.refresh();
    expect(a.others()).toEqual([]);
    expect(seenByA.at(-1)).toEqual([]);
    a.stop();
  });

  it('drops stale entries, dead processes and broken files', () => {
    const dir = bossPaths().windowsDir;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'stale.json'), JSON.stringify({ ...entry('stale', ['E:\\s']), heartbeatAt: Date.now() - WINDOW_STALE_MS - 1000 }));
    writeFileSync(join(dir, 'dead.json'), JSON.stringify({ ...entry('dead', ['E:\\d']), pid: 999_999 }));
    writeFileSync(join(dir, 'broken.json'), '{"v":1,');
    writeFileSync(join(dir, 'live.json'), JSON.stringify(entry('live', ['E:\\l'], 0)));
    const c = new WindowRegistry({ windowId: 'win-c', label: 'c', folders: [], onChange: () => {} });
    c.start();
    expect(c.others().map((o) => o.windowId)).toEqual(['live']);
    expect(c.isEldest()).toBe(false);
    c.stop();
  });
});

describe('classifyOrigin', () => {
  const others = [entry('win-other', ['E:\\work\\other', 'E:/work/shared/sub'])];

  it('separates this window, another window and CLI sessions', () => {
    const own = ['E:\\work\\mine', 'E:\\work\\shared'];
    expect(classifyOrigin('E:\\work\\mine', own, others)).toEqual({ origin: 'self' });
    expect(classifyOrigin('E:\\work\\mine\\src\\deep', own, others)).toEqual({ origin: 'self' });
    expect(classifyOrigin('E:\\work\\other\\pkg', own, others)).toEqual({ origin: 'other', windowId: 'win-other' });
    expect(classifyOrigin('E:\\work\\shared\\sub\\x', own, others)).toEqual({ origin: 'other', windowId: 'win-other' });
    expect(classifyOrigin('E:\\work\\shared\\top', own, others)).toEqual({ origin: 'self' });
    expect(classifyOrigin('E:\\elsewhere', own, others)).toEqual({ origin: 'cli' });
    expect(classifyOrigin('E:\\work\\mine-two', own, others)).toEqual({ origin: 'cli' });
    expect(classifyOrigin(undefined, own, others)).toEqual({ origin: 'cli' });
  });

  it('matches paths case-insensitively with either slash on Windows', () => {
    if (process.platform !== 'win32') return;
    expect(classifyOrigin('e:/WORK/Mine/src', ['E:\\work\\mine\\'], [])).toEqual({ origin: 'self' });
    expect(classifyOrigin('e:\\work\\other', [], others)).toEqual({ origin: 'other', windowId: 'win-other' });
  });

  it('counts unclaimed events as self when this window has no folder', () => {
    expect(classifyOrigin('E:\\anything', [], others)).toEqual({ origin: 'self' });
    expect(classifyOrigin(undefined, [], [])).toEqual({ origin: 'self' });
  });
});
