import { readFileSync, statSync } from 'node:fs';
import { HANDLE_PATTERN, PUBLIC_KEY_PATTERN } from '@kiro-boss/protocol';

/**
 * Server-side ban list, edited by the operator: a JSON file
 * `{ "handles": ["name"], "keys": ["<base64 public key>"] }`. It is re-read
 * when its modification time changes (checked by `refresh`). A missing file
 * means no bans; a broken one keeps the last good list.
 */
export class BanList {
  private handles = new Set<string>();
  private keys = new Set<string>();
  private mtime = -1;
  constructor(private readonly file: string | null) {
    this.refresh();
  }

  /** Re-reads the file when it changed. Returns true when the list changed. */
  refresh(): boolean {
    if (!this.file) return false;
    let mtime = 0;
    try {
      mtime = statSync(this.file).mtimeMs;
    } catch {
      mtime = 0;
    }
    if (mtime === this.mtime) return false;
    this.mtime = mtime;
    if (mtime === 0) return this.replace([], []);
    try {
      const doc = JSON.parse(readFileSync(this.file, 'utf8')) as { handles?: unknown; keys?: unknown };
      const handles = Array.isArray(doc.handles) ? doc.handles.filter((h): h is string => typeof h === 'string' && HANDLE_PATTERN.test(h)) : [];
      const keys = Array.isArray(doc.keys) ? doc.keys.filter((k): k is string => typeof k === 'string' && PUBLIC_KEY_PATTERN.test(k)) : [];
      return this.replace(handles, keys);
    } catch {
      return false;
    }
  }

  private replace(handles: string[], keys: string[]): boolean {
    const same = handles.length === this.handles.size && keys.length === this.keys.size && handles.every((h) => this.handles.has(h)) && keys.every((k) => this.keys.has(k));
    this.handles = new Set(handles);
    this.keys = new Set(keys);
    return !same;
  }

  isBanned(handle: string | null, key?: string | null): boolean {
    return (handle !== null && this.handles.has(handle)) || (key != null && this.keys.has(key));
  }
}
