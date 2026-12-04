import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MAX_DEPTH = 64;

/**
 * Walks up from `cwd` looking for `.git` (a folder, or a file in worktrees and submodules).
 * Returns the folder that holds it, or null. Only `statSync` calls, well under a millisecond.
 */
export function findGitRoot(cwd: string | undefined): string | null {
  if (!cwd) return null;
  let dir: string;
  try {
    dir = resolve(cwd);
  } catch {
    return null;
  }
  for (let depth = 0; depth < MAX_DEPTH; depth += 1) {
    try {
      statSync(join(dir, '.git'));
      return dir;
    } catch {
      // not here, keep walking
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

/**
 * Starts the git worker as a detached background process and returns at once.
 * The worker computes the contribution after the hook has exited.
 */
export function spawnGitWorker(recorderPath: string, sessionId: string, cwd: string): boolean {
  try {
    const child = spawn(process.execPath, [recorderPath, '--git-worker', sessionId, cwd], {
      cwd,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
