import { appendFileSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { KiroEvent } from '@kiro-boss/protocol';
import { bossPaths, safeSessionFile, type BossPaths } from '../paths.js';

/** The real path of a directory (long form on Windows), or the path itself when it does not exist. */
export function nativePath(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
}

/** Kiro Boss paths under the current user's home, resolved to the native long path. */
export function recorderPaths(): BossPaths {
  return bossPaths(nativePath(homedir()));
}

/** Appends one JSON line to the session's stream file. Returns false instead of throwing. */
export function appendEvent(paths: BossPaths, event: KiroEvent): boolean {
  try {
    mkdirSync(paths.streamDir, { recursive: true });
    appendFileSync(join(paths.streamDir, safeSessionFile(event.sessionId)), `${JSON.stringify(event)}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}
