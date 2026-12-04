import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildRecorder } from '../../scripts/build-recorder.mjs';
import { bossPaths, safeSessionFile } from '../paths.js';
import { git, initRepo, makeTempDir, removeDir, runRecorder, streamLines, waitFor } from '../testing/temp-home.js';
import { runGitWorker } from './git-worker.js';

const state = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>();
  const homedir = (): string => {
    if (!state.home) throw new Error('temp home not set');
    return state.home;
  };
  return { ...actual, homedir, default: { ...actual, homedir } };
});

const SESSION = 'sess_git';
let root = '';
let recorder = '';
let repo = '';

const lines = (n: number, tag: string): string => Array.from({ length: n }, (_, i) => `${tag} line ${i}`).join('\n') + '\n';
const contributions = (): Array<Record<string, unknown>> =>
  streamLines(join(bossPaths().streamDir, safeSessionFile(SESSION))).filter((e) => e.trigger === 'GitContribution');
const stateFiles = (): string[] => (existsSync(bossPaths().gitDir) ? readdirSync(bossPaths().gitDir) : []);
const indexBytes = (): Buffer => readFileSync(join(repo, '.git', 'index'));

/** Runs Stop through the real hook path; the detached worker finishes in the background. */
async function stopAndSettle(expectedContributions: number): Promise<void> {
  const result = runRecorder(recorder, state.home, ['Stop'], JSON.stringify({ session_id: SESSION, hook_event_name: 'Stop', cwd: join(repo, 'src') }));
  expect(result.status).toBe(0);
  expect(result.stdout).toBe('');
  await waitFor(() => stateFiles().some((f) => f.endsWith('.json')) && !stateFiles().some((f) => f.endsWith('.lock')) && contributions().length >= expectedContributions);
  await new Promise((r) => setTimeout(r, 150));
  await waitFor(() => !stateFiles().some((f) => f.endsWith('.lock')));
}

beforeAll(async () => {
  root = makeTempDir();
  state.home = join(root, 'home');
  repo = join(root, 'repo');
  mkdirSync(state.home);
  mkdirSync(join(repo, 'src'), { recursive: true });
  initRepo(repo);
  writeFileSync(join(repo, 'old.txt'), lines(500, 'history'));
  git(repo, ['add', 'old.txt']);
  git(repo, ['commit', '-q', '-m', 'history']);
  recorder = await buildRecorder(join(root, 'build', 'recorder.mjs'));
}, 60_000);
afterAll(() => removeDir(root));

describe('git contribution at Stop', () => {
  it('saves a baseline first, so existing history never counts, and marks it', async () => {
    expect(bossPaths().home).toBe(state.home);
    writeFileSync(join(repo, 'src', 'wip.txt'), lines(7, 'wip'));
    await stopAndSettle(1);
    expect(stateFiles().filter((f) => f.endsWith('.json'))).toHaveLength(1);
    expect(contributions()).toEqual([expect.objectContaining({ trigger: 'GitContribution', lines: 0, commits: 0, baseline: true })]);
  }, 20_000);

  it('counts committed and dirty lines since the last Stop without touching the index', async () => {
    writeFileSync(join(repo, 'src', 'feature.ts'), lines(30, 'feature'));
    git(repo, ['add', 'src/feature.ts']);
    git(repo, ['commit', '-q', '-m', 'feature']);
    const porcelain = git(repo, ['status', '--porcelain']);
    const index = indexBytes();
    await stopAndSettle(2);
    const event = contributions()[1];
    expect(event).toMatchObject({ v: 1, trigger: 'GitContribution', sessionId: SESSION, commits: 1 });
    expect(Number(event?.lines)).toBeGreaterThanOrEqual(30);
    expect(Number(event?.lines)).toBeLessThan(40);
    expect(git(repo, ['status', '--porcelain'])).toBe(porcelain);
    expect(indexBytes().equals(index)).toBe(true);
    expect(JSON.stringify(contributions())).not.toContain('feature line');
  }, 20_000);

  it('counts untracked files once: when they are committed later nothing is added twice', async () => {
    writeFileSync(join(repo, 'src', 'fresh.ts'), lines(12, 'fresh'));
    await stopAndSettle(3);
    expect(contributions()[2]).toMatchObject({ lines: 12, commits: 0 });
    git(repo, ['add', 'src/fresh.ts']);
    git(repo, ['commit', '-q', '-m', 'fresh']);
    await stopAndSettle(4);
    expect(contributions()[3]).toMatchObject({ lines: 0, commits: 1 });
  }, 20_000);

  it('appends an empty contribution too, so live lines of a round with no diff are trued down', async () => {
    await stopAndSettle(5);
    expect(contributions()[4]).toMatchObject({ lines: 0, commits: 0 });
    expect(contributions()[4]).not.toHaveProperty('baseline');
  }, 20_000);

  it('does nothing outside a repository or without arguments', () => {
    const outside = join(root, 'outside');
    mkdirSync(outside);
    const before = contributions().length;
    runGitWorker(SESSION, outside, bossPaths());
    runGitWorker(undefined, repo, bossPaths());
    expect(contributions()).toHaveLength(before);
  });
});
