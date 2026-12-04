// Placeholder bodies for the installer API. The hook track replaces them; none of them writes anything.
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

/** Checks that `node` >= 20 is on PATH. */
export function checkNode(_run?: () => string): NodeCheck {
  return { ok: false, reason: 'node-missing' };
}

export interface InstallOptions {
  recorderSource: string;
  home?: string;
  node?: NodeCheck;
}

export type InstallResult =
  | { ok: true; written: string[] }
  | { ok: false; reason: 'node-missing' | 'node-too-old' | 'write-failed'; detail?: string };

export function installHook(_options: InstallOptions): InstallResult {
  return { ok: false, reason: 'write-failed', detail: 'not implemented' };
}

/** Deletes only the hook file and the recorder; the data folder stays. */
export interface RemoveResult {
  removed: string[];
  dataDir: string;
}

export function removeHook(home?: string): RemoveResult {
  return { removed: [], dataDir: bossPaths(home).dataDir };
}

export type HookStatus = 'not-installed' | 'installed' | 'outdated';

export function hookStatus(_recorderSource: string, _home?: string): HookStatus {
  return 'not-installed';
}
