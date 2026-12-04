import { resolve, sep } from 'node:path';
import type { WindowEntry } from './windows.js';

export type OriginClass = { origin: 'self' } | { origin: 'other'; windowId: string } | { origin: 'cli' };

/** Absolute, no trailing separator; case-folded with backslashes on Windows. */
function normalize(path: string): string {
  let value = resolve(process.platform === 'win32' ? path.replace(/\//g, '\\') : path);
  if (process.platform === 'win32') value = value.toLowerCase();
  while (value.length > 1 && value.endsWith(sep)) value = value.slice(0, -1);
  return value;
}

/** Length of `folder` when `cwd` is the folder or inside it (separator at the boundary), else -1. */
function matchLength(cwd: string, folder: string): number {
  if (folder.length === 0) return -1;
  const root = normalize(folder);
  if (cwd === root || cwd.startsWith(root.endsWith(sep) ? root : root + sep)) return root.length;
  return -1;
}

/**
 * Which window an event's cwd belongs to: this one, another registered one, or neither (CLI).
 * The deepest matching folder wins, so nested folders resolve to the closer window.
 * An event without cwd counts as CLI, so it is scored once (by the eldest window).
 */
export function classifyOrigin(cwd: string | undefined, ownFolders: readonly string[], others: readonly WindowEntry[]): OriginClass {
  if (!cwd) return ownFolders.length === 0 ? { origin: 'self' } : { origin: 'cli' };
  let target: string;
  try {
    target = normalize(cwd);
  } catch {
    return { origin: 'cli' };
  }
  let best = -1;
  let result: OriginClass = { origin: 'cli' };
  for (const folder of ownFolders) {
    const length = matchLength(target, folder);
    if (length > best) {
      best = length;
      result = { origin: 'self' };
    }
  }
  for (const other of others) {
    for (const folder of other.folders) {
      const length = matchLength(target, folder);
      if (length > best) {
        best = length;
        result = { origin: 'other', windowId: other.windowId };
      }
    }
  }
  // CONTRACT-NOTE: with no folder open, everything not claimed by another window counts as self.
  if (result.origin === 'cli' && ownFolders.length === 0) return { origin: 'self' };
  return result;
}
