import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';

/** Backups kept per document in `<dataDir>/backup/`. */
export const BACKUPS_KEPT = 8;

/** Writes `text` to `file` atomically: a synced temp file renamed over the target. */
export function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    writeSync(fd, text, null, 'utf8');
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, file);
}

/**
 * One JSON document on disk. Writes are debounced and atomic (synced temp
 * file, then rename). A broken or invalid file is moved aside, never
 * overwritten, and the newest valid backup is used instead. Without a data
 * dir the store keeps everything in memory.
 */
export class JsonStore<T> {
  private readonly file: string | null;
  private readonly backupDir: string | null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: T | null = null;
  constructor(
    dataDir: string | undefined,
    private readonly name: string,
    private readonly debounceMs = 1000,
  ) {
    this.file = dataDir ? join(dataDir, name) : null;
    this.backupDir = dataDir ? join(dataDir, 'backup') : null;
    if (dataDir) mkdirSync(dataDir, { recursive: true });
  }

  private read(file: string): unknown {
    return JSON.parse(readFileSync(file, 'utf8'));
  }

  private backups(): string[] {
    if (!this.backupDir || !existsSync(this.backupDir)) return [];
    const prefix = `${this.name}.`;
    return readdirSync(this.backupDir)
      .filter((f) => f.startsWith(prefix) && f.endsWith('.bak'))
      .sort()
      .reverse()
      .map((f) => join(this.backupDir!, f));
  }

  /**
   * Reads the document. A missing file gives `fallback`. A broken one is
   * renamed to `<name>.broken-<time>` and the newest valid backup is loaded.
   * `migrate` may turn an older format into T (return null when it cannot).
   */
  load(fallback: T, guard: (value: unknown) => value is T, migrate?: (value: unknown) => T | null): T {
    if (!this.file || !existsSync(this.file)) return fallback;
    const accept = (value: unknown): T | null => (guard(value) ? value : (migrate?.(value) ?? null));
    try {
      const raw = this.read(this.file);
      const value = accept(raw);
      // An older format is kept once as `<name>.pre-migration` before the new one replaces it.
      if (value !== null && !guard(raw) && !existsSync(`${this.file}.pre-migration`)) copyFileSync(this.file, `${this.file}.pre-migration`);
      if (value !== null) return value;
    } catch {
      // Falls through to the backups.
    }
    try {
      renameSync(this.file, `${this.file}.broken-${Date.now()}`);
    } catch {
      // Keep going with a backup or the fallback.
    }
    for (const backup of this.backups()) {
      try {
        const value = accept(this.read(backup));
        if (value !== null) {
          this.save(value);
          return value;
        }
      } catch {
        // Try the next one.
      }
    }
    return fallback;
  }

  /** Schedules a write of `data`. A later call within the debounce window replaces it. */
  save(data: T): void {
    if (!this.file) return;
    this.pending = data;
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
    this.timer.unref();
  }

  /** Writes any pending document now. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.file || this.pending === null) return;
    const data = this.pending;
    this.pending = null;
    try {
      writeAtomic(this.file, JSON.stringify(data));
    } catch {
      // A failed write keeps the in-memory state; the next change retries.
      this.pending ??= data;
    }
  }

  /** Copies the current file into `backup/<name>.<stamp>.bak` and keeps the newest BACKUPS_KEPT. */
  backup(now = Date.now()): string | null {
    this.flush();
    if (!this.file || !this.backupDir || !existsSync(this.file)) return null;
    mkdirSync(this.backupDir, { recursive: true });
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    const target = join(this.backupDir, `${this.name}.${stamp}.bak`);
    try {
      copyFileSync(this.file, target);
    } catch {
      return null;
    }
    for (const old of this.backups().slice(BACKUPS_KEPT)) rmSync(old, { force: true });
    return target;
  }

}
