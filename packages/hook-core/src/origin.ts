// Placeholder body for origin classification. The hook track replaces it.
import type { WindowEntry } from './windows.js';

export type OriginClass = { origin: 'self' } | { origin: 'other'; windowId: string } | { origin: 'cli' };

/** Which window an event's cwd belongs to: this one, another registered one, or neither (CLI). */
export function classifyOrigin(_cwd: string | undefined, _ownFolders: readonly string[], _others: readonly WindowEntry[]): OriginClass {
  return { origin: 'self' };
}
