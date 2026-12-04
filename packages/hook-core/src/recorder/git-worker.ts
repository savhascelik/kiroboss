import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { BossPaths } from '../paths.js';
import { appendEvent, nativePath, recorderPaths } from './append.js';
import { countOf, emptyTree, gitRunner, shortstatLines, untrackedLines } from './git-exec.js';

export const WORKER_BUDGET_MS = 10_000;
export const MAX_CONTRIBUTION_LINES = 4000;
export const MAX_CONTRIBUTION_COMMITS = 20;
const STALE_LOCK_MS = 60_000;

/** Per-repository baseline: the HEAD and the dirty line count seen at the last Stop. */
export interface GitState {
  head: string | null;
  dirty: number;
}

function readState(file: string): GitState | null {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as Partial<GitState>;
    const headOk = value.head === null || typeof value.head === 'string';
    return headOk && typeof value.dirty === 'number' && value.dirty >= 0 ? { head: value.head ?? null, dirty: value.dirty } : null;
  } catch {
    return null;
  }
}

function writeState(file: string, state: GitState): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state)}\n`, 'utf8');
  renameSync(tmp, file);
}

/** Exclusive lock file; a lock older than a minute is treated as left over and replaced. */
function acquireLock(file: string): boolean {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      closeSync(openSync(file, 'wx'));
      return true;
    } catch {
      try {
        if (Date.now() - statSync(file).mtimeMs < STALE_LOCK_MS) return false;
        unlinkSync(file);
      } catch {
        return false;
      }
    }
  }
  return false;
}

function repoKey(top: string): string {
  const normalized = resolve(top);
  return createHash('sha1')
    .update(process.platform === 'win32' ? normalized.toLowerCase() : normalized)
    .digest('hex');
}

/**
 * Background worker started at Stop in a git repository. Computes the line and commit
 * delta since the previous Stop and appends one GitContribution line, the git truth the
 * session's live write lines are trued up to. The first run only saves a baseline (so
 * existing history never counts) and appends a `baseline` line. Never stages, never
 * writes the index, never stores content.
 */
export function runGitWorker(sessionId: string | undefined, cwd: string | undefined, paths: BossPaths = recorderPaths()): void {
  if (!sessionId || !cwd) return;
  const deadline = Date.now() + WORKER_BUDGET_MS;
  const top = gitRunner(cwd, deadline)(['rev-parse', '--show-toplevel'])?.trim();
  if (!top) return;
  const root = nativePath(top);
  const key = repoKey(root);
  try {
    mkdirSync(paths.gitDir, { recursive: true });
  } catch {
    return;
  }
  const lock = join(paths.gitDir, `${key}.lock`);
  if (!acquireLock(lock)) return;
  try {
    contribute(sessionId, cwd, root, join(paths.gitDir, `${key}.json`), paths, deadline);
  } finally {
    try {
      unlinkSync(lock);
    } catch {
      // already gone
    }
  }
}

function contribute(sessionId: string, cwd: string, top: string, stateFile: string, paths: BossPaths, deadline: number): void {
  const git = gitRunner(top, deadline);
  const head = git(['rev-parse', '--verify', '-q', 'HEAD'])?.trim() || null;
  const empty = head === null || readState(stateFile)?.head === null ? emptyTree(git) : null;
  const base = head ?? empty;
  const tracked = base ? shortstatLines(git(['diff', base, '--shortstat'])) : 0;
  if (tracked === null) return;
  const dirty = tracked + untrackedLines(top, git, deadline);
  if (Date.now() > deadline) return;
  const prev = readState(stateFile);
  if (!prev) {
    writeState(stateFile, { head, dirty });
    // No git truth for this round: its live lines stand.
    appendEvent(paths, { v: 1, at: Date.now(), trigger: 'GitContribution', sessionId, cwd, lines: 0, commits: 0, baseline: true });
    return;
  }
  let commits = 0;
  let committed = 0;
  if (head && head !== prev.head) {
    const from = prev.head ?? empty;
    const related = prev.head === null || git(['merge-base', '--is-ancestor', prev.head, head]) !== null;
    if (from && related) {
      const range = prev.head ? `${prev.head}..${head}` : head;
      const count = countOf(git(['rev-list', '--count', range]));
      const lines = shortstatLines(git(['diff', '--shortstat', from, head]));
      if (count === null || lines === null) return;
      commits = count;
      committed = lines;
    }
  }
  const lines = Math.min(MAX_CONTRIBUTION_LINES, Math.max(0, committed + dirty - prev.dirty));
  commits = Math.min(MAX_CONTRIBUTION_COMMITS, commits);
  writeState(stateFile, { head, dirty });
  // Appended even when empty: a zero diff still trues the round's live lines down.
  appendEvent(paths, { v: 1, at: Date.now(), trigger: 'GitContribution', sessionId, cwd, lines, commits });
}
