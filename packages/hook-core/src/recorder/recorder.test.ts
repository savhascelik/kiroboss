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

  it('reports write lines: plain in non-git folders, live and provisional in git repos', () => {
    const text = 'a\nb\nc\nMARKER_CONTENT\n';
    const replace = { path: 'b.ts', oldStr: 'keep\nMARKER_OLD\nkeep end\n', newStr: 'keep\nMARKER_NEW 1\nMARKER_NEW 2\nkeep end\n' };
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: plain, tool_name: 'fs_write', tool_input: { path: 'a.ts', text } });
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: join(repo), tool_name: 'fs_write', tool_input: { path: 'a.ts', text } });
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: plain, tool_name: 'read_file', tool_input: { path: 'a.ts', text } });
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: join(repo), tool_name: 'str_replace', tool_input: replace });
    run(['PostToolUse'], { session_id: 'sess_lines', cwd: plain, tool_name: 'str_replace', tool_input: replace });
    const [nonGit, inGit, read, gitReplace, plainReplace] = streamOf('sess_lines');
    expect(nonGit).toMatchObject({ lines: 4, filePath: 'a.ts' });
    expect(nonGit).not.toHaveProperty('provisional');
    expect(inGit).toMatchObject({ lines: 4, provisional: true });
    expect(read).not.toHaveProperty('lines');
    expect(gitReplace).toMatchObject({ lines: 3, provisional: true, filePath: 'b.ts' });
    expect(plainReplace).toMatchObject({ lines: 4 });
    expect(plainReplace).not.toHaveProperty('provisional');
    expect(readFileSync(join(bossPaths().streamDir, safeSessionFile('sess_lines')), 'utf8')).not.toContain('MARKER_');
  });

  it('prints nothing and exits 0 on bad write inputs in a git repo', () => {
    const inputs: unknown[] = [null, 'MARKER_TEXT', [1, 2], { oldStr: 7, newStr: { a: 1 } }, { text: 42 }, { newStr: 'x\n'.repeat(5000) }];
    for (const tool_input of inputs) {
      const result = run(['PostToolUse'], { session_id: 'sess_lines_bad', cwd: repo, tool_name: 'str_replace', tool_input });
      expect(result).toMatchObject({ stdout: '', stderr: '', status: 0 });
    }
    const lines = streamOf('sess_lines_bad');
    expect(lines).toHaveLength(inputs.length);
    expect(lines.at(-1)).toMatchObject({ lines: 2000, provisional: true });
    expect(lines.slice(0, -1).every((e) => e.lines === undefined)).toBe(true);
    expect(JSON.stringify(lines)).not.toContain('MARKER_');
  });
});

describe('recorder shell outcome', () => {
  it('records pass/fail from the exit code only, never the command or output', () => {
    const tool = (command: string, response: unknown) => ({ session_id: 'sess_shell', cwd: plain, tool_name: 'execute_pwsh', tool_input: { command }, tool_response: response });
    run(['PostToolUse'], tool('git push MARKER_CMD_FAIL', 'MARKER_OUT_FAIL denied\nExit Code: 1'));
    run(['PostToolUse'], tool('ls MARKER_CMD_PASS', { output: 'MARKER_OUT_PASS ok\nExit Code: 0' }));
    run(['PostToolUse'], tool('echo MARKER_CMD_NONE', 'MARKER_OUT_NONE no code here'));
    run(['PostToolUse'], { session_id: 'sess_shell', cwd: plain, tool_name: 'read_file', tool_input: { path: 'a.ts' }, tool_response: 'MARKER_READ\nExit Code: 1' });
    const file = readFileSync(join(bossPaths().streamDir, safeSessionFile('sess_shell')), 'utf8');
    expect(file).not.toContain('MARKER_');
    const [fail, pass, none, read] = streamOf('sess_shell');
    expect(fail).toMatchObject({ toolName: 'execute_pwsh', shell: 'fail' });
    expect(fail).not.toHaveProperty('test');
    expect(pass).toMatchObject({ shell: 'pass' });
    expect(none).not.toHaveProperty('shell');
    expect(read).not.toHaveProperty('shell');
  });

  it('prints nothing and exits 0 on bad shell payloads', () => {
    const cases: unknown[] = [
      { session_id: 'sess_shell_bad', cwd: plain, tool_name: 'execute_pwsh', tool_input: { command: 'x' }, tool_response: { nested: { deep: [1, 2, { a: null }] } } },
      { session_id: 'sess_shell_bad', cwd: plain, tool_name: 'execute_pwsh', tool_input: { command: 'x' }, tool_response: `${'y'.repeat(1024 * 1024)}\nExit Code: 1` },
      '{"session_id":"sess_shell_bad","tool_name":"execute_pwsh","tool_response":"Exit Code: 0',
    ];
    for (const payload of cases) {
      const result = run(['PostToolUse'], payload);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
    }
    for (const line of streamOf('sess_shell_bad')) expect(JSON.stringify(line).length).toBeLessThan(2000);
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
