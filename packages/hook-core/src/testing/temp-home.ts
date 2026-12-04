// Test helpers. Every test runs against a temp home; the real ~/.kiro is never touched.
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A fresh folder under the system temp dir, resolved to its native long path. */
export function makeTempDir(prefix = 'kb-'): string {
  return realpathSync.native(mkdtempSync(join(tmpdir(), prefix)));
}

/** Best-effort delete; a detached worker may still hold a handle on Windows. */
export function removeDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // left for the OS temp cleanup
  }
}

/** Environment for child processes: home points at the temp home. */
export function homeEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, USERPROFILE: home, HOME: home };
  delete env.KIRO_SESSION_ID;
  return { ...env, ...extra };
}

/** Runs the bundled recorder like a hook does: payload on STDIN, home redirected. */
export function runRecorder(recorder: string, home: string, args: string[], input: string, extraEnv: Record<string, string> = {}): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [recorder, ...args], {
    input,
    env: homeEnv(home, extraEnv),
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
  });
}

/** Parsed lines of a stream file, or [] when it does not exist. */
export function streamLines(file: string): Array<Record<string, unknown>> {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

/** Polls until `check` returns a value or the timeout passes. */
export async function waitFor<T>(check: () => T | null | undefined | false, timeoutMs = 8000, stepMs = 50): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, stepMs));
  }
}

/** git in a test repo, with optional locks off so the test itself never rewrites the index. */
export function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
  });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

/** A repo with one commit and a local identity. */
export function initRepo(dir: string): void {
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.email', 'test@example.invalid']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  git(dir, ['commit', '-q', '--allow-empty', '-m', 'init']);
}
