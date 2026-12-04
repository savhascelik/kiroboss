import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildHookFile, checkNode, hookCommand, hookStatus, installHook, installTargets, removeHook } from './install.js';
import { bossPaths } from './paths.js';
import { makeTempDir, removeDir } from './testing/temp-home.js';

const state = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>();
  const homedir = (): string => {
    if (!state.home) throw new Error('temp home not set');
    return state.home;
  };
  return { ...actual, homedir, default: { ...actual, homedir } };
});

const NODE_OK = { ok: true, version: 'v24.19.0' } as const;
let root = '';
let source = '';

function listFiles(dir: string, base = dir, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) listFiles(path, base, out);
    else out.push(relative(base, path));
  }
  return out.sort();
}

beforeAll(() => {
  root = makeTempDir();
  state.home = join(root, 'home');
  mkdirSync(state.home);
  source = join(root, 'recorder-build.mjs');
  writeFileSync(source, '// recorder build 1\n');
});
afterAll(() => removeDir(root));

describe('hook file', () => {
  it('uses the mocked temp home, never the real one', () => {
    expect(bossPaths().home).toBe(state.home);
    expect(installTargets()).toEqual([join(state.home, '.kiro', 'hooks', 'kiro-boss.json'), join(state.home, '.kiro', 'kiro-boss', 'recorder.mjs')]);
  });

  it('has the v1 shape: four triggers, timeout 15, quoted forward-slash command, no PreToolUse', () => {
    const file = buildHookFile('C:\\Users\\me\\.kiro\\kiro-boss\\recorder.mjs');
    expect(file.version).toBe('v1');
    expect(file.hooks.map((h) => h.trigger)).toEqual(['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop']);
    for (const hook of file.hooks) {
      expect(hook.timeout).toBe(15);
      expect(hook.action).toEqual({ type: 'command', command: `node "C:/Users/me/.kiro/kiro-boss/recorder.mjs" ${hook.trigger}` });
    }
    expect(JSON.stringify(file)).not.toContain('PreToolUse');
    expect(hookCommand('/home/me/r.mjs', 'Stop')).toBe('node "/home/me/r.mjs" Stop');
  });
});

describe('checkNode', () => {
  it('accepts Node 20+ and rejects older or missing node', () => {
    expect(checkNode(() => 'v24.19.0\n')).toEqual({ ok: true, version: 'v24.19.0' });
    expect(checkNode(() => 'v20.0.0')).toEqual({ ok: true, version: 'v20.0.0' });
    expect(checkNode(() => 'v18.19.1')).toEqual({ ok: false, reason: 'node-too-old', version: 'v18.19.1' });
    expect(checkNode(() => 'garbage')).toEqual({ ok: false, reason: 'node-missing' });
    expect(
      checkNode(() => {
        throw new Error('ENOENT');
      }),
    ).toEqual({ ok: false, reason: 'node-missing' });
  });
});

describe('install and remove', () => {
  it('writes nothing when node is missing or too old', () => {
    const before = listFiles(state.home);
    expect(installHook({ recorderSource: source, node: { ok: false, reason: 'node-missing' } })).toMatchObject({ ok: false, reason: 'node-missing' });
    expect(installHook({ recorderSource: source, node: checkNode(() => 'v16.0.0') })).toMatchObject({ ok: false, reason: 'node-too-old' });
    expect(listFiles(state.home)).toEqual(before);
    expect(existsSync(join(state.home, '.kiro'))).toBe(false);
  });

  it('reports write-failed for a missing recorder source and writes nothing', () => {
    const result = installHook({ recorderSource: join(root, 'missing.mjs'), node: NODE_OK });
    expect(result).toMatchObject({ ok: false, reason: 'write-failed' });
    expect(listFiles(state.home)).toEqual([]);
  });

  it('installs, reports status, and removes exactly what it wrote', () => {
    expect(hookStatus(source)).toBe('not-installed');
    const paths = bossPaths();
    mkdirSync(paths.streamDir, { recursive: true });
    writeFileSync(join(paths.streamDir, 'sess_a.jsonl'), '{}\n');
    const before = listFiles(state.home);

    const result = installHook({ recorderSource: source, node: NODE_OK });
    expect(result).toEqual({ ok: true, written: [paths.hookFile, paths.recorder] });
    const added = listFiles(state.home).filter((f) => !before.includes(f));
    expect(added.map((f) => join(state.home, f)).sort()).toEqual([paths.hookFile, paths.recorder].sort());

    const raw = readFileSync(paths.hookFile);
    expect(raw[0]).toBe(0x7b); // no BOM
    expect(raw.toString('utf8')).toBe(`${JSON.stringify(buildHookFile(paths.recorder), null, 2)}\n`);
    expect(readFileSync(paths.recorder, 'utf8')).toBe('// recorder build 1\n');
    expect(hookStatus(source)).toBe('installed');

    const next = join(root, 'recorder-build-2.mjs');
    writeFileSync(next, '// recorder build 2\n');
    expect(hookStatus(next)).toBe('outdated');

    const removed = removeHook();
    expect(removed.removed.sort()).toEqual([paths.hookFile, paths.recorder].sort());
    expect(removed.dataDir).toBe(paths.dataDir);
    expect(listFiles(state.home)).toEqual(before);
    expect(existsSync(join(paths.streamDir, 'sess_a.jsonl'))).toBe(true);
    expect(hookStatus(source)).toBe('not-installed');
    expect(removeHook().removed).toEqual([]);
  });

  it('treats a half install as outdated', () => {
    const paths = bossPaths();
    installHook({ recorderSource: source, node: NODE_OK });
    removeDir(paths.recorder);
    expect(hookStatus(source)).toBe('outdated');
    removeHook();
  });
});
