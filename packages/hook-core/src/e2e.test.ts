import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { KiroEvent } from '@kiro-boss/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildRecorder } from '../scripts/build-recorder.mjs';
import { checkNode, installHook, type HookFileJson } from './install.js';
import { bossPaths } from './paths.js';
import { StreamTail } from './stream.js';
import { homeEnv, makeTempDir, removeDir, waitFor } from './testing/temp-home.js';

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
let build = '';
beforeAll(async () => {
  root = makeTempDir();
  state.home = join(root, 'home');
  mkdirSync(state.home);
  build = await buildRecorder(join(root, 'build', 'recorder.mjs'));
}, 60_000);
afterAll(() => removeDir(root));

describe('install to tail', () => {
  it('runs the installed hook command and the tail receives the event', async () => {
    expect(bossPaths().home).toBe(state.home);
    const result = installHook({ recorderSource: build, node: checkNode() });
    expect(result.ok).toBe(true);
    const hookFile = JSON.parse(readFileSync(bossPaths().hookFile, 'utf8')) as HookFileJson;
    const command = hookFile.hooks.find((h) => h.trigger === 'UserPromptSubmit')?.action.command;
    expect(command).toBeDefined();

    const received: KiroEvent[] = [];
    const tail = new StreamTail({ onEvents: (events) => received.push(...events), pollMs: 50 });
    tail.start();
    const payload = { session_id: 'sess_e2e', hook_event_name: 'UserPromptSubmit', cwd: root, prompt: 'Make the boss bigger' };
    const run = spawnSync(command ?? '', { shell: true, input: JSON.stringify(payload), env: homeEnv(state.home), encoding: 'utf8', windowsHide: true });
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
    await waitFor(() => received.length > 0);
    tail.stop();
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ v: 1, trigger: 'UserPromptSubmit', sessionId: 'sess_e2e', cwd: root, prompt: 'Make the boss bigger' });
  }, 30_000);
});
