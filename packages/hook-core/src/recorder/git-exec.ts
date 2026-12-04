import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Runs one git command; returns stdout, or null on any failure, non-zero exit or spent budget. */
export type GitRun = (args: string[], input?: string) => string | null;

const CALL_TIMEOUT_MS = 5000;
const MAX_UNTRACKED_FILES = 500;
const MAX_UNTRACKED_BYTES = 1024 * 1024;

/** git with GIT_OPTIONAL_LOCKS=0 (never takes the index lock), no shell, no prompt, a 5 s cap per call. */
export function gitRunner(cwd: string, deadline: number): GitRun {
  return (args, input) => {
    const left = deadline - Date.now();
    if (left <= 0) return null;
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        input,
        stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'],
        timeout: Math.min(CALL_TIMEOUT_MS, left),
        windowsHide: true,
        shell: false,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
      });
    } catch {
      return null;
    }
  };
}

/** insertions + deletions of a `--shortstat` line; 0 for an empty diff, null when git failed. */
export function shortstatLines(output: string | null): number | null {
  if (output === null) return null;
  let total = 0;
  for (const match of output.matchAll(/(\d+) (?:insertion|deletion)s?\([+-]\)/g)) total += Number(match[1]);
  return total;
}

export function countOf(output: string | null): number | null {
  if (output === null) return null;
  const value = Number.parseInt(output.trim(), 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** The empty tree id in this repository's hash format. */
export function emptyTree(git: GitRun): string | null {
  return git(['hash-object', '-t', 'tree', '--stdin'], '')?.trim() || null;
}

function fileLines(path: string): number {
  let fd: number | null = null;
  try {
    const size = statSync(path).size;
    if (size === 0 || size > MAX_UNTRACKED_BYTES) return 0;
    fd = openSync(path, 'r');
    const buffer = Buffer.alloc(size);
    readSync(fd, buffer, 0, size, 0);
    if (buffer.subarray(0, 8000).includes(0)) return 0; // binary
    let lines = 0;
    for (let i = buffer.indexOf(10); i !== -1; i = buffer.indexOf(10, i + 1)) lines += 1;
    return buffer[size - 1] === 10 ? lines : lines + 1;
  } catch {
    return 0;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

/**
 * Lines in untracked, not ignored text files, so new files count before their first commit.
 * Only the number is kept; contents are read in memory and dropped.
 */
export function untrackedLines(top: string, git: GitRun, deadline: number): number {
  const output = git(['ls-files', '--others', '--exclude-standard', '-z']);
  if (!output) return 0;
  let total = 0;
  const files = output.split('\0').filter((f) => f.length > 0).slice(0, MAX_UNTRACKED_FILES);
  for (const file of files) {
    if (Date.now() > deadline) break;
    total += fileLines(join(top, file));
  }
  return total;
}
