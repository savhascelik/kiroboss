import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildRecorder } from '../../scripts/build-recorder.mjs';
import { bossPaths, safeSessionFile } from '../paths.js';
import { initRepo, makeTempDir, removeDir, runRecorder, streamLines } from '../testing/temp-home.js';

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
let recorder = '';
let plain = '';
let repo = '';

function streamOf(sessionId: string): Array<Record<string, unknown>> {
  return streamLines(join(bossPaths().streamDir, safeSessionFile(sessionId)));
}

function run(args: string[], payload: unknown): { stdout: string; stderr: string; status: number | null } {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const result = runRecorder(recorder, state.home, args, input);
  return { stdout: result.stdout, stderr: result.stderr, status: result.status };
}

beforeAll(async () => {
  root = makeTempDir();
  state.home = join(root, 'home');
  plain = join(root, 'plain');
  repo = join(root, 'repo');
  for (const dir of [state.home, plain, repo]) mkdirSync(dir);
  initRepo(repo);
  recorder = await buildRecorder(join(root, 'build', 'recorder.mjs'));
}, 60_000);
afterAll(() => removeDir(root));

describe('recorder bundle', () => {
  it('is one file that imports only node: modules', () => {
    expect(bossPaths().home).toBe(state.home);
    const code = readFileSync(recorder, 'utf8');
    const specifiers = [...code.matchAll(/\bfrom\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) expect(specifier).toMatch(/^node:/);
    expect(code).not.toMatch(/\bimport\(/);
  });
});

describe('recorder contract', () => {
  it('prints nothing and exits 0 on valid and bad input', () => {
    const cases: Array<[string[], unknown]> = [
      [['SessionStart'], { session_id: 'sess_ok', hook_event_name: 'SessionStart', cwd: plain }],
      [['UserPromptSubmit'], ''],
      [['PostToolUse'], '{ this is not json'],
      [['PreToolUse'], { session_id: 'sess_bad', cwd: plain }],
      [['NoSuchTrigger'], { session_id: 'sess_bad', cwd: plain }],
      [[], { session_id: 'sess_bad' }],
      [['Stop'], '[1,2,3]'],
      [['--git-worker'], ''],
    ];
    for (const [args, payload] of cases) {
      const result = run(args, payload);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    }
    expect(streamOf('sess_ok')).toHaveLength(1);
    expect(streamOf('sess_bad')).toEqual([]);
  });

  it('never stores tool_input or tool_response text, keeps the basename and the test outcome', () => {
    run(['PostToolUse'], {
      session_id: 'sess_tool',
      cwd: plain,
      tool_name: 'execute_pwsh',
      tool_input: { command: 'pnpm test MARKER_INPUT_CMD', path: join(plain, 'src', 'deep', 'secret-name.ts') },
      tool_response: 'MARKER_RESPONSE_TEXT 3 passed\nExit Code: 0',
    });
    run(['PostToolUse'], {
      session_id: 'sess_tool',
      cwd: plain,
      tool_name: 'execute_pwsh',
      tool_input: { command: 'npx vitest run' },
      tool_response: { output: 'MARKER_RESPONSE_TEXT failed\nExit Code: 1' },
    });
    const file = readFileSync(join(bossPaths().streamDir, safeSessionFile('sess_tool')), 'utf8');
    expect(file).not.toContain('MARKER_');
    expect(file).not.toContain('deep');
    const [first, second] = streamOf('sess_tool');
    expect(first).toMatchObject({ v: 1, trigger: 'PostToolUse', sessionId: 'sess_tool', cwd: plain, toolName: 'execute_pwsh', filePath: 'secret-name.ts', test: 'pass' });
    expect(second).toMatchObject({ test: 'fail' });
    expect(first).not.toHaveProperty('tool_input');
    expect(first).not.toHaveProperty('tool_response');
  });

  it('redacts secrets in prompts, cuts them to 200 characters and flags briefs', () => {
    const key = 'sk-abcdefghijklmnopqrstuvwxyz0123456789';
    run(['UserPromptSubmit'], { session_id: 'sess_prompt', cwd: plain, prompt: `Deploy with ${key} and password=hunter22 to me@example.com ${'x'.repeat(400)}` });
    run(['UserPromptSubmit'], { session_id: 'sess_prompt', cwd: plain, prompt: '<workflow_prompt>Task: build it</workflow_prompt>' });
    run(['UserPromptSubmit'], { session_id: 'sess_prompt', cwd: plain, prompt: 'Türkçe karakterler: çğıöşü' });
    const [secret, brief, turkish] = streamOf('sess_prompt');
    const prompt = String(secret?.prompt);
    expect(prompt).not.toContain(key);
    expect(prompt).not.toContain('hunter22');
    expect(prompt).not.toContain('me@example.com');
    expect(prompt).toContain('[redacted]');
    expect(prompt.length).toBeLessThanOrEqual(200);
    expect(secret).not.toHaveProperty('brief');
    expect(brief).toMatchObject({ brief: true });
    expect(turkish).toMatchObject({ prompt: 'Türkçe karakterler: çğıöşü' });
  });

  it('uses KIRO_SESSION_ID when the payload has no session id', () => {
    const result = runRecorder(recorder, state.home, ['SessionStart'], JSON.stringify({ cwd: plain }), { KIRO_SESSION_ID: 'sess_env' });
    expect(result.stdout).toBe('');
    expect(streamOf('sess_env')).toHaveLength(1);
  });

  it('reports lines for write tools only in non-git folders', () => {
    const text = 'a\nb\nc\nMARKER_CONTENT\n';
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: plain, tool_name: 'fs_write', tool_input: { path: 'a.ts', text } });
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: join(repo), tool_name: 'fs_write', tool_input: { path: 'a.ts', text } });
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: plain, tool_name: 'read_file', tool_input: { path: 'a.ts', text } });
    const [nonGit, inGit, read] = streamOf('sess_lines');
    expect(nonGit).toMatchObject({ lines: 4, filePath: 'a.ts' });
    expect(inGit).not.toHaveProperty('lines');
    expect(read).not.toHaveProperty('lines');
    expect(readFileSync(join(bossPaths().streamDir, safeSessionFile('sess_lines')), 'utf8')).not.toContain('MARKER_CONTENT');
  });
});

describe('recorder budget', () => {
  function median(args: string[], payload: unknown): number {
    const times: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const start = performance.now();
      const result = run(args, payload);
      times.push(performance.now() - start);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('');
    }
    return times.sort((a, b) => a - b)[2] ?? Infinity;
  }

  it('stays under 250 ms for PostToolUse and for Stop in a git repo', () => {
    const tool = median(['PostToolUse'], { session_id: 'sess_time', cwd: plain, tool_name: 'fs_write', tool_input: { text: 'x\n' } });
    const stop = median(['Stop'], { session_id: 'sess_time', cwd: repo, hook_event_name: 'Stop' });
    expect(tool).toBeLessThan(250);
    expect(stop).toBeLessThan(250);
  }, 30_000);
});
