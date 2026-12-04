import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { TRIGGERS, type Trigger } from '@kiro-boss/protocol';
import { bossPaths, toForwardSlashes } from './paths.js';

export interface HookEntry {
  name: string;
  description: string;
  trigger: Trigger;
  timeout: 15;
  action: { type: 'command'; command: string };
}
export interface HookFileJson {
  version: 'v1';
  hooks: HookEntry[];
}
/** node "<forward-slash absolute path>" <Trigger> */
export function hookCommand(recorderPath: string, trigger: Trigger): string {
  return `node "${toForwardSlashes(recorderPath)}" ${trigger}`;
}
/** One entry per hook trigger. Never PreToolUse. */
export function buildHookFile(recorderPath: string): HookFileJson {
  return {
    version: 'v1',
    hooks: TRIGGERS.map((trigger) => ({
      name: `Kiro Boss: ${trigger}`,
      description: 'Writes this event to ~/.kiro/kiro-boss/stream/. Prints nothing, always exits 0.',
      trigger,
      timeout: 15,
      action: { type: 'command', command: hookCommand(recorderPath, trigger) },
    })),
  };
}
/** Absolute paths the install writes: the hook file and the recorder copy. */
export function installTargets(home?: string): string[] {
  const paths = bossPaths(home);
  return [paths.hookFile, paths.recorder];
}

export type NodeCheck = { ok: true; version: string } | { ok: false; reason: 'node-missing' | 'node-too-old'; version?: string };
export const MIN_NODE_MAJOR = 20;

function defaultNodeVersion(): string {
  return execFileSync('node', ['--version'], { shell: false, timeout: 5000, windowsHide: true, encoding: 'utf8' });
}

/** Checks that `node` >= 20 is on PATH. Every hook command depends on it. */
export function checkNode(run: () => string = defaultNodeVersion): NodeCheck {
  let output: string;
  try {
    output = String(run()).trim();
  } catch {
    return { ok: false, reason: 'node-missing' };
  }
  const match = /^v?(\d+)\.\d+/.exec(output);
  if (!match) return { ok: false, reason: 'node-missing' };
  const version = output.startsWith('v') ? output : `v${output}`;
  return Number(match[1]) >= MIN_NODE_MAJOR ? { ok: true, version } : { ok: false, reason: 'node-too-old', version };
}

export interface InstallOptions {
  /** Path of the bundled recorder to copy (for example the extension's dist/recorder.mjs). */
  recorderSource: string;
  home?: string;
  node?: NodeCheck;
}
export type InstallResult =
  | { ok: true; written: string[] }
  | { ok: false; reason: 'node-missing' | 'node-too-old' | 'write-failed'; detail?: string };

function hookFileText(recorderPath: string): string {
  return `${JSON.stringify(buildHookFile(recorderPath), null, 2)}\n`;
}

/** Writes through a temp file and a rename, so Kiro never loads a half-written file. */
function writeAtomic(target: string, data: Buffer | string): void {
  mkdirSync(dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, data);
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { force: true });
  }
}

/**
 * Checks Node first and writes nothing when the check fails. Then copies the recorder
 * and writes the hook file (UTF-8 without BOM, 2-space JSON), recorder first so the
 * hook never points at a missing file.
 */
export function installHook(options: InstallOptions): InstallResult {
  const node = options.node ?? checkNode();
  if (!node.ok) return { ok: false, reason: node.reason, detail: node.version };
  const paths = bossPaths(options.home);
  let source: Buffer;
  try {
    source = readFileSync(options.recorderSource);
  } catch (error) {
    return { ok: false, reason: 'write-failed', detail: `recorder source unreadable: ${(error as Error).message}` };
  }
  try {
    writeAtomic(paths.recorder, source);
    writeAtomic(paths.hookFile, hookFileText(paths.recorder));
  } catch (error) {
    return { ok: false, reason: 'write-failed', detail: (error as Error).message };
  }
  return { ok: true, written: [paths.hookFile, paths.recorder] };
}

/** Deletes only the hook file and the recorder; the data folder stays. */
export interface RemoveResult {
  removed: string[];
  dataDir: string;
}
export function removeHook(home?: string): RemoveResult {
  const paths = bossPaths(home);
  const removed: string[] = [];
  for (const target of installTargets(home)) {
    if (!existsSync(target)) continue;
    try {
      rmSync(target, { force: true });
      removed.push(target);
    } catch {
      // left in place; the caller reports what was removed
    }
  }
  return { removed, dataDir: paths.dataDir };
}

export type HookStatus = 'not-installed' | 'installed' | 'outdated';
/** installed: both files match this build byte for byte; outdated: something differs or is missing. */
export function hookStatus(recorderSource: string, home?: string): HookStatus {
  const paths = bossPaths(home);
  const hasHook = existsSync(paths.hookFile);
  const hasRecorder = existsSync(paths.recorder);
  if (!hasHook && !hasRecorder) return 'not-installed';
  try {
    const recorderSame = readFileSync(paths.recorder).equals(readFileSync(recorderSource));
    const hookSame = readFileSync(paths.hookFile, 'utf8') === hookFileText(paths.recorder);
    return recorderSame && hookSame ? 'installed' : 'outdated';
  } catch {
    return 'outdated';
  }
}
